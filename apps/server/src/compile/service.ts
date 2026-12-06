import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { getBoard, type FirmwareProject, type Project } from '@voltix/core';
import { parseIntelHex } from '@voltix/sim';
import { arduinoCoreInfo, config } from '../config.js';
import { AppError } from '../types.js';

export type CompileStatus = 'success' | 'error' | 'timeout' | 'unavailable';

export interface CompileDiagnostic {
  severity: 'error' | 'warning' | 'note';
  message: string;
  file?: string;
  line?: number;
  column?: number;
  raw?: string;
}

export interface CompileStats {
  programBytes: number | null;
  programMax: number | null;
  dataBytes: number | null;
  dataMax: number | null;
}

export interface CompileResult {
  runId: string;
  status: CompileStatus;
  durationMs: number;
  diagnostics: CompileDiagnostic[];
  log: string;
  stats: CompileStats;
  artifact: { available: boolean; url: string | null; sizeBytes: number; sha256: string | null };
  isolation: string;
  fqbn: string;
  message: string;
}

interface RunRow {
  id: string;
  project_id: string;
  user_id: string;
  status: string;
  fqbn: string;
  duration_ms: number;
  diagnostics: string;
  log: string;
  artifact_path: string | null;
  size_bytes: number | null;
  isolation: string;
  created_at: string;
}

const ANSI = /\x1b\[[0-9;]*m/g;

export function toolchainStatus() {
  const core = arduinoCoreInfo();
  const cli = config.arduinoCliPath;
  const bwrap = config.bwrapPath;
  let cliVersion: string | null = null;
  if (cli) {
    try {
      cliVersion = execFileSync(cli, ['version', '--format', 'json'], {
        encoding: 'utf8',
        timeout: 4000,
        env: { ...process.env, ARDUINO_DIRECTORIES_DATA: config.arduinoDataDir },
      })
        .trim()
        .slice(0, 400);
      try {
        const parsed = JSON.parse(cliVersion) as { VersionString?: string };
        cliVersion = parsed.VersionString ?? cliVersion;
      } catch {
        /* mantém texto */
      }
    } catch {
      cliVersion = null;
    }
  }
  return {
    cli: { installed: Boolean(cli), path: cli, version: cliVersion },
    core,
    libraries: {
      indexAvailable: fs.existsSync(path.join(config.arduinoDataDir, 'library_index.json')),
      note: fs.existsSync(path.join(config.arduinoDataDir, 'library_index.json'))
        ? 'Índice de bibliotecas presente. Importação de bibliotecas externas não é feita automaticamente.'
        : 'Índice de bibliotecas ausente/expirado: apenas as bibliotecas do núcleo AVR (Servo, Wire, SPI, EEPROM, LiquidCrystal) compilam. Instalação de bibliotecas externas está desativada.',
    },
    sandbox: {
      bubblewrap: Boolean(bwrap),
      path: bwrap,
      description: bwrap
        ? 'Compilação em bubblewrap: sem rede, HOME temporário, sistema somente leitura e acesso restrito ao diretório do esboço.'
        : 'bubblewrap não encontrado. A compilação roda como processo local com timeout e diretório temporário, sem isolamento de rede.',
    },
    fqbn: 'arduino:avr:uno',
    ready: Boolean(cli && core.installed),
  };
}

/** Fila com concorrência limitada para não sobrecarregar a máquina. */
class CompileQueue {
  private running = 0;
  private waiting: Array<() => void> = [];

  constructor(
    private readonly maxConcurrent = 2,
    private readonly maxQueued = 12,
  ) {}

  async acquire(): Promise<() => void> {
    if (this.waiting.length >= this.maxQueued) {
      throw new AppError(503, 'COMPILE_BUSY', 'A fila de compilação está cheia. Tente novamente em alguns instantes.');
    }
    if (this.running >= this.maxConcurrent) {
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    }
    this.running++;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.running--;
      const next = this.waiting.shift();
      if (next) next();
    };
  }

  get stats() {
    return { running: this.running, queued: this.waiting.length };
  }
}

interface ExecuteOutput {
  code: number | null;
  signal: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
}

function runProcess(command: string, args: string[], options: { cwd: string; timeoutMs: number; env: Record<string, string> }): Promise<ExecuteOutput> {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env,
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true,
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const cap = 512 * 1024;
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
      if (stdout.length > cap) stdout = stdout.slice(-cap);
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
      if (stderr.length > cap) stderr = stderr.slice(-cap);
    });
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        if (child.pid) process.kill(-child.pid, 'SIGKILL');
      } catch {
        child.kill('SIGKILL');
      }
    }, options.timeoutMs);
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      resolve({ code, signal, stdout, stderr, timedOut });
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      resolve({ code: null, signal: null, stdout, stderr: `${stderr}\n${error.message}`, timedOut });
    });
  });
}

function sanitizeSketchName(entryFile: string): string {
  const base = path.posix.basename(entryFile).replace(/\.ino$/i, '');
  let name = base.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 48) || 'sketch';
  if (!/^[A-Za-z_]/.test(name)) name = `sk_${name}`;
  return name;
}

function writeSketch(root: string, firmware: FirmwareProject): { sketchDir: string; sketchName: string; warnings: string[] } {
  const warnings: string[] = [];
  const entry = firmware.entryFile;
  if (entry.includes('/')) {
    throw new AppError(422, 'NESTED_ENTRY', 'O arquivo de entrada .ino deve estar na raiz do projeto de firmware.');
  }
  const sketchName = sanitizeSketchName(entry);
  const sketchDir = path.join(root, sketchName);
  fs.mkdirSync(sketchDir, { recursive: true });

  for (const file of firmware.files) {
    const isEntry = file.path === entry;
    if (!isEntry && /\.ino$/i.test(file.path) && file.path.includes('/')) {
      throw new AppError(
        422,
        'NESTED_INO',
        `O arquivo ${file.path} está em subpasta. O Arduino não compila .ino em subpastas; mova-o para a raiz ou renomeie para .h/.cpp.`,
      );
    }
    const relative = isEntry ? `${sketchName}.ino` : file.path;
    const target = path.resolve(sketchDir, relative);
    if (!target.startsWith(path.resolve(sketchDir) + path.sep)) {
      throw new AppError(422, 'PATH_TRAVERSAL', 'Caminho de arquivo de firmware inválido.');
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, file.content, 'utf8');
  }
  if (!firmware.files.some((f) => f.path !== entry && f.path.endsWith('.ino'))) {
    // Nada a fazer; o esboço principal já foi gravado com o nome da pasta.
  }
  if (firmware.libraries.length) {
    warnings.push(
      `O projeto solicita ${firmware.libraries.length} biblioteca(s). A instalação automática está desativada; apenas bibliotecas já instaladas no núcleo AVR serão encontradas.`,
    );
  }
  return { sketchDir, sketchName, warnings };
}

export function parseDiagnostics(output: string, sketchName: string, entryFile: string): { diagnostics: CompileDiagnostic[]; stats: CompileStats } {
  const clean = output.replace(ANSI, '');
  const lines = clean.split(/\r?\n/);
  const diagnostics: CompileDiagnostic[] = [];
  const stats: CompileStats = { programBytes: null, programMax: null, dataBytes: null, dataMax: null };
  const seen = new Set<string>();
  const noise = [
    /library_index\.json/,
    /Error initializing instance/,
    /dial tcp/,
    /network is unreachable/,
    /Download failed/,
    /performing HEAD request/,
    /^Used platform/i,
    /^Used library/i,
    /^arduino:avr\s/,
  ];

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    if (!line.trim()) continue;
    if (noise.some((regex) => regex.test(line))) continue;

    const program = /Sketch uses (\d+) bytes.*Maximum is (\d+) bytes/.exec(line);
    if (program) {
      stats.programBytes = Number(program[1]);
      stats.programMax = Number(program[2]);
      continue;
    }
    const data = /Global variables use (\d+) bytes.*Maximum is (\d+) bytes/.exec(line);
    if (data) {
      stats.dataBytes = Number(data[1]);
      stats.dataMax = Number(data[2]);
      continue;
    }

    const match =
      /^(.+?):(\d+):(\d+):\s*(fatal error|error|warning|note):\s*(.+)$/.exec(line) ??
      /^(.+?):(\d+):\s*(fatal error|error|warning|note):\s*(.+)$/.exec(line);
    let severity: CompileDiagnostic['severity'] | null = null;
    let message = '';
    let file: string | undefined;
    let lineNumber: number | undefined;
    let column: number | undefined;
    if (match && match.length >= 5) {
      const hasColumn = match.length === 6;
      file = match[1];
      lineNumber = Number(match[2]);
      if (hasColumn) {
        column = Number(match[3]);
        severity = normalizeSeverity(match[4]!);
        message = match[5]!;
      } else {
        severity = normalizeSeverity(match[3]!);
        message = match[4]!;
      }
    } else if (/^(error|warning|note):\s+/.test(line)) {
      severity = normalizeSeverity(line.split(':')[0]!);
      message = line.replace(/^(error|warning|note):\s*/, '');
    } else if (/^In function|^In file included|undefined reference|multiple definition/.test(line)) {
      severity = 'error';
      message = line;
    }

    if (!severity) continue;
    if (file && file.endsWith(`${sketchName}.ino`)) file = entryFile;
    if (file) file = file.replace(/\\/g, '/');
    const key = `${severity}|${file}|${lineNumber}|${message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    diagnostics.push({ severity, message: message.trim().slice(0, 2000), file, line: lineNumber, column, raw: line.slice(0, 2000) });
  }

  if (!diagnostics.some((d) => d.severity === 'error') && /Error during build|exit status 1/.test(clean)) {
    diagnostics.push({
      severity: 'error',
      message: 'O compilador encerrou com erro. Veja o log completo abaixo.',
    });
  }

  return { diagnostics: diagnostics.slice(0, 80), stats };
}

function normalizeSeverity(value: string): CompileDiagnostic['severity'] {
  if (value.startsWith('error')) return 'error';
  if (value.startsWith('warning')) return 'warning';
  return 'note';
}

export class CompileService {
  private queue = new CompileQueue(2, 12);

  constructor(private db: DatabaseSync) {}

  listRuns(projectId: string, userId: string, limit = 12): Array<Omit<CompileResult, 'url'>> {
    const rows = this.db
      .prepare('SELECT * FROM compile_runs WHERE project_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT ?')
      .all(projectId, userId, Math.min(50, limit)) as unknown as RunRow[];
    return rows.map((row) => ({
      runId: row.id,
      status: row.status as CompileStatus,
      durationMs: row.duration_ms,
      diagnostics: safeParseArray(row.diagnostics),
      log: row.log,
      stats: { programBytes: null, programMax: null, dataBytes: null, dataMax: null },
      artifact: {
        available: Boolean(row.artifact_path && fs.existsSync(row.artifact_path)),
        url: row.artifact_path ? `/api/compile/runs/${row.id}/artifact` : null,
        sizeBytes: row.size_bytes ?? 0,
        sha256: null,
      },
      isolation: row.isolation,
      fqbn: row.fqbn,
      message: row.status === 'success' ? 'Compilação concluída.' : 'Compilação com falha.',
    }));
  }

  artifact(runId: string, userId: string): { path: string; filename: string } {
    const row = this.db.prepare('SELECT * FROM compile_runs WHERE id = ? AND user_id = ?').get(runId, userId) as unknown as RunRow | undefined;
    if (!row || !row.artifact_path) throw new AppError(404, 'NOT_FOUND', 'Artefato não encontrado.');
    if (!fs.existsSync(row.artifact_path)) throw new AppError(410, 'GONE', 'O artefato desta compilação não está mais disponível.');
    return { path: row.artifact_path, filename: `firmware-${runId}.hex` };
  }

  available(): boolean {
    return Boolean(config.arduinoCliPath) && arduinoCoreInfo().installed;
  }

  async compile(project: Project, userId: string): Promise<CompileResult> {
    const started = Date.now();
    const runId = randomUUID();
    const board = getBoard(project.boardId);
    if (!board) throw new AppError(400, 'UNKNOWN_BOARD', 'Placa do projeto não existe no catálogo.');

    const fqbn = board.toolchain?.fqbn ?? null;
    if (!board.support.compile || !fqbn || !board.toolchain?.verified) {
      throw new AppError(
        422,
        'COMPILE_UNSUPPORTED',
        `${board.name} não possui compilação integrada neste ambiente. O catálogo é honesto: apenas placas com perfil verificado podem compilar.`,
      );
    }
    if (!this.available()) {
      throw new AppError(
        503,
        'TOOLCHAIN_UNAVAILABLE',
        'arduino-cli ou o núcleo arduino:avr não está instalado. Rode a instalação descrita em docs/AMBIENTE.md.',
      );
    }

    const release = await this.queue.acquire();
    const root = path.join(config.dataDir, 'compile', runId);
    const outDir = path.join(root, 'out');
    const artifactDir = config.artifactsDir;
    try {
      fs.mkdirSync(path.join(root, 'home'), { recursive: true });
      fs.mkdirSync(outDir, { recursive: true });
      fs.mkdirSync(artifactDir, { recursive: true });
      const { sketchDir, sketchName, warnings } = writeSketch(root, project.firmware);

      const env: Record<string, string> = {
        PATH: '/usr/local/bin:/usr/bin:/bin',
        HOME: path.join(root, 'home'),
        TMPDIR: path.join(root, 'tmp'),
        ARDUINO_DIRECTORIES_DATA: config.arduinoDataDir,
        ARDUINO_DIRECTORIES_USER: path.join(root, 'arduino-user'),
        LANG: 'C',
        LC_ALL: 'C',
        TERM: 'dumb',
      };
      fs.mkdirSync(env.TMPDIR!, { recursive: true });

      let isolation = 'processo local com timeout (sem isolamento de sistema de arquivos)';
      let command = config.arduinoCliPath!;
      let args = ['compile', '--fqbn', fqbn, '--output-dir', outDir, sketchDir, '--no-color'];

      if (config.bwrapPath) {
        const bwrapArgs = [
          '--unshare-all',
          '--die-with-parent',
          '--new-session',
          '--dev',
          '/dev',
          '--proc',
          '/proc',
          '--tmpfs',
          '/tmp',
        ];
        for (const dir of ['/usr', '/lib', '/lib64', '/bin', '/sbin']) {
          if (fs.existsSync(dir)) bwrapArgs.push('--ro-bind', dir, dir);
        }
        bwrapArgs.push(
          '--ro-bind',
          config.arduinoDataDir,
          config.arduinoDataDir,
          '--ro-bind',
          command,
          '/tmp/arduino-cli',
          '--bind',
          root,
          root,
          '--chdir',
          root,
          '--clearenv',
        );
        for (const key of ['PATH', 'HOME', 'TMPDIR', 'ARDUINO_DIRECTORIES_DATA', 'ARDUINO_DIRECTORIES_USER', 'LANG', 'LC_ALL', 'TERM']) {
          bwrapArgs.push('--setenv', key, env[key]!);
        }
        command = config.bwrapPath;
        args = [...bwrapArgs, '/tmp/arduino-cli', ...args];
        isolation = 'bubblewrap: sem rede, sistema somente leitura, HOME temporário, acesso restrito ao esboço';
      }

      const exec = await runProcess(command, args, { cwd: root, timeoutMs: config.compileTimeoutMs, env });
      const combined = `${exec.stdout}\n${exec.stderr}`;
      const parsed = parseDiagnostics(combined, sketchName, project.firmware.entryFile);
      const diagnostics = [
        ...warnings.map((message) => ({ severity: 'warning' as const, message })),
        ...parsed.diagnostics,
      ];
      const artifactSource = path.join(outDir, `${sketchName}.ino.hex`);
      const durationMs = Date.now() - started;
      let artifactPath: string | null = null;
      let sizeBytes = 0;
      let sha256: string | null = null;
      let status: CompileStatus = 'error';
      let message = 'A compilação falhou. Corrija os erros apontados e tente novamente.';

      if (exec.timedOut) {
        status = 'timeout';
        diagnostics.unshift({
          severity: 'error',
          message: `A compilação excedeu o limite de ${Math.round(config.compileTimeoutMs / 1000)} s e foi encerrada.`,
        });
        message = 'Tempo limite de compilação excedido.';
      } else if (exec.code === 0 && fs.existsSync(artifactSource)) {
        const hexText = fs.readFileSync(artifactSource, 'utf8');
        try {
          const parsedHex = parseIntelHex(hexText, board.spec.flashBytes);
          if (parsedHex.bytes < 16) throw new Error('HEX sem conteúdo suficiente.');
          artifactPath = path.join(artifactDir, `${runId}.hex`);
          fs.copyFileSync(artifactSource, artifactPath);
          sizeBytes = fs.statSync(artifactPath).size;
          sha256 = createHash('sha256').update(hexText).digest('hex');
          status = 'success';
          message = 'Firmware compilado com avr-gcc e validado como Intel HEX.';
        } catch (error) {
          status = 'error';
          diagnostics.push({
            severity: 'error',
            message: `O compilador retornou sucesso, mas o HEX gerado é inválido: ${error instanceof Error ? error.message : String(error)}`,
          });
          message = 'O artefato gerado não passou na validação de Intel HEX.';
        }
      } else {
        const hasErrors = diagnostics.some((d) => d.severity === 'error');
        if (!hasErrors) {
          diagnostics.push({
            severity: 'error',
            message: `O compilador saiu com código ${exec.code ?? 'nulo'}${exec.signal ? ` (sinal ${exec.signal})` : ''} sem artefato HEX.`,
          });
        }
      }

      const logTail = combined
        .replace(ANSI, '')
        .split(/\r?\n/)
        .filter((line) => !/library_index|Downloading index|Error initializing instance|dial tcp|Download failed|performing HEAD request/i.test(line))
        .slice(-400)
        .join('\n')
        .trim()
        .slice(-60_000);
      this.db
        .prepare(
          `INSERT INTO compile_runs (id, project_id, user_id, status, fqbn, duration_ms, diagnostics, log, artifact_path, size_bytes, isolation, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          runId,
          project.id,
          userId,
          status,
          fqbn,
          durationMs,
          JSON.stringify(diagnostics),
          logTail,
          artifactPath,
          sizeBytes,
          isolation,
          new Date().toISOString(),
        );

      return {
        runId,
        status,
        durationMs,
        diagnostics,
        log: logTail,
        stats: parsed.stats,
        artifact: {
          available: Boolean(artifactPath),
          url: artifactPath ? `/api/compile/runs/${runId}/artifact` : null,
          sizeBytes,
          sha256,
        },
        isolation,
        fqbn,
        message,
      };
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(500, 'COMPILE_INTERNAL', `Falha interna ao compilar: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      release();
      fs.rmSync(root, { recursive: true, force: true });
    }
  }

  discardCompilation(projectId: string): void {
    this.db.prepare('DELETE FROM compile_runs WHERE project_id = ?').run(projectId);
  }
}

function safeParseArray(value: string): CompileDiagnostic[] {
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? (parsed as CompileDiagnostic[]) : [];
  } catch {
    return [];
  }
}
