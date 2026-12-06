import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  USB_DEVICE_MAP,
  USB_DEVICES,
  usbId,
  type UsbDeviceId,
} from './devices';
import { compileDuckyScript, formatReport, type CompiledStep } from './duckyscript';
import {
  createHost,
  faultPort,
  hostKeyDown,
  hostTypeText,
  openRun,
  openTerminal,
  resetPort,
  type HostState,
} from './host';

export type UsbLabStatus = 'unplugged' | 'enumerating' | 'ready' | 'running' | 'done' | 'fault' | 'error';

export interface UsbReportEntry {
  id: number;
  at: number;
  label: string;
  report: string;
  line: number;
}

export interface UsbLabApi {
  device: ReturnType<typeof deviceOf>;
  deviceId: UsbDeviceId;
  selectDevice: (id: UsbDeviceId) => void;
  script: string;
  setScript: (value: string) => void;
  compiled: ReturnType<typeof compileDuckyScript>;
  status: UsbLabStatus;
  mode: 'hid' | 'storage';
  setMode: (mode: 'hid' | 'storage') => void;
  speed: number;
  setSpeed: (speed: number) => void;
  host: HostState;
  reports: UsbReportEntry[];
  keylog: string[];
  keylogger: boolean;
  setKeylogger: (enabled: boolean) => void;
  progress: { done: number; total: number };
  error: string | null;
  storageFiles: Array<{ name: string; kind: 'script' | 'folder' | 'note'; size: string }>;
  plug: () => void;
  unplug: () => void;
  runAgain: () => void;
  remoteTrigger: () => void;
  resetHost: () => void;
  typeOnHost: (text: string) => void;
  openHostTerminal: () => void;
  openHostRunDialog: () => void;
  toggleStartMenu: () => void;
  clearKeylog: () => void;
  clearReports: () => void;
}

const STORAGE_KEY = 'voltix.usb-lab.v1';
const MAX_REPORTS = 500;
const MAX_KEYLOG = 2_000;

function deviceOf(id: UsbDeviceId) {
  return USB_DEVICE_MAP.get(id) ?? USB_DEVICES[0]!;
}

interface PersistedState {
  deviceId?: UsbDeviceId;
  scripts?: Partial<Record<UsbDeviceId, string>>;
  keylogger?: boolean;
}

function loadPersisted(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as PersistedState;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed;
  } catch {
    return {};
  }
}

export function useUsbLab(): UsbLabApi {
  const persisted = useMemo(loadPersisted, []);
  const [deviceId, setDeviceId] = useState<UsbDeviceId>(() =>
    persisted.deviceId && USB_DEVICE_MAP.has(persisted.deviceId) ? persisted.deviceId : USB_DEVICES[0]!.id,
  );
  const [scripts, setScripts] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const device of USB_DEVICES) initial[device.id] = persisted.scripts?.[device.id] ?? device.defaultScript;
    return initial;
  });
  const [status, setStatus] = useState<UsbLabStatus>('unplugged');
  const [mode, setMode] = useState<'hid' | 'storage'>('hid');
  const [speed, setSpeed] = useState(1);
  const [host, setHost] = useState<HostState>(createHost);
  const [reports, setReports] = useState<UsbReportEntry[]>([]);
  const [keylog, setKeylog] = useState<string[]>([]);
  const [keylogger, setKeylogger] = useState(Boolean(persisted.keylogger));
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [error, setError] = useState<string | null>(null);

  const device = deviceOf(deviceId);
  const script = scripts[deviceId] ?? device.defaultScript;
  const compiled = useMemo(
    () => compileDuckyScript(script, { keyDelayMs: device.keyDelayMs }),
    [script, device.keyDelayMs],
  );

  const timersRef = useRef<number[]>([]);
  const reportIdRef = useRef(1);
  const runTokenRef = useRef(0);
  const keyloggerRef = useRef(keylogger);
  const deviceRef = useRef(device);
  const statusRef = useRef(status);
  keyloggerRef.current = keylogger;
  deviceRef.current = device;
  statusRef.current = status;

  const clearTimers = useCallback(() => {
    for (const timer of timersRef.current) window.clearTimeout(timer);
    timersRef.current = [];
  }, []);

  useEffect(() => () => clearTimers(), [clearTimers]);

  useEffect(() => {
    const payload: PersistedState = { deviceId, scripts, keylogger };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      /* localStorage cheio ou bloqueado: preferências ficam só em memória */
    }
  }, [deviceId, scripts, keylogger]);

  const pushHistory = useCallback((kind: 'system' | 'warn', text: string) => {
    setHost((current) => ({ ...current, history: [...current.history.slice(-299), { kind, text }] }));
  }, []);

  const recordStep = useCallback((step: CompiledStep) => {
    if (!step.report) return;
    const entry: UsbReportEntry = {
      id: reportIdRef.current++,
      at: Date.now(),
      label: step.label,
      report: formatReport(step.report),
      line: step.line,
    };
    setReports((current) => [...current.slice(-(MAX_REPORTS - 1)), entry]);
  }, []);

  const startPayload = useCallback(
    (replay = false) => {
      const currentDevice = deviceRef.current;
      if (currentDevice.kind === 'power') return;
      if (!compiled.ok) {
        setError('O payload tem erros de compilação. Corrija antes de executar.');
        setStatus('error');
        return;
      }
      if (compiled.bytes > currentDevice.maxScriptBytes) {
        setError(
          `O script tem ${compiled.bytes.toLocaleString('pt-BR')} bytes; o ${currentDevice.name} aceita até ${currentDevice.maxScriptBytes.toLocaleString('pt-BR')}.`,
        );
        setStatus('error');
        return;
      }
      if (!compiled.steps.length) {
        setError('O payload não gera nenhum relatório HID.');
        setStatus('error');
        return;
      }

      clearTimers();
      const token = ++runTokenRef.current;
      setError(null);
      setStatus('running');
      setProgress({ done: 0, total: compiled.steps.length });
      if (replay) {
        pushHistory('system', `Payload rearmado no ${currentDevice.name} (replugue simulado).`);
      } else {
        pushHistory(
          'system',
          `${currentDevice.name} enumerado como HID (${usbId(currentDevice)}). Executando ${compiled.steps.length} passos.`,
        );
      }

      const factor = Math.max(0.25, speed);
      let cumulative = 60;
      compiled.steps.forEach((step, index) => {
        cumulative += Math.max(0, step.waitMs) / factor;
        const timer = window.setTimeout(() => {
          if (runTokenRef.current !== token) return;
          recordStep(step);
          if (step.report && step.report.keys.length) {
            const usage = step.report.keys[0]!;
            if (step.char && keyloggerRef.current && deviceRef.current.kind === 'hid-wifi') {
              setKeylog((current) => [...current.slice(-(MAX_KEYLOG - 1)), step.char!]);
            }
            setHost((prev) =>
              hostKeyDown(prev, {
                usage,
                modifier: step.report!.modifier,
                char: step.char,
                label: step.label,
              }),
            );
          } else if (step.report && step.report.modifier && !step.report.keys.length) {
            setHost((prev) =>
              hostKeyDown(prev, {
                usage: 0,
                modifier: step.report!.modifier,
                label: step.label,
              }),
            );
          }
          setProgress({ done: index + 1, total: compiled.steps.length });
          if (index === compiled.steps.length - 1) {
            setStatus('done');
            pushHistory('system', 'Payload concluído. Relatórios HID encerrados.');
          }
        }, cumulative);
        timersRef.current.push(timer);
      });
    },
    [clearTimers, compiled, pushHistory, recordStep, speed],
  );

  const plug = useCallback(() => {
    const currentDevice = deviceRef.current;
    if (statusRef.current === 'running' || statusRef.current === 'ready') return;
    if (currentDevice.kind === 'power') {
      clearTimers();
      setError(null);
      setReports([]);
      setStatus('enumerating');
      pushHistory('system', `${currentDevice.name} conectado. Carregando capacitores (modelo de 3 s)…`);
      const token = ++runTokenRef.current;
      const charge = window.setTimeout(() => {
        if (runTokenRef.current !== token) return;
        setHost((prev) =>
          faultPort(prev, `Descarga capacitiva simulada nas linhas D+/D−. Porta ${usbId(currentDevice)} em falha.`),
        );
        setStatus('fault');
        clearTimers();
      }, 3000);
      timersRef.current.push(charge);
      return;
    }

    if (currentDevice.kind === 'hid-storage' && mode === 'storage') {
      clearTimers();
      setError(null);
      setStatus('ready');
      pushHistory(
        'system',
        `${currentDevice.name} montado como armazenamento (${usbId(currentDevice)}). Volume BUNNY disponível.`,
      );
      return;
    }

    setReports([]);
    setStatus('enumerating');
    const token = ++runTokenRef.current;
    const timer = window.setTimeout(() => {
      if (runTokenRef.current !== token) return;
      startPayload(false);
    }, 220);
    timersRef.current.push(timer);
  }, [clearTimers, mode, pushHistory, startPayload]);

  const unplug = useCallback(() => {
    runTokenRef.current += 1;
    clearTimers();
    if (statusRef.current !== 'unplugged') {
      pushHistory('system', `${deviceRef.current.name} removido.`);
    }
    setStatus('unplugged');
    setProgress({ done: 0, total: 0 });
  }, [clearTimers, pushHistory]);

  const runAgain = useCallback(() => {
    if (deviceRef.current.kind === 'power') {
      setError('O modelo USB Killer não executa DuckyScript. Desconecte e religue a porta.');
      return;
    }
    startPayload(true);
  }, [startPayload]);

  const remoteTrigger = useCallback(() => {
    if (deviceRef.current.kind !== 'hid-wifi') return;
    if (statusRef.current === 'unplugged') {
      setError('Plugue o O.MG Cable antes de acionar o gatilho remoto.');
      return;
    }
    pushHistory('warn', 'Gatilho remoto Wi-Fi acionado (simulado).');
    startPayload(true);
  }, [pushHistory, startPayload]);

  const resetHost = useCallback(() => {
    unplug();
    setHost((current) => resetPort(current));
    setReports([]);
    setKeylog([]);
    setError(null);
    setStatus('unplugged');
  }, [unplug]);

  const typeOnHost = useCallback((text: string) => {
    if (!text) return;
    setHost((current) => hostTypeText(current, text));
    if (keyloggerRef.current && deviceRef.current.kind === 'hid-wifi' && statusRef.current !== 'unplugged') {
      setKeylog((current) => [...current.slice(-(MAX_KEYLOG - 1)), ...Array.from(text)].slice(-MAX_KEYLOG));
    }
  }, []);

  const selectDevice = useCallback(
    (id: UsbDeviceId) => {
      unplug();
      setDeviceId(id);
      setError(null);
      setReports([]);
      setProgress({ done: 0, total: 0 });
      setHost((current) => ({
        ...current,
        history: [...current.history.slice(-299), { kind: 'system', text: `Dispositivo selecionado: ${deviceOf(id).name}.` }],
      }));
    },
    [unplug],
  );

  const setScript = useCallback(
    (value: string) => {
      setScripts((current) => ({ ...current, [deviceId]: value }));
      setStatus((current) => (current === 'error' ? 'unplugged' : current));
      setError(null);
    },
    [deviceId],
  );

  const clearReports = useCallback(() => setReports([]), []);

  const storageFiles = useMemo(
    () => [
      { name: 'payload.txt', kind: 'script' as const, size: `${compiled.bytes} B` },
      { name: 'loot/', kind: 'folder' as const, size: 'vazio' },
      { name: 'tools/', kind: 'folder' as const, size: '2 itens' },
      { name: 'README.txt', kind: 'note' as const, size: '612 B' },
    ],
    [compiled.bytes],
  );

  return {
    device,
    deviceId,
    selectDevice,
    script,
    setScript,
    compiled,
    status,
    mode,
    setMode,
    speed,
    setSpeed,
    host,
    reports,
    keylog,
    keylogger,
    setKeylogger,
    progress,
    error,
    storageFiles,
    plug,
    unplug,
    runAgain,
    remoteTrigger,
    resetHost,
    typeOnHost,
    openHostTerminal: () => setHost((current) => openTerminal(current)),
    openHostRunDialog: () => setHost((current) => openRun(current)),
    toggleStartMenu: () => setHost((current) => ({ ...current, startMenu: !current.startMenu })),
    clearKeylog: () => setKeylog([]),
    clearReports,
  };
}
