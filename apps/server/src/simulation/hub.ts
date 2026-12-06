import type { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import type { WebSocket } from 'ws';
import { getBoard, type Project } from '@voltix/core';
import { AvrSimulation, type SimulationEvent } from '@voltix/sim';
import { config } from '../config.js';

interface Session {
  socket: WebSocket;
  project: Project;
  userId: string;
  sim: AvrSimulation | null;
  timer: NodeJS.Timeout | null;
  lastTickAt: number;
  lastClientAt: number;
  speed: number;
  serialBaud: number;
  runId: string | null;
  dropped: number;
}

type ClientMessage =
  | { type: 'start'; runId: string; speed?: number; serialBaud?: number }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'stop' }
  | { type: 'speed'; value: number }
  | { type: 'button'; instanceId: string; pressed: boolean }
  | { type: 'input'; instanceId: string; key: string; value: unknown }
  | { type: 'serial'; text: string }
  | { type: 'bluetooth'; instanceId: string; action: 'connect' | 'disconnect' | 'at-on' | 'at-off' | 'send'; text?: string }
  | { type: 'ping' };

/** Limites de proteção para mensagens vindas do navegador. */
const MAX_MESSAGE_BYTES = 64 * 1024;
const TICK_MS = 20;

export class SimulationHub {
  private sessions = new Set<Session>();

  constructor(private db: DatabaseSync) {}

  async handle(socket: WebSocket, request: { profile?: { id: string }; params: { id: string } }, project: Project): Promise<void> {
    if (!request.profile) {
      socket.close(4401, 'Perfil local indisponível.');
      return;
    }
    if (project.ownerId !== request.profile.id) {
      socket.close(4403, 'Somente o dono do projeto pode executar a simulação.');
      return;
    }
    const board = getBoard(project.boardId);
    if (!board?.support.execute) {
      socket.send(
        JSON.stringify({
          type: 'error',
          message: `${board?.name ?? 'Placa'} não possui execução de firmware integrada.`,
          at: 0,
        }),
      );
      socket.close(4400, 'Placa sem runtime.');
      return;
    }

    const session: Session = {
      socket,
      project,
      userId: request.profile.id,
      sim: null,
      timer: null,
      lastTickAt: Date.now(),
      lastClientAt: Date.now(),
      speed: project.simulation.speed ?? 1,
      serialBaud: project.simulation.serialBaud ?? 9600,
      runId: null,
      dropped: 0,
    };
    this.sessions.add(session);

    socket.send(
      JSON.stringify({
        type: 'hello',
        projectId: project.id,
        boardId: project.boardId,
        boardName: board.name,
        engine: 'avr8js',
        mcu: board.spec.mcu,
        clockHz: board.spec.clockHz,
        speed: session.speed,
        serialBaud: session.serialBaud,
        limits: {
          maxSpeed: 8,
          messageBytes: MAX_MESSAGE_BYTES,
          idleStopMs: config.simulationIdleStopMs,
        },
      }),
    );

    socket.on('message', (data: Buffer) => {
      if (data.length > MAX_MESSAGE_BYTES) {
        socket.send(JSON.stringify({ type: 'error', message: 'Mensagem grande demais para o runtime.', at: 0 }));
        return;
      }
      let message: ClientMessage;
      try {
        message = JSON.parse(data.toString('utf8')) as ClientMessage;
      } catch {
        socket.send(JSON.stringify({ type: 'error', message: 'Mensagem JSON inválida.', at: 0 }));
        return;
      }
      try {
        this.onMessage(session, message);
      } catch (error) {
        socket.send(
          JSON.stringify({
            type: 'error',
            message: error instanceof Error ? error.message : String(error),
            at: session.sim?.getSimTimeUs() ?? 0,
          }),
        );
      }
    });

    socket.on('close', () => this.dispose(session));
    socket.on('error', () => this.dispose(session));
  }

  private onMessage(session: Session, message: ClientMessage): void {
    session.lastClientAt = Date.now();
    switch (message.type) {
      case 'start':
        this.start(session, message.runId, message.speed, message.serialBaud);
        break;
      case 'pause':
        session.sim?.pause();
        break;
      case 'resume':
        session.sim?.resume();
        if (session.sim && !session.timer) this.startTimer(session);
        break;
      case 'stop':
        this.stop(session, 'Simulação interrompida pelo usuário.');
        break;
      case 'speed': {
        const value = Number(message.value);
        if (!Number.isFinite(value)) throw new Error('Velocidade inválida.');
        session.speed = Math.min(8, Math.max(0.1, value));
        session.sim?.setSpeed(session.speed);
        break;
      }
      case 'button':
        session.sim?.pressButton(String(message.instanceId), Boolean(message.pressed));
        break;
      case 'input':
        if (!/^[A-Za-z0-9_.-]{1,64}$/.test(String(message.key))) throw new Error('Chave de propriedade inválida.');
        session.sim?.setComponentProperty(String(message.instanceId), String(message.key), message.value);
        break;
      case 'serial':
        if (typeof message.text !== 'string' || message.text.length > 4096) throw new Error('Entrada serial inválida.');
        session.sim?.sendSerial(message.text);
        break;
      case 'bluetooth': {
        const actions = ['connect', 'disconnect', 'at-on', 'at-off', 'send'] as const;
        if (!actions.includes(message.action)) throw new Error('Ação Bluetooth inválida.');
        if (message.text !== undefined && (typeof message.text !== 'string' || message.text.length > 4096)) {
          throw new Error('Texto Bluetooth inválido.');
        }
        session.sim?.bluetoothCommand(String(message.instanceId), message.action, message.text);
        break;
      }
      case 'ping':
        session.socket.send(JSON.stringify({ type: 'pong', at: session.sim?.getSimTimeUs() ?? 0 }));
        break;
      default:
        throw new Error('Comando de simulação desconhecido.');
    }
  }

  private start(session: Session, runId: string, speed?: number, serialBaud?: number): void {
    if (session.sim && (session.sim.state === 'running' || session.sim.state === 'paused')) {
      throw new Error('Já existe uma simulação ativa nesta conexão. Pare a atual antes de iniciar outra.');
    }
    const run = this.db
      .prepare('SELECT * FROM compile_runs WHERE id = ? AND project_id = ? AND user_id = ?')
      .get(runId, session.project.id, session.userId) as
      | { id: string; status: string; artifact_path: string | null }
      | undefined;
    if (!run) throw new Error('Compilação não encontrada para este projeto.');
    if (run.status !== 'success' || !run.artifact_path) {
      throw new Error('A compilação selecionada não gerou um artefato executável.');
    }
    if (!fs.existsSync(run.artifact_path)) throw new Error('O artefato HEX não está mais disponível no disco. Compile novamente.');

    const hex = fs.readFileSync(run.artifact_path, 'utf8');
    const sim = new AvrSimulation({
      hex,
      circuit: session.project.circuit,
      speed: Math.min(8, Math.max(0.1, speed ?? session.speed)),
      onEvent: (event) => this.broadcast(session, event),
    });
    if (serialBaud) session.serialBaud = serialBaud;
    session.sim = sim;
    session.runId = runId;
    session.speed = sim.state === 'paused' ? Math.min(8, Math.max(0.1, speed ?? session.speed)) : session.speed;
    session.lastTickAt = Date.now();

    session.socket.send(
      JSON.stringify({
        type: 'compiled',
        runId,
        message: 'Firmware carregado no ATmega328P virtual. Executando.',
      }),
    );

    sim.start();
    this.startTimer(session);
  }

  private startTimer(session: Session): void {
    if (session.timer) return;
    session.lastTickAt = Date.now();
    session.timer = setInterval(() => {
      const sim = session.sim;
      if (!sim) {
        this.stopTimer(session);
        return;
      }
      const now = Date.now();
      const elapsed = now - session.lastTickAt;
      session.lastTickAt = now;
      if (sim.state === 'running') {
        sim.tick(elapsed);
      }
      if (sim.state === 'stopped' || sim.state === 'failed') {
        this.stopTimer(session);
      }
      if (sim.state !== 'running' && now - session.lastClientAt > config.simulationIdleStopMs) {
        this.stop(session, 'Simulação encerrada por inatividade.');
      }
    }, TICK_MS);
  }

  private stopTimer(session: Session): void {
    if (!session.timer) return;
    clearInterval(session.timer);
    session.timer = null;
  }

  private stop(session: Session, reason: string): void {
    session.sim?.stop(reason);
    this.stopTimer(session);
  }

  private broadcast(session: Session, event: SimulationEvent): void {
    if (session.socket.readyState !== session.socket.OPEN) return;
    // Descarta telemetria de alta frequência se o cliente estiver lento.
    const heavy = event.type === 'digital' || event.type === 'voltages' || event.type === 'pins';
    if (heavy && session.socket.bufferedAmount > 2 * 1024 * 1024) {
      session.dropped++;
      return;
    }
    try {
      session.socket.send(JSON.stringify(event));
    } catch {
      this.dispose(session);
    }
  }

  private dispose(session: Session): void {
    if (!this.sessions.has(session)) return;
    this.sessions.delete(session);
    this.stopTimer(session);
    try {
      session.sim?.stop('Conexão encerrada.');
    } catch {
      /* socket já fechado */
    }
    session.sim = null;
  }

  closeAll(): void {
    for (const session of this.sessions) {
      this.stopTimer(session);
      try {
        session.socket.close(1001, 'Servidor encerrando.');
      } catch {
        /* ignora */
      }
    }
    this.sessions.clear();
  }
}
