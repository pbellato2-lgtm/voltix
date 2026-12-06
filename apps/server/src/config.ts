import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

export const REPO_ROOT = path.resolve(import.meta.dirname, '../../..');

function findArduinoCli(): string | null {
  const candidates = [
    process.env.ARDUINO_CLI_PATH,
    path.join(REPO_ROOT, '.tools', 'arduino-cli'),
    path.join(os.homedir(), '.local', 'bin', 'arduino-cli'),
    '/usr/local/bin/arduino-cli',
    '/usr/bin/arduino-cli',
  ].filter((x): x is string => Boolean(x));
  for (const candidate of candidates) {
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      return candidate;
    } catch {
      /* continua */
    }
  }
  return null;
}

export function findBwrap(): string | null {
  for (const candidate of [process.env.BWRAP_PATH, '/usr/bin/bwrap', '/bin/bwrap', '/usr/local/bin/bwrap']) {
    if (!candidate) continue;
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      return candidate;
    } catch {
      /* continua */
    }
  }
  return null;
}

const dataDir = path.resolve(process.env.VOLTIX_DATA_DIR ?? path.join(REPO_ROOT, 'data'));
const dbPath = process.env.VOLTIX_DB_PATH ?? path.join(dataDir, 'voltix.db');
const arduinoDataDir = process.env.ARDUINO_DIRECTORIES_DATA ?? path.join(os.homedir(), '.arduino15');

export const config = {
  host: process.env.HOST ?? '127.0.0.1',
  port: Number(process.env.PORT ?? 8787),
  repoRoot: REPO_ROOT,
  dataDir,
  dbPath,
  artifactsDir: path.join(process.env.VOLTIX_ARTIFACTS_DIR ?? dataDir, 'artifacts'),
  webDist: path.resolve(process.env.VOLTIX_WEB_DIST ?? path.join(REPO_ROOT, 'apps', 'web', 'dist')),
  arduinoCliPath: findArduinoCli(),
  arduinoDataDir,
  bwrapPath: findBwrap(),
  maxBodyBytes: 4 * 1024 * 1024,
  compileTimeoutMs: Number(process.env.VOLTIX_COMPILE_TIMEOUT_MS ?? 75_000),
  simulationIdleStopMs: 30 * 60 * 1000,
};

export function ensureDirs(): void {
  for (const dir of [config.dataDir, config.artifactsDir]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function arduinoCoreInfo(): { installed: boolean; version: string | null; path: string } {
  const base = path.join(config.arduinoDataDir, 'packages', 'arduino', 'hardware', 'avr');
  try {
    const versions = fs.readdirSync(base).filter((v) => fs.existsSync(path.join(base, v, 'boards.txt')));
    if (versions.length) {
      versions.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      const version = versions[versions.length - 1]!;
      return { installed: true, version, path: path.join(base, version) };
    }
  } catch {
    /* não instalado */
  }
  return { installed: false, version: null, path: base };
}
