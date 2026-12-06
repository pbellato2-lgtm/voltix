import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  BoardPinRuntime,
  BluetoothLogEntry,
  ClientSimMessage,
  ComponentRuntimeState,
  DigitalSample,
  SimEvent,
  SimHello,
  SimState,
} from '../lib/types';

export interface SerialChunk {
  direction: 'tx' | 'rx';
  text: string;
  at: number;
}

export interface ConsoleLine {
  level: 'info' | 'warning' | 'error';
  message: string;
  at: number;
  stamp: number;
}

export interface VoltageSample {
  t: number;
  value: number | null;
}

export interface SimulationApi {
  status: SimState | 'idle' | 'connecting';
  hello: SimHello | null;
  error: string | null;
  serial: SerialChunk[];
  consoleLines: ConsoleLine[];
  pins: BoardPinRuntime[];
  components: ComponentRuntimeState[];
  metrics: { cycles: number; simTimeUs: number; realtimeRatio: number } | null;
  speed: number;
  digital: DigitalSample[];
  digitalVersion: number;
  bluetoothLog: BluetoothLogEntry[];
  bluetoothVersion: number;
  voltages: Record<string, number | null>;
  voltageLabels: Record<string, string[]>;
  voltageHistory: Map<string, VoltageSample[]>;
  voltageVersion: number;
  start: (runId: string, speed?: number) => void;
  pause: () => void;
  resume: () => void;
  stop: () => void;
  setSpeed: (value: number) => void;
  pressButton: (instanceId: string, pressed: boolean) => void;
  setComponentInput: (instanceId: string, key: string, value: unknown) => void;
  sendSerialLine: (text: string) => void;
  sendBluetooth: (instanceId: string, action: 'connect' | 'disconnect' | 'at-on' | 'at-off' | 'send', text?: string) => boolean;
  clearSerial: () => void;
  clearConsole: () => void;
  clearBluetooth: () => void;
}

const MAX_SERIAL = 160_000;
const MAX_DIGITAL = 14_000;
const MAX_VOLTAGE_POINTS = 600;

export function useSimulation(projectId: string | null): SimulationApi {
  const [status, setStatus] = useState<SimulationApi['status']>('idle');
  const [hello, setHello] = useState<SimHello | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [serial, setSerial] = useState<SerialChunk[]>([]);
  const [consoleLines, setConsoleLines] = useState<ConsoleLine[]>([]);
  const [pins, setPins] = useState<BoardPinRuntime[]>([]);
  const [components, setComponents] = useState<ComponentRuntimeState[]>([]);
  const [metrics, setMetrics] = useState<SimulationApi['metrics']>(null);
  const [speed, setSpeedState] = useState(1);
  const [digitalVersion, setDigitalVersion] = useState(0);
  const [bluetoothLog, setBluetoothLog] = useState<BluetoothLogEntry[]>([]);
  const [bluetoothVersion, setBluetoothVersion] = useState(0);
  const [voltages, setVoltages] = useState<Record<string, number | null>>({});
  const [voltageLabels, setVoltageLabels] = useState<Record<string, string[]>>({});
  const [voltageVersion, setVoltageVersion] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const pendingStartRef = useRef<{ runId: string; speed?: number } | null>(null);
  const digitalRef = useRef<DigitalSample[]>([]);
  const voltageHistoryRef = useRef<Map<string, VoltageSample[]>>(new Map());
  const closingRef = useRef(false);
  const speedRef = useRef(1);

  const pushConsole = useCallback((level: ConsoleLine['level'], message: string) => {
    setConsoleLines((current) => [...current.slice(-249), { level, message, at: Date.now(), stamp: Date.now() }]);
  }, []);

  const handleEvent = useCallback(
    (event: SimEvent) => {
      switch (event.type) {
        case 'hello':
          setHello(event);
          setStatus('connecting');
          speedRef.current = event.speed;
          setSpeedState(event.speed);
          break;
        case 'compiled':
          pushConsole('info', event.message);
          break;
        case 'state':
          setStatus(event.state);
          if (event.reason) pushConsole(event.state === 'failed' ? 'error' : 'info', event.reason);
          if (event.state === 'failed' || event.state === 'stopped') {
            pendingStartRef.current = null;
          }
          break;
        case 'serial':
          setSerial((current) => {
            const next = [...current, { direction: event.direction, text: event.text, at: event.at }];
            let total = next.reduce((sum, chunk) => sum + chunk.text.length, 0);
            while (total > MAX_SERIAL && next.length > 1) {
              total -= next.shift()!.text.length;
            }
            return next;
          });
          break;
        case 'pins':
          setPins(event.pins);
          break;
        case 'bluetooth':
          setBluetoothLog((current) => [
            ...current.slice(-399),
            {
              instanceId: event.instanceId,
              direction: event.direction,
              text: event.text,
              at: event.at,
              stamp: Date.now(),
            },
          ]);
          setBluetoothVersion((v) => v + 1);
          break;
        case 'components':
          setComponents(event.states);
          break;
        case 'digital': {
          digitalRef.current.push(...event.samples);
          if (digitalRef.current.length > MAX_DIGITAL) {
            digitalRef.current.splice(0, digitalRef.current.length - MAX_DIGITAL);
          }
          setDigitalVersion((v) => v + 1);
          break;
        }
        case 'voltages': {
          setVoltages(event.voltages);
          setVoltageLabels(event.labels);
          for (const [net, value] of Object.entries(event.voltages)) {
            const list = voltageHistoryRef.current.get(net) ?? [];
            list.push({ t: event.at, value });
            if (list.length > MAX_VOLTAGE_POINTS) list.splice(0, list.length - MAX_VOLTAGE_POINTS);
            voltageHistoryRef.current.set(net, list);
          }
          setVoltageVersion((v) => v + 1);
          break;
        }
        case 'metrics':
          setMetrics({ cycles: event.cycles, simTimeUs: event.simTimeUs, realtimeRatio: event.realtimeRatio });
          break;
        case 'console':
          pushConsole(event.level, event.message);
          break;
        case 'error':
          setError(event.message);
          setStatus('failed');
          pushConsole('error', event.message);
          break;
        default:
          break;
      }
    },
    [pushConsole],
  );

  const openSocket = useCallback(() => {
    if (!projectId) return null;
    const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const socket = new WebSocket(`${protocol}://${window.location.host}/api/projects/${projectId}/sim`);
    wsRef.current = socket;
    closingRef.current = false;

    socket.onmessage = (message) => {
      if (wsRef.current !== socket) return;
      try {
        const event = JSON.parse(String(message.data)) as SimEvent;
        handleEvent(event);
      } catch {
        pushConsole('warning', 'Evento de simulação ilegível recebido.');
      }
    };
    socket.onopen = () => {
      if (wsRef.current !== socket) return;
      setStatus('connecting');
      const pending = pendingStartRef.current;
      if (pending) {
        pendingStartRef.current = null;
        socket.send(JSON.stringify({ type: 'start', runId: pending.runId, speed: pending.speed } satisfies ClientSimMessage));
      }
    };
    socket.onerror = () => {
      if (wsRef.current !== socket) return;
      setError('Não foi possível conectar ao runtime de simulação.');
      setStatus('failed');
    };
    socket.onclose = (event) => {
      if (wsRef.current !== socket) return;
      wsRef.current = null;
      if (closingRef.current) {
        closingRef.current = false;
        return;
      }
      if (event.code === 4401) {
        setError('Sessão expirada. Entre novamente para simular.');
        setStatus('failed');
      } else if (event.code === 4403) {
        setError('Somente o dono do projeto pode executar a simulação.');
        setStatus('failed');
      } else if (event.code === 4404) {
        setError('Projeto não encontrado no runtime.');
        setStatus('failed');
      } else {
        setStatus((current) => (current === 'running' || current === 'paused' ? 'stopped' : current));
      }
    };
    return socket;
  }, [projectId, handleEvent, pushConsole]);

  const send = useCallback((message: ClientSimMessage) => {
    const socket = wsRef.current;
    if (socket?.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(message));
      return true;
    }
    return false;
  }, []);

  const start = useCallback(
    (runId: string, requestedSpeed?: number) => {
      setSerial([]);
      digitalRef.current = [];
      voltageHistoryRef.current.clear();
      setVoltages({});
      setVoltageLabels({});
      setComponents([]);
      setPins([]);
      setMetrics(null);
      setBluetoothLog([]);
      setBluetoothVersion((v) => v + 1);
      setError(null);
      setHello(null);
      setDigitalVersion((v) => v + 1);
      setVoltageVersion((v) => v + 1);
      setStatus('connecting');

      // Uma nova execução usa o documento salvo no momento do start. Fechamos
      // a conexão anterior para que o servidor leia o circuito atualizado.
      const previous = wsRef.current;
      if (previous) {
        wsRef.current = null;
        closingRef.current = true;
        try {
          previous.close(1000, 'Nova execução.');
        } catch {
          /* ignora */
        }
      }
      pendingStartRef.current = { runId, speed: requestedSpeed ?? speedRef.current };
      const socket = openSocket();
      if (socket?.readyState === WebSocket.OPEN && pendingStartRef.current) {
        const pending = pendingStartRef.current;
        pendingStartRef.current = null;
        socket.send(JSON.stringify({ type: 'start', runId: pending.runId, speed: pending.speed } satisfies ClientSimMessage));
      }
    },
    [openSocket],
  );

  const pause = useCallback(() => {
    if (send({ type: 'pause' })) setStatus('paused');
  }, [send]);

  const resume = useCallback(() => {
    if (send({ type: 'resume' })) setStatus('running');
  }, [send]);

  const stop = useCallback(() => {
    send({ type: 'stop' });
    setStatus('stopped');
    pendingStartRef.current = null;
  }, [send]);

  const setSpeed = useCallback(
    (value: number) => {
      const clamped = Math.min(8, Math.max(0.1, value));
      speedRef.current = clamped;
      setSpeedState(clamped);
      send({ type: 'speed', value: clamped });
    },
    [send],
  );

  const pressButton = useCallback(
    (instanceId: string, pressed: boolean) => {
      send({ type: 'button', instanceId, pressed });
    },
    [send],
  );

  const setComponentInput = useCallback(
    (instanceId: string, key: string, value: unknown) => {
      send({ type: 'input', instanceId, key, value });
    },
    [send],
  );

  const sendBluetooth = useCallback(
    (instanceId: string, action: 'connect' | 'disconnect' | 'at-on' | 'at-off' | 'send', text?: string) =>
      send({ type: 'bluetooth', instanceId, action, text }),
    [send],
  );

  const sendSerialLine = useCallback(
    (text: string) => {
      const line = text.endsWith('\n') ? text : `${text}\n`;
      send({ type: 'serial', text: line });
      setSerial((current) => [...current, { direction: 'rx', text: line, at: 0 }]);
    },
    [send],
  );

  const clearSerial = useCallback(() => setSerial([]), []);
  const clearConsole = useCallback(() => setConsoleLines([]), []);
  const clearBluetooth = useCallback(() => setBluetoothLog([]), []);

  useEffect(() => {
    return () => {
      closingRef.current = true;
      const socket = wsRef.current;
      if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
        try {
          socket.close(1000, 'Saindo do laboratório.');
        } catch {
          /* ignora */
        }
      }
      wsRef.current = null;
    };
  }, []);

  return useMemo(
    () => ({
      status,
      hello,
      error,
      serial,
      consoleLines,
      pins,
      components,
      metrics,
      speed,
      digital: digitalRef.current,
      digitalVersion,
      bluetoothLog,
      bluetoothVersion,
      voltages,
      voltageLabels,
      voltageHistory: voltageHistoryRef.current,
      voltageVersion,
      start,
      pause,
      resume,
      stop,
      setSpeed,
      pressButton,
      setComponentInput,
      sendSerialLine,
      sendBluetooth,
      clearSerial,
      clearConsole,
      clearBluetooth,
    }),
    [
      status,
      hello,
      error,
      serial,
      consoleLines,
      pins,
      components,
      metrics,
      speed,
      digitalVersion,
      bluetoothLog,
      bluetoothVersion,
      voltages,
      voltageLabels,
      voltageVersion,
      start,
      pause,
      resume,
      stop,
      setSpeed,
      pressButton,
      setComponentInput,
      sendSerialLine,
      sendBluetooth,
      clearSerial,
      clearConsole,
      clearBluetooth,
    ],
  );
}
