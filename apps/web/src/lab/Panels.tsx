import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bluetooth,
  BluetoothConnected,
  BluetoothOff,
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  Info,
  Link2,
  ListTree,
  Radio,
  Send,
  Trash2,
  Unplug,
  XCircle,
} from 'lucide-react';
import { getPart, validateCircuit, type Circuit, type PinRef, type RuleIssue } from '@voltix/core';
import type { BluetoothLogEntry, CompileResult, ComponentRuntimeState, DigitalSample } from '../lib/types';
import type { ConsoleLine, SerialChunk, VoltageSample } from './useSimulation';
import { formatUs } from '../lib/format';

const SCOPE_COLORS = ['#2457ff', '#0d8a5f', '#d97706', '#8b5cf6', '#c23b32', '#0891b2'];
const LOGIC_COLORS = ['#2457ff', '#0d8a5f', '#d97706', '#8b5cf6', '#c23b32', '#0891b2'];

/* ------------------------------------------------------------------ */
/* Console                                                             */
/* ------------------------------------------------------------------ */

export function ConsolePanel({ lines, compile, onClear }: { lines: ConsoleLine[]; compile: CompileResult | null; onClear: () => void }) {
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [lines.length]);
  return (
    <div className="panel-scroll console-panel">
      <div className="panel-tools">
        <span className="small muted">{lines.length} mensagens do runtime</span>
        <button className="btn btn-ghost btn-sm" onClick={onClear}>
          <Trash2 size={12} /> Limpar
        </button>
      </div>
      <div className="console-list mono">
        {lines.length === 0 ? <div className="panel-empty">Nada no console ainda. Compile e execute o firmware para ver a telemetria do runtime.</div> : null}
        {lines.map((line, index) => (
          <div key={`${line.stamp}-${index}`} className={`console-line ${line.level}`}>
            <span className="console-time">{new Date(line.at).toLocaleTimeString('pt-BR', { hour12: false })}</span>
            <span className="console-level">{line.level === 'error' ? 'ERR' : line.level === 'warning' ? 'WRN' : 'INF'}</span>
            <span>{line.message}</span>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      {compile ? (
        <details className="compile-log">
          <summary>
            Log de compilação · {compile.status} · {(compile.durationMs / 1000).toFixed(2)} s · {compile.isolation}
          </summary>
          <pre className="mono">{compile.log}</pre>
        </details>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Serial                                                              */
/* ------------------------------------------------------------------ */

export function SerialPanel({
  chunks,
  onSend,
  onClear,
  disabled,
  baud,
}: {
  chunks: SerialChunk[];
  onSend: (text: string) => void;
  onClear: () => void;
  disabled: boolean;
  baud: number;
}) {
  const [text, setText] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const autoRef = useRef(true);

  useEffect(() => {
    if (autoRef.current) endRef.current?.scrollIntoView({ block: 'end' });
  }, [chunks.length]);

  return (
    <div className="panel-scroll serial-panel">
      <div className="panel-tools">
        <span className="small muted mono">
          UART0 · {baud} baud · {chunks.filter((c) => c.direction === 'tx').length} envios
        </span>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <label className="checkbox small">
            <input
              type="checkbox"
              checked={autoRef.current}
              onChange={(event) => {
                autoRef.current = event.target.checked;
              }}
            />
            Auto-scroll
          </label>
          <button className="btn btn-ghost btn-sm" onClick={onClear}>
            <Trash2 size={12} /> Limpar
          </button>
        </div>
      </div>
      <div className="serial-output mono">
        {chunks.length === 0 ? (
          <div className="panel-empty">
            O monitor escuta a UART do ATmega328P. Use <code>Serial.begin({baud})</code> no firmware e compile para receber texto real.
          </div>
        ) : null}
        {chunks.map((chunk, index) => (
          <span key={`${chunk.at}-${index}`} className={`serial-chunk ${chunk.direction}`} title={`simulação: ${formatUs(chunk.at)}`}>
            {chunk.text}
          </span>
        ))}
        <div ref={endRef} />
      </div>
      <form
        className="serial-input"
        onSubmit={(event) => {
          event.preventDefault();
          if (!text.trim()) return;
          onSend(text);
          setText('');
        }}
      >
        <input
          className="input mono"
          placeholder={disabled ? 'Execute o firmware para enviar dados' : 'Enviar linha para o Arduino…'}
          value={text}
          onChange={(event) => setText(event.target.value)}
          aria-label="Linha para enviar pela serial"
        />
        <button className="btn" type="submit" disabled={disabled || !text.trim()}>
          <Send size={13} /> Enviar
        </button>
      </form>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Bluetooth                                                           */
/* ------------------------------------------------------------------ */

export interface BluetoothModuleView {
  instanceId: string;
  reference: string;
  name: string;
  model: string;
  state?: Extract<ComponentRuntimeState, { type: 'bluetooth' }>;
}

const BT_DIRECTION_LABEL: Record<BluetoothLogEntry['direction'], string> = {
  host: '→ host',
  'from-host': '→ firmware',
  board: '← módulo',
  at: 'AT',
  system: 'sistema',
};

export function BluetoothPanel({
  modules,
  logs,
  disabled,
  onCommand,
  onClear,
}: {
  modules: BluetoothModuleView[];
  logs: BluetoothLogEntry[];
  disabled: boolean;
  onCommand: (instanceId: string, action: 'connect' | 'disconnect' | 'at-on' | 'at-off' | 'send', text?: string) => void;
  onClear: () => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(modules[0]?.instanceId ?? null);
  const [pin, setPin] = useState('');
  const [text, setText] = useState('');
  const [newline, setNewline] = useState(true);
  const endRef = useRef<HTMLDivElement>(null);

  const selected = modules.find((module) => module.instanceId === selectedId) ?? modules[0] ?? null;

  useEffect(() => {
    if (!modules.length) {
      setSelectedId(null);
      return;
    }
    if (!modules.some((module) => module.instanceId === selectedId)) setSelectedId(modules[0]!.instanceId);
  }, [modules, selectedId]);

  useEffect(() => {
    setPin(selected?.state?.pin ?? '');
  }, [selected?.instanceId, selected?.state?.pin]);

  const moduleLogs = useMemo(
    () => logs.filter((entry) => !selected || entry.instanceId === selected.instanceId),
    [logs, selected],
  );

  /**
   * A UART entrega bytes, não linhas: um `Serial.print` pode chegar em dois
   * flushes. Junta entradas consecutivas da mesma direção para exibir o texto
   * como o host realmente o recebeu, sem quebrar `LED=1` em `LED` e `=1`.
   */
  const renderedLogs = useMemo(() => {
    const merged: Array<{ direction: BluetoothLogEntry['direction']; text: string; key: string; stamp: number }> = [];
    for (const entry of moduleLogs) {
      const last = merged.at(-1);
      if (last && entry.direction === 'host' && last.direction === 'host' && entry.stamp - last.stamp < 120_000) {
        last.text += entry.text;
        last.stamp = entry.stamp;
      } else {
        merged.push({ direction: entry.direction, text: entry.text, key: `${entry.stamp}-${merged.length}`, stamp: entry.stamp });
      }
    }
    return merged;
  }, [moduleLogs]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [moduleLogs.length]);

  if (!modules.length) {
    return (
      <div className="panel-scroll bt-panel">
        <div className="panel-empty">
          <Bluetooth size={17} /> Nenhum módulo Bluetooth no circuito. Adicione um HC-05, HC-06 ou HM-10 na paleta de comunicação.
        </div>
        <div className="bt-hint">
          <strong>Como funciona:</strong> o módulo é um bridge UART real. Ligue <code>VCC</code> em 5 V, <code>GND</code> em GND,{' '}
          <code>TXD</code> em <code>D0</code> e <code>RXD</code> em <code>D1</code>. Cada byte que o firmware escreve em{' '}
          <code>Serial</code> chega aqui; cada byte enviado pelo host entra no <code>Serial.read()</code>.
        </div>
      </div>
    );
  }

  const state = selected?.state;
  const wiring = state?.wiring;
  const connected = state?.connected ?? false;
  const mode = state?.mode ?? 'data';
  const ready = Boolean(state?.wiring.power && state?.wiring.tx && state?.wiring.rx);

  return (
    <div className="panel-scroll bt-panel">
      <div className="panel-tools">
        <div className="bt-module-pick">
          <Bluetooth size={14} />
          {modules.length > 1 ? (
            <select
              className="select input-sm"
              value={selected?.instanceId ?? ''}
              onChange={(event) => setSelectedId(event.target.value)}
              aria-label="Módulo Bluetooth"
            >
              {modules.map((module) => (
                <option key={module.instanceId} value={module.instanceId}>
                  {module.reference} · {module.name}
                </option>
              ))}
            </select>
          ) : (
            <span className="mono small">
              {selected?.reference} · {selected?.name}
            </span>
          )}
          <span className={`badge ${connected ? 'badge-success' : mode === 'at' ? 'badge-warn' : ''}`}>
            {connected ? <BluetoothConnected size={11} /> : mode === 'at' ? <Radio size={11} /> : <BluetoothOff size={11} />}
            {connected ? 'conectado' : mode === 'at' ? 'modo AT' : 'anunciando'}
          </span>
        </div>
        <button className="btn btn-ghost btn-sm" onClick={onClear}>
          <Trash2 size={12} /> Limpar
        </button>
      </div>

      <div className="bt-grid">
        <section className="bt-card">
          <div className="eyebrow">Rádio</div>
          <div className="bt-name">
            <strong>{state?.deviceName ?? selected?.name}</strong>
            <span className="mono small">{state?.address ?? '—'}</span>
          </div>
          <div className="runtime-grid">
            <span>Modelo</span>
            <strong className="mono">{selected?.model}</strong>
            <span>Serviço</span>
            <strong className="mono">{state?.kind === 'ble' ? 'FFE0 / FFE1' : 'SPP'}</strong>
            <span>Baud</span>
            <strong className="mono">
              {state?.baud ?? '—'} {state?.baudOk ? '✓' : '≠ UART'}
            </strong>
            <span>Host</span>
            <strong className="mono">{state?.connected ? 'conectado' : '—'}</strong>
          </div>
          <div className="bt-wiring">
            <span className={wiring?.power ? 'ok' : 'bad'}>
              <Link2 size={11} /> VCC/GND
            </span>
            <span className={wiring?.tx ? 'ok' : 'bad'}>
              <Link2 size={11} /> TXD→{wiring?.txPin ?? '—'}
            </span>
            <span className={wiring?.rx ? 'ok' : 'bad'}>
              <Link2 size={11} /> RXD→{wiring?.rxPin ?? '—'}
            </span>
          </div>
          {!ready ? (
            <div className="runtime-warn">
              {!wiring?.power
                ? 'Alimente VCC e GND no 5 V/GND da placa.'
                : 'O bridge usa a UART de hardware: TXD em D0 e RXD em D1.'}
            </div>
          ) : null}
          {state?.lastError ? <div className="runtime-warn">{state.lastError}</div> : null}
          <div className="bt-actions">
            {mode === 'data' ? (
              <>
                <label className="bt-pin">
                  <span className="small muted">{state?.kind === 'ble' ? 'PIN (BLE não usa)' : 'PIN'}</span>
                  <input
                    className="input input-sm mono"
                    value={pin}
                    inputMode="numeric"
                    maxLength={4}
                    onChange={(event) => setPin(event.target.value.replace(/\D/g, ''))}
                    disabled={disabled || state?.kind === 'ble'}
                    aria-label="PIN de pareamento"
                  />
                </label>
                <button
                  className={`btn btn-sm ${connected ? '' : 'btn-primary'}`}
                  disabled={disabled || !ready}
                  onClick={() => onCommand(selected!.instanceId, connected ? 'disconnect' : 'connect', pin)}
                >
                  {connected ? <Unplug size={13} /> : <BluetoothConnected size={13} />}
                  {connected ? 'Desconectar' : 'Parear e conectar'}
                </button>
              </>
            ) : (
              <button className="btn btn-sm" disabled={disabled} onClick={() => onCommand(selected!.instanceId, 'at-off')}>
                <BluetoothConnected size={13} /> Sair do modo AT
              </button>
            )}
            {mode === 'data' ? (
              <button className="btn btn-sm" disabled={disabled || !ready} onClick={() => onCommand(selected!.instanceId, 'at-on')}>
                <Radio size={13} /> Entrar em modo AT
              </button>
            ) : null}
          </div>
          <div className="bt-counters mono small">
            <span>TX {state?.txBytes ?? 0} B</span>
            <span>RX {state?.rxBytes ?? 0} B</span>
            <span>descartados {state?.droppedBytes ?? 0} B</span>
          </div>
        </section>

        <section className="bt-card bt-console-card">
          <div className="eyebrow">Ponte UART · dados reais do firmware</div>
          <div className="bt-log mono">
            {moduleLogs.length === 0 ? (
              <div className="panel-empty">
                {disabled
                  ? 'Execute o firmware para abrir a ponte.'
                  : mode === 'at'
                    ? 'Modo AT: escreva comandos AT pelo firmware (Serial.print) e veja as respostas aqui.'
                    : 'Conecte o host e envie dados, ou deixe o firmware escrever em Serial.'}
              </div>
            ) : null}
            {renderedLogs.map((entry) => (
              <div key={entry.key} className={`bt-line ${entry.direction}`}>
                <span className="bt-dir">{BT_DIRECTION_LABEL[entry.direction]}</span>
                <span className="bt-text">{entry.text.replace(/\r/g, '␍').replace(/\n/g, '␊\n')}</span>
              </div>
            ))}
            <div ref={endRef} />
          </div>
          {mode === 'at' ? (
            <div className="bt-hint">
              O modo AT é do módulo, não do host. Compile um sketch que envie a linha terminada em <code>\r\n</code>:
              <pre className="mono">{'Serial.begin(9600);\nSerial.print("AT+NAME?\\r\\n");\ndelay(300);\nwhile (Serial.available()) Serial.write(Serial.read());'}</pre>
            </div>
          ) : (
            <form
              className="bt-send"
              onSubmit={(event) => {
                event.preventDefault();
                if (!text.trim()) return;
                onCommand(selected!.instanceId, 'send', newline ? `${text}\n` : text);
                setText('');
              }}
            >
              <input
                className="input mono"
                placeholder={disabled ? 'Execute o firmware para enviar' : connected ? 'Enviar para o firmware…' : 'Conecte o host primeiro'}
                value={text}
                onChange={(event) => setText(event.target.value)}
                disabled={disabled || !connected}
                aria-label="Dados para enviar ao firmware via Bluetooth"
              />
              <label className="checkbox small">
                <input type="checkbox" checked={newline} onChange={(event) => setNewline(event.target.checked)} />
                \n
              </label>
              <button className="btn" type="submit" disabled={disabled || !connected || !text.trim()}>
                <Send size={13} /> Enviar
              </button>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Gráficos                                                            */
/* ------------------------------------------------------------------ */

function useCanvas(draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void, height = 168) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (!parent) return;
    let frame = 0;
    const render = () => {
      const width = Math.max(240, parent.clientWidth);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      draw(ctx, width, height);
    };
    const schedule = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(render);
    };
    schedule();
    const observer = new ResizeObserver(schedule);
    observer.observe(parent);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [draw, height]);
  return ref;
}

export function ScopePanel({
  history,
  labels,
  version,
  active,
}: {
  history: Map<string, VoltageSample[]>;
  labels: Record<string, string[]>;
  version: number;
  active: boolean;
}) {
  const [channels, setChannels] = useState<string[]>([]);
  const available = useMemo(() => Object.keys(labels), [labels]);

  useEffect(() => {
    if (channels.length || !available.length) return;
    const preferred = available
      .filter((net) => (labels[net] ?? []).some((label) => /^(D\d+|A\d+|5V|3V3|GND|VIN)$/i.test(label)))
      .slice(0, 3);
    setChannels(preferred.length ? preferred : available.slice(0, 3));
  }, [available, labels, channels.length]);

  const toggle = (net: string) => {
    setChannels((current) => (current.includes(net) ? current.filter((n) => n !== net) : current.length >= 4 ? current : [...current, net]));
  };

  const maxVoltage = useMemo(() => {
    let max = 5.5;
    for (const net of channels) {
      for (const sample of history.get(net) ?? []) if (sample.value !== null && sample.value > max) max = sample.value;
    }
    return max <= 5.5 ? 5.5 : Math.ceil(max / 5) * 5;
  }, [channels, history, version]);

  const draw = useCallback(
    (ctx: CanvasRenderingContext2D, width: number, height: number) => {
      const padL = 42;
      const padR = 12;
      const padT = 12;
      const padB = 24;
      const plotW = width - padL - padR;
      const plotH = height - padT - padB;
      const maxT = Math.max(0, ...[...history.values()].flatMap((list) => list.map((s) => s.t)));
      const windowUs = 2_000_000;
      const start = Math.max(0, maxT - windowUs);
      const end = Math.max(windowUs, maxT);
      const style = getComputedStyle(document.documentElement);
      const line = style.getPropertyValue('--line').trim() || '#e2e3dc';
      const faint = style.getPropertyValue('--faint').trim() || '#8d949e';
      const muted = style.getPropertyValue('--muted').trim() || '#69717d';

      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.fillStyle = muted;
      ctx.strokeStyle = line;
      ctx.lineWidth = 1;
      for (let v = 0; v <= maxVoltage; v += 1) {
        const y = padT + plotH - (v / maxVoltage) * plotH;
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(width - padR, y);
        ctx.stroke();
        if (v % (maxVoltage > 8 ? 2 : 1) === 0) {
          ctx.fillText(`${v}V`, 4, y + 3);
        }
      }
      const steps = 5;
      for (let i = 0; i <= steps; i++) {
        const x = padL + (i / steps) * plotW;
        const t = start + ((end - start) * i) / steps;
        ctx.beginPath();
        ctx.moveTo(x, padT);
        ctx.lineTo(x, padT + plotH);
        ctx.stroke();
        ctx.fillStyle = faint;
        ctx.fillText(`${(t / 1000).toFixed(0)}ms`, x - 12, height - 7);
      }

      channels.forEach((net, index) => {
        const samples = history.get(net) ?? [];
        if (!samples.length) return;
        ctx.strokeStyle = SCOPE_COLORS[index % SCOPE_COLORS.length]!;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        let started = false;
        for (const sample of samples) {
          if (sample.t < start) continue;
          const x = padL + ((sample.t - start) / (end - start)) * plotW;
          const value = sample.value ?? 0;
          const y = padT + plotH - (Math.max(0, Math.min(maxVoltage, value)) / maxVoltage) * plotH;
          if (!started) {
            ctx.moveTo(x, y);
            started = true;
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.stroke();
      });

      if (!channels.some((net) => (history.get(net) ?? []).length)) {
        ctx.fillStyle = muted;
        ctx.font = '12px Inter, sans-serif';
        ctx.fillText(active ? 'Aguardando amostras de tensão do solver…' : 'Execute o firmware para alimentar o osciloscópio.', padL + 18, padT + plotH / 2);
      }
    },
    [active, channels, history, maxVoltage, version],
  );

  const ref = useCanvas(draw);

  return (
    <div className="panel-scroll scope-panel">
      <div className="panel-tools scope-tools">
        <span className="small muted">Tensão por nó · janela de 2 s · solver DC</span>
        <div className="chip-row">
          {available.slice(0, 16).map((net) => {
            const selected = channels.includes(net);
            return (
              <button key={net} className={`chip ${selected ? 'active' : ''}`} onClick={() => toggle(net)} title={net}>
                {selected ? <span className="scope-dot" style={{ background: SCOPE_COLORS[channels.indexOf(net) % SCOPE_COLORS.length] }} /> : null}
                {(labels[net] ?? [net]).slice(0, 2).join(' / ')}
              </button>
            );
          })}
          {available.length === 0 ? <span className="small faint">Nenhum nó disponível antes da execução.</span> : null}
        </div>
      </div>
      <div className="chart-wrap">
        <canvas ref={ref} role="img" aria-label="Gráfico de tensão dos nós do circuito" />
      </div>
      <div className="scope-legend">
        {channels.map((net, index) => {
          const samples = history.get(net) ?? [];
          const last = [...samples].reverse().find((s) => s.value !== null);
          return (
            <span key={net} className="scope-channel">
              <span className="scope-dot" style={{ background: SCOPE_COLORS[index % SCOPE_COLORS.length] }} />
              <span className="mono">{(labels[net] ?? [net]).slice(0, 2).join(' / ')}</span>
              <strong className="mono">{last?.value === null || last?.value === undefined ? '—' : `${last.value.toFixed(2)} V`}</strong>
            </span>
          );
        })}
      </div>
    </div>
  );
}

export function LogicPanel({ samples, version, active }: { samples: DigitalSample[]; version: number; active: boolean }) {
  const pins = useMemo(() => {
    const set = new Set<string>();
    for (const sample of samples) set.add(sample.pin);
    return [...set].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
  }, [samples, version]);
  const [channels, setChannels] = useState<string[]>([]);

  useEffect(() => {
    if (channels.length || !pins.length) return;
    const preferred = ['D2', 'D9', 'D13', 'D8'].filter((pin) => pins.includes(pin));
    setChannels((preferred.length ? preferred : pins.slice(0, 4)).slice(0, 4));
  }, [pins, channels.length]);

  const maxT = useMemo(() => (samples.length ? samples[samples.length - 1]!.t : 0), [samples, version]);

  const draw = useCallback(
    (ctx: CanvasRenderingContext2D, width: number, height: number) => {
      const padL = 44;
      const padR = 12;
      const padT = 12;
      const rowH = Math.max(22, (height - padT - 10) / Math.max(1, channels.length));
      const windowUs = 2_000_000;
      const start = Math.max(0, maxT - windowUs);
      const end = Math.max(windowUs, maxT);
      const style = getComputedStyle(document.documentElement);
      const line = style.getPropertyValue('--line').trim() || '#e2e3dc';
      const faint = style.getPropertyValue('--faint').trim() || '#8d949e';
      const muted = style.getPropertyValue('--muted').trim() || '#69717d';

      if (!channels.length) {
        ctx.fillStyle = muted;
        ctx.font = '12px Inter, sans-serif';
        ctx.fillText(active ? 'Nenhuma transição digital registrada ainda.' : 'Execute o firmware para ver as transições de pino.', padL + 12, height / 2);
        return;
      }

      channels.forEach((pin, row) => {
        const top = padT + row * rowH;
        const mid = top + rowH * 0.5;
        ctx.fillStyle = muted;
        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.fillText(pin, 6, mid + 3);
        ctx.strokeStyle = line;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padL, mid);
        ctx.lineTo(width - padR, mid);
        ctx.stroke();

        const pinSamples = samples.filter((sample) => sample.pin === pin && sample.t >= start);
        const before = samples.filter((sample) => sample.pin === pin && sample.t < start).at(-1);
        let previous = before?.value ?? false;
        let previousX = padL;
        ctx.strokeStyle = LOGIC_COLORS[row % LOGIC_COLORS.length]!;
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        ctx.moveTo(padL, mid - (previous ? rowH * 0.28 : -rowH * 0.28));
        for (const sample of pinSamples) {
          const x = padL + ((sample.t - start) / (end - start)) * (width - padL - padR);
          const y = mid - (previous ? rowH * 0.28 : -rowH * 0.28);
          ctx.lineTo(x, y);
          const nextY = mid - (sample.value ? rowH * 0.28 : -rowH * 0.28);
          ctx.lineTo(x, nextY);
          previous = sample.value;
          previousX = x;
        }
        ctx.lineTo(width - padR, mid - (previous ? rowH * 0.28 : -rowH * 0.28));
        ctx.stroke();
        void previousX;
      });

      ctx.fillStyle = faint;
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.fillText(`${(start / 1000).toFixed(0)}ms`, padL, height - 4);
      ctx.fillText(`${(end / 1000).toFixed(0)}ms`, width - padR - 34, height - 4);
    },
    [active, channels, maxT, samples],
  );

  const ref = useCanvas(draw);
  const toggle = (pin: string) => {
    setChannels((current) => (current.includes(pin) ? current.filter((p) => p !== pin) : current.length >= 6 ? current : [...current, pin]));
  };

  return (
    <div className="panel-scroll logic-panel">
      <div className="panel-tools scope-tools">
        <span className="small muted">Transições digitais · {samples.length} amostras · janela de 2 s</span>
        <div className="chip-row">
          {pins.slice(0, 20).map((pin) => (
            <button key={pin} className={`chip ${channels.includes(pin) ? 'active' : ''}`} onClick={() => toggle(pin)}>
              {pin}
            </button>
          ))}
          {pins.length === 0 ? <span className="small faint">Sem pinos com transição.</span> : null}
        </div>
      </div>
      <div className="chart-wrap">
        <canvas ref={ref} role="img" aria-label="Analisador lógico dos pinos digitais" />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Problemas                                                           */
/* ------------------------------------------------------------------ */

const SEVERITY_META = {
  error: { label: 'Erro', icon: XCircle, className: 'error' },
  warning: { label: 'Aviso', icon: AlertTriangle, className: 'warning' },
  suspect: { label: 'Suspeita', icon: CircleAlert, className: 'suspect' },
  info: { label: 'Info', icon: Info, className: 'info' },
} as const;

export function ProblemsPanel({
  issues,
  counts,
  compile,
  onSelectPin,
}: {
  issues: RuleIssue[];
  counts: Record<'error' | 'warning' | 'suspect' | 'info', number>;
  compile: CompileResult | null;
  onSelectPin: (ref: PinRef) => void;
}) {
  const compileDiagnostics = compile?.diagnostics ?? [];
  const empty = issues.length === 0 && compileDiagnostics.length === 0;
  return (
    <div className="panel-scroll problems-panel">
      <div className="panel-tools">
        <span className="small muted">
          {counts.error} erros · {counts.warning} avisos · {counts.suspect} suspeitas · {counts.info} infos
        </span>
        {compile ? (
          <span className={`badge ${compile.status === 'success' ? 'badge-success' : 'badge-danger'}`}>
            {compile.status === 'success' ? <CheckCircle2 size={11} /> : <XCircle size={11} />} compilação {compile.status}
          </span>
        ) : null}
      </div>
      {empty ? (
        <div className="panel-empty">
          <CheckCircle2 size={17} style={{ color: 'var(--signal)' }} /> Nenhum problema elétrico ou de compilação agora.
        </div>
      ) : null}
      <div className="issue-list">
        {issues.map((issue) => {
          const meta = SEVERITY_META[issue.severity];
          const Icon = meta.icon;
          return (
            <button key={issue.id} className={`issue ${meta.className}`} onClick={() => issue.pins?.[0] && onSelectPin(issue.pins[0])}>
              <Icon size={14} />
              <span>
                <strong>{issue.title}</strong>
                <span>{issue.message}</span>
                {issue.help ? <em>{issue.help}</em> : null}
              </span>
              <ChevronRight size={13} />
            </button>
          );
        })}
        {compileDiagnostics.map((diagnostic, index) => (
          <div key={`${diagnostic.message}-${index}`} className={`issue ${diagnostic.severity === 'error' ? 'error' : diagnostic.severity === 'warning' ? 'warning' : 'info'}`}>
            {diagnostic.severity === 'error' ? <XCircle size={14} /> : diagnostic.severity === 'warning' ? <AlertTriangle size={14} /> : <Info size={14} />}
            <span>
              <strong className="mono">
                {diagnostic.file ?? 'firmware'}
                {diagnostic.line ? `:${diagnostic.line}` : ''}
              </strong>
              <span>{diagnostic.message}</span>
            </span>
          </div>
        ))}
      </div>
      {compile ? (
        <details className="compile-log">
          <summary>
            Saída do arduino-cli · {compile.fqbn} · {compile.isolation}
          </summary>
          <pre className="mono">{compile.log}</pre>
        </details>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Netlist                                                             */
/* ------------------------------------------------------------------ */

export function NetlistPanel({
  circuit,
  voltages,
  onSelectPin,
  compact,
}: {
  circuit: Circuit;
  voltages: Record<string, number | null>;
  onSelectPin: (ref: PinRef) => void;
  compact?: boolean;
}) {
  const result = useMemo(() => validateCircuit(circuit), [circuit]);
  const allNets = result.netlist.nets;
  const nets = allNets.filter((net) => net.pins.length > 1);
  return (
    <div className={`panel-scroll netlist-panel ${compact ? 'compact' : ''}`}>
      <div className="panel-tools">
        <span className="small muted">
          {nets.length} nós conectados ({allNets.length} totais) · {circuit.wires.length} fios · {circuit.instances.length} instâncias
        </span>
        <span className="badge">
          <ListTree size={11} /> netlist
        </span>
      </div>
      <div className="net-list">
        {nets.map((net) => {
          const voltage = voltages[net.id];
          return (
            <div className="net-card" key={net.id}>
              <div className="net-head">
                <span className="mono">{net.name}</span>
                <span className="small faint">{net.pins.length} pinos</span>
                {voltage !== undefined ? <span className="badge mono">{voltage === null ? '— V' : `${voltage.toFixed(2)} V`}</span> : null}
              </div>
              <div className="net-pins">
                {net.pins.map((pin) => {
                  const part = getPart(pin.componentId);
                  return (
                    <button
                      key={`${pin.instanceId}:${pin.pinId}`}
                      className="net-pin"
                      onClick={() => onSelectPin({ instanceId: pin.instanceId, pinId: pin.pinId })}
                      title={`${pin.reference} · ${part?.name ?? pin.componentId}`}
                    >
                      {pin.reference}.{pin.pinLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
