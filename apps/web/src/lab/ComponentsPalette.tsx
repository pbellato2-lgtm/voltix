import { useMemo, useState } from 'react';
import {
  Bluetooth,
  BluetoothConnected,
  CircuitBoard,
  Cpu,
  Gauge,
  Lightbulb,
  Plus,
  Radio,
  Search,
  Sparkles,
  ToggleRight,
  Unplug,
  Waves,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  ALL_PARTS,
  CATALOG_CATEGORIES,
  CATEGORY_LABELS,
  getPart,
  searchParts,
  validateCircuit,
  type ComponentCategory,
  type ComponentDef,
  type ComponentInstance,
  type Project,
} from '@voltix/core';
import type { ComponentRuntimeState, SimState } from '../lib/types';

const CATEGORY_ICONS: Record<string, typeof Zap> = {
  basic: Zap,
  lighting: Lightbulb,
  sensors: Gauge,
  sound: Waves,
  displays: CircuitBoard,
  motors: Cpu,
  communication: Waves,
  power: Zap,
  prototyping: Wrench,
};

function PartGlyph({ part }: { part: ComponentDef }) {
  const Icon = CATEGORY_ICONS[part.category] ?? Zap;
  return (
    <span className={`palette-icon cat-${part.category}`}>
      <Icon size={14} />
    </span>
  );
}

export function ComponentsPalette({
  project,
  selectedId,
  readOnly,
  onAdd,
  onSelect,
  onStartWire,
  onOpenCatalog,
}: {
  project: Project;
  selectedId: string | null;
  readOnly: boolean;
  onAdd: (componentId: string) => void;
  onSelect: (id: string) => void;
  onStartWire: () => void;
  onOpenCatalog: () => void;
}) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<ComponentCategory | ''>('');
  const [tab, setTab] = useState<'parts' | 'placed'>('parts');

  const parts = useMemo(() => {
    const base = query ? searchParts(query, category || undefined) : ALL_PARTS.filter((p) => p.category !== 'boards');
    return base.filter((p) => p.category !== 'boards' && (!category || p.category === category)).slice(0, 90);
  }, [query, category]);

  const placed = project.circuit.instances;
  const breadboard = placed.find((instance) => instance.componentId === 'breadboard-830');

  return (
    <div className="palette">
      <div className="palette-head">
        <div className="tabs tabs-sm">
          <button aria-selected={tab === 'parts'} onClick={() => setTab('parts')}>
            Componentes
          </button>
          <button aria-selected={tab === 'placed'} onClick={() => setTab('placed')}>
            Bancada <span className="badge">{placed.length}</span>
          </button>
        </div>
      </div>

      {tab === 'parts' ? (
        <>
          <div className="palette-search">
            <div className="input-group">
              <Search />
              <input
                className="input input-sm"
                placeholder="Buscar peça…"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-label="Buscar componente para adicionar"
              />
            </div>
            <div className="palette-cats">
              <button className={`chip ${category === '' ? 'active' : ''}`} onClick={() => setCategory('')}>
                Todas
              </button>
              {CATALOG_CATEGORIES.filter((c) => c !== 'boards').map((id) => (
                <button key={id} className={`chip ${category === id ? 'active' : ''}`} onClick={() => setCategory(id)}>
                  {CATEGORY_LABELS[id]}
                </button>
              ))}
            </div>
          </div>
          <div className="palette-scroll">
            {!breadboard ? (
              <button className="palette-item quick-add" onClick={() => onAdd('breadboard-830')} disabled={readOnly}>
                <span className="palette-icon cat-prototyping">
                  <Wrench size={14} />
                </span>
                <span>
                  <strong>Adicionar protoboard 830</strong>
                  <em>A mesa do template já vem montada; aqui você adiciona uma nova.</em>
                </span>
                <Plus size={13} />
              </button>
            ) : null}
            {parts.map((part) => (
              <button key={part.id} className="palette-item" onClick={() => onAdd(part.id)} disabled={readOnly} title={part.description}>
                <PartGlyph part={part} />
                <span>
                  <strong>{part.name}</strong>
                  <em>
                    {part.pins.length} pinos · {part.simulationModel === 'none' ? 'sem modelo comportamental' : part.simulationModel}
                  </em>
                </span>
                <Plus size={13} />
              </button>
            ))}
            {parts.length === 0 ? <div className="panel-empty">Nenhuma peça encontrada para “{query}”.</div> : null}
            <button className="palette-more" onClick={onOpenCatalog}>
              Ver catálogo completo de {ALL_PARTS.length} peças
            </button>
          </div>
        </>
      ) : (
        <div className="placed-list">
          <div className="placed-group">
            <div className="placed-label">Placa</div>
            {placed
              .filter((instance) => instance.id === project.circuit.boardInstanceId)
              .map((instance) => (
                <PlacedRow key={instance.id} instance={instance} selected={selectedId === instance.id} onSelect={() => onSelect(instance.id)} />
              ))}
          </div>
          <div className="placed-group">
            <div className="placed-label">Componentes</div>
            {placed.filter((instance) => instance.id !== project.circuit.boardInstanceId).length === 0 ? (
              <div className="panel-empty small">Nada além da placa. Adicione peças na aba Componentes.</div>
            ) : null}
            {placed
              .filter((instance) => instance.id !== project.circuit.boardInstanceId)
              .map((instance) => (
                <PlacedRow key={instance.id} instance={instance} selected={selectedId === instance.id} onSelect={() => onSelect(instance.id)} />
              ))}
          </div>
          <div className="placed-group">
            <div className="placed-label">Fios · {project.circuit.wires.length}</div>
            <button className="btn btn-sm" onClick={onStartWire} disabled={readOnly} style={{ margin: 10 }}>
              <Sparkles size={12} /> Modo fio
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function PlacedRow({ instance, selected, onSelect }: { instance: ComponentInstance; selected: boolean; onSelect: () => void }) {
  const part = getPart(instance.componentId);
  return (
    <button className={`placed-row ${selected ? 'active' : ''}`} onClick={onSelect}>
      <span className="placed-ref mono">{instance.reference}</span>
      <span className="placed-name">{part?.shortName ?? part?.name ?? instance.componentId}</span>
      {part?.category === 'boards' ? <span className="badge">placa</span> : null}
    </button>
  );
}

function SevenSegmentGlyph({ active }: { active: Set<string> }) {
  const on = (segment: string) => (active.has(segment) ? '#ff5a4a' : '#2a2f37');
  return (
    <svg viewBox="0 0 40 66" width="62" height="102" aria-label={`Segmentos ativos: ${[...active].join(', ') || 'nenhum'}`} role="img">
      <rect x="1" y="1" width="38" height="64" rx="4" fill="#12161c" />
      <rect x="8" y="6" width="24" height="5" rx="2" fill={on('a')} />
      <rect x="32" y="9" width="5" height="22" rx="2" fill={on('b')} />
      <rect x="32" y="34" width="5" height="22" rx="2" fill={on('c')} />
      <rect x="8" y="56" width="24" height="5" rx="2" fill={on('d')} />
      <rect x="3" y="34" width="5" height="22" rx="2" fill={on('e')} />
      <rect x="3" y="9" width="5" height="22" rx="2" fill={on('f')} />
      <rect x="8" y="31" width="24" height="5" rx="2" fill={on('g')} />
      <circle cx="35.5" cy="58.5" r="3" fill={on('dp')} />
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Inspector                                                           */
/* ------------------------------------------------------------------ */

export function Inspector({
  project,
  selection,
  pendingPin,
  readOnly,
  runtime,
  simState,
  onMove,
  onRotate,
  onProperty,
  onDuplicate,
  onDelete,
  onStartWire,
  onPressButton,
  onSimInput,
  onOpenBluetooth,
}: {
  project: Project;
  selection: { kind: 'instance'; id: string } | { kind: 'wire'; id: string } | null;
  pendingPin: { instanceId: string; pinId: string } | null;
  readOnly: boolean;
  runtime: ComponentRuntimeState | undefined;
  simState: SimState | 'idle' | 'connecting';
  onMove: (position: { x: number; y: number; z: number }) => void;
  onRotate: () => void;
  onProperty: (id: string, value: string | number | boolean) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onStartWire: (ref: { instanceId: string; pinId: string }) => void;
  onPressButton: (pressed: boolean) => void;
  onSimInput: (key: string, value: unknown) => void;
  onOpenBluetooth?: () => void;
}) {
  if (selection?.kind === 'wire') {
    const wire = project.circuit.wires.find((w) => w.id === selection.id);
    if (!wire) return <InspectorEmpty />;
    const from = project.circuit.instances.find((i) => i.id === wire.from.instanceId);
    const to = project.circuit.instances.find((i) => i.id === wire.to.instanceId);
    const fromPart = from ? getPart(from.componentId) : null;
    const toPart = to ? getPart(to.componentId) : null;
    const fromPin = fromPart?.pins.find((p) => p.id === wire.from.pinId);
    const toPin = toPart?.pins.find((p) => p.id === wire.to.pinId);
    return (
      <div className="inspector">
        <div className="inspector-head">
          <div>
            <div className="eyebrow">Fio</div>
            <h2>conexão</h2>
          </div>
          <span className="wire-swatch" style={{ background: wire.color }} />
        </div>
        <div className="inspector-section">
          <div className="wire-endpoint">
            <span className="badge mono">{from?.reference}</span>
            <strong>{fromPin?.label ?? wire.from.pinId}</strong>
            <span className="small muted">{fromPart?.name}</span>
          </div>
          <div className="wire-line" aria-hidden />
          <div className="wire-endpoint">
            <span className="badge mono">{to?.reference}</span>
            <strong>{toPin?.label ?? wire.to.pinId}</strong>
            <span className="small muted">{toPart?.name}</span>
          </div>
        </div>
        <div className="inspector-foot">
          <button className="btn btn-danger btn-sm" onClick={onDelete} disabled={readOnly}>
            Remover fio
          </button>
        </div>
      </div>
    );
  }

  if (!selection || selection.kind !== 'instance') return <InspectorEmpty />;
  const instance = project.circuit.instances.find((i) => i.id === selection.id);
  if (!instance) return <InspectorEmpty />;
  const part = getPart(instance.componentId);
  if (!part) return <InspectorEmpty />;
  const isBoard = instance.id === project.circuit.boardInstanceId;
  const netlist = validateCircuit(project.circuit).netlist;
  const instanceRuntime = runtime;

  return (
    <div className="inspector">
      <div className="inspector-head">
        <div>
          <div className="eyebrow">{isBoard ? 'Placa principal' : part.subcategory}</div>
          <h2>{part.name}</h2>
          <div className="small muted mono">
            {instance.reference} · {part.model}
          </div>
        </div>
        <PartGlyph part={part} />
      </div>

      {instanceRuntime?.type === 'led' ? (
        <div className="runtime-box">
          <div className="eyebrow">Tempo real</div>
          <div className="runtime-grid">
            <span>Corrente</span>
            <strong className="mono">{instanceRuntime.currentA === null ? '—' : `${(instanceRuntime.currentA * 1000).toFixed(1)} mA`}</strong>
            <span>Tensão</span>
            <strong className="mono">{instanceRuntime.voltage === null ? '—' : `${instanceRuntime.voltage.toFixed(2)} V`}</strong>
            <span>Brilho</span>
            <strong className="mono">{Math.round(instanceRuntime.brightness * 100)}%</strong>
          </div>
          {instanceRuntime.overcurrent ? <div className="runtime-warn">Corrente acima do nominal — verifique o resistor.</div> : null}
        </div>
      ) : null}

      {instanceRuntime?.type === 'resistor' ? (
        <div className="runtime-box">
          <div className="eyebrow">Tempo real</div>
          <div className="runtime-grid">
            <span>Corrente</span>
            <strong className="mono">{instanceRuntime.currentA === null ? '—' : `${(instanceRuntime.currentA * 1000).toFixed(2)} mA`}</strong>
            <span>Potência</span>
            <strong className="mono">{instanceRuntime.powerW === null ? '—' : `${(instanceRuntime.powerW * 1000).toFixed(2)} mW`}</strong>
          </div>
          {instanceRuntime.overpower ? <div className="runtime-warn">Potência acima de 1/4 W.</div> : null}
        </div>
      ) : null}

      {instanceRuntime?.type === 'button' ? (
        <div className="runtime-box">
          <div className="eyebrow">Entrada digital</div>
          <div className="runtime-grid">
            <span>Estado</span>
            <strong className="mono">{instanceRuntime.pressed ? 'pressionado' : 'solto'}</strong>
          </div>
          <button
            className="btn btn-sm"
            disabled={simState !== 'running'}
            onPointerDown={() => onPressButton(true)}
            onPointerUp={() => onPressButton(false)}
            onPointerLeave={() => onPressButton(false)}
          >
            <ToggleRight size={13} /> Segurar botão
          </button>
        </div>
      ) : null}

      {instanceRuntime?.type === 'rgb-led' ? (
        <div className="runtime-box">
          <div className="eyebrow">Tempo real · 3 canais</div>
          <div className="runtime-color-row">
            <span
              className="runtime-color-swatch"
              style={{
                background: `rgb(${Math.round(Math.min(1, instanceRuntime.channels.r) * 255)}, ${Math.round(
                  Math.min(1, instanceRuntime.channels.g) * 255,
                )}, ${Math.round(Math.min(1, instanceRuntime.channels.b) * 255)})`,
              }}
            />
            <div className="runtime-grid">
              <span>R</span>
              <strong className="mono">{Math.round(instanceRuntime.channels.r * 100)}%</strong>
              <span>G</span>
              <strong className="mono">{Math.round(instanceRuntime.channels.g * 100)}%</strong>
              <span>B</span>
              <strong className="mono">{Math.round(instanceRuntime.channels.b * 100)}%</strong>
            </div>
          </div>
          <div className="small muted">Cada canal tem Vf próprio: R 2,0 V · G 2,1 V · B 3,0 V.</div>
        </div>
      ) : null}

      {instanceRuntime?.type === 'seven-segment' ? (
        <div className="runtime-box">
          <div className="eyebrow">Tempo real · segmentos</div>
          <div className="runtime-sevenseg">
            <SevenSegmentGlyph active={new Set(instanceRuntime.segments)} />
            <div>
              <div className="runtime-grid">
                <span>Ativos</span>
                <strong className="mono">{instanceRuntime.segments.length ? instanceRuntime.segments.join(' ') : '—'}</strong>
              </div>
              <div className="small muted">Cátodo comum. Cada segmento é medido pela tensão real.</div>
            </div>
          </div>
        </div>
      ) : null}

      {instanceRuntime?.type === 'traffic-light' ? (
        <div className="runtime-box">
          <div className="eyebrow">Tempo real · semáforo</div>
          <div className="runtime-traffic">
            {(
              [
                ['r', 'Vermelho', '#e5443b'],
                ['b', 'Amarelo', '#e5b93b'],
                ['g', 'Verde', '#3fb56a'],
              ] as const
            ).map(([channel, label, color]) => (
              <span key={channel} className="traffic-lens" style={{ background: color, opacity: 0.18 + Math.min(1, instanceRuntime.channels[channel]) * 0.82 }} title={label} />
            ))}
          </div>
          <div className="runtime-grid">
            <span>R / Y / G</span>
            <strong className="mono">
              {Math.round(instanceRuntime.channels.r * 100)} / {Math.round(instanceRuntime.channels.b * 100)} /{' '}
              {Math.round(instanceRuntime.channels.g * 100)}%
            </strong>
          </div>
        </div>
      ) : null}

      {instanceRuntime?.type === 'buzzer' ? (
        <div className="runtime-box">
          <div className="eyebrow">Saída sonora</div>
          <div className="runtime-grid">
            <span>Estado</span>
            <strong className="mono">{instanceRuntime.on ? 'soando' : 'silencioso'}</strong>
            <span>Frequência</span>
            <strong className="mono">{instanceRuntime.frequencyHz ? `${Math.round(instanceRuntime.frequencyHz)} Hz` : '—'}</strong>
            <span>Tipo</span>
            <strong className="mono">{instanceRuntime.kind === 'active' ? 'ativo' : 'passivo'}</strong>
          </div>
          <div className="small muted">O navegador sintetiza o tom após o primeiro clique em Compilar/Executar. Volume limitado.</div>
        </div>
      ) : null}

      {instanceRuntime?.type === 'relay' ? (
        <div className="runtime-box">
          <div className="eyebrow">Contato do relé</div>
          <div className="runtime-grid">
            <span>Bobina</span>
            <strong className="mono">{instanceRuntime.energized ? 'energizada' : 'em repouso'}</strong>
            <span>Contato</span>
            <strong className="mono">{instanceRuntime.energized ? 'COM–NO fechado' : 'COM–NC fechado'}</strong>
          </div>
          {instanceRuntime.energized ? <div className="runtime-warn">Carga externa pode estar energizada.</div> : null}
        </div>
      ) : null}

      {instanceRuntime?.type === 'pir' ? (
        <div className="runtime-box">
          <div className="eyebrow">Detecção de movimento</div>
          <div className="runtime-grid">
            <span>Saída</span>
            <strong className="mono">{instanceRuntime.motion ? 'HIGH · movimento' : 'LOW · repouso'}</strong>
          </div>
          <button className="btn btn-sm" disabled={simState !== 'running'} onClick={() => onSimInput('motion', true)}>
            <ToggleRight size={13} /> Detectar movimento
          </button>
        </div>
      ) : null}

      {instanceRuntime?.type === 'analog-sensor' ? (
        <div className="runtime-box">
          <div className="eyebrow">{instanceRuntime.kind === 'flame' ? 'Chama' : 'Umidade do solo'}</div>
          <div className="runtime-grid">
            <span>Leitura</span>
            <strong className="mono">{instanceRuntime.value.toFixed(0)}%</strong>
            <span>AO</span>
            <strong className="mono">{instanceRuntime.voltage === null ? '—' : `${instanceRuntime.voltage.toFixed(2)} V`}</strong>
            <span>DO</span>
            <strong className="mono">{instanceRuntime.digital ? 'HIGH' : 'LOW'}</strong>
          </div>
          <div className="small muted">Ajuste o valor nas propriedades; durante a execução ele é enviado ao modelo sem alterar o documento.</div>
        </div>
      ) : null}

      {instanceRuntime?.type === 'joystick' ? (
        <div className="runtime-box">
          <div className="eyebrow">Eixos do joystick</div>
          <div className="runtime-grid">
            <span>X</span>
            <strong className="mono">{instanceRuntime.x.toFixed(0)}%</strong>
            <span>Y</span>
            <strong className="mono">{instanceRuntime.y.toFixed(0)}%</strong>
            <span>Botão</span>
            <strong className="mono">{instanceRuntime.pressed ? 'pressionado' : 'solto'}</strong>
          </div>
          <button
            className="btn btn-sm"
            disabled={simState !== 'running'}
            onPointerDown={() => onSimInput('pressed', true)}
            onPointerUp={() => onSimInput('pressed', false)}
            onPointerLeave={() => onSimInput('pressed', false)}
          >
            <ToggleRight size={13} /> Segurar botão
          </button>
        </div>
      ) : null}

      {instanceRuntime?.type === 'keypad' ? (
        <div className="runtime-box">
          <div className="eyebrow">Teclado 4×4 · tecla ativa</div>
          <div className="runtime-grid">
            <span>Tecla</span>
            <strong className="mono">{instanceRuntime.key ?? '—'}</strong>
          </div>
          <div className="keypad-grid">
            {[
              ['1', '2', '3', 'A'],
              ['4', '5', '6', 'B'],
              ['7', '8', '9', 'C'],
              ['*', '0', '#', 'D'],
            ].flat().map((key) => (
              <button
                key={key}
                className={`keypad-key ${instanceRuntime.key === key ? 'active' : ''}`}
                disabled={simState !== 'running'}
                onPointerDown={() => onSimInput('key', key)}
                onPointerUp={() => onSimInput('key', '')}
                onPointerLeave={() => onSimInput('key', '')}
                aria-label={`Tecla ${key}`}
              >
                {key}
              </button>
            ))}
          </div>
          <div className="small muted">
            O firmware precisa varrer linhas e colunas com pull-ups e dar ~1 ms após selecionar a linha. Uma tecla por vez.
          </div>
        </div>
      ) : null}

      {instanceRuntime?.type === 'rotary-encoder' ? (
        <div className="runtime-box">
          <div className="eyebrow">Encoder incremental</div>
          <div className="runtime-grid">
            <span>Posição</span>
            <strong className="mono">{instanceRuntime.position} passos</strong>
            <span>Fase A/B</span>
            <strong className="mono">
              {instanceRuntime.phase === 0 ? '11' : instanceRuntime.phase === 1 ? '01' : instanceRuntime.phase === 2 ? '00' : '10'}
            </strong>
            <span>Botão</span>
            <strong className="mono">{instanceRuntime.pressed ? 'pressionado' : 'solto'}</strong>
          </div>
          <div className="encoder-controls">
            <button className="btn btn-sm" disabled={simState !== 'running'} onClick={() => onSimInput('rotate', -1)} aria-label="Girar anti-horário">
              ⟲ anti-horário
            </button>
            <button className="btn btn-sm" disabled={simState !== 'running'} onClick={() => onSimInput('rotate', 1)} aria-label="Girar horário">
              horário ⟳
            </button>
          </div>
          <button
            className="btn btn-sm"
            disabled={simState !== 'running'}
            onPointerDown={() => onSimInput('pressed', true)}
            onPointerUp={() => onSimInput('pressed', false)}
            onPointerLeave={() => onSimInput('pressed', false)}
          >
            <ToggleRight size={13} /> Segurar botão
          </button>
        </div>
      ) : null}

      {instanceRuntime?.type === 'stepper' ? (
        <div className="runtime-box">
          <div className="eyebrow">Motor de passo</div>
          <div className="runtime-grid">
            <span>Ângulo</span>
            <strong className="mono">{instanceRuntime.angle.toFixed(1)}°</strong>
            <span>Meias-passos</span>
            <strong className="mono">{instanceRuntime.steps}</strong>
          </div>
          <div className="small muted">O ângulo vem da sequência real observada em IN1–IN4.</div>
        </div>
      ) : null}

      {instanceRuntime?.type === 'bluetooth' ? (
        <div className="runtime-box">
          <div className="eyebrow">Bluetooth · {instanceRuntime.kind === 'ble' ? 'BLE FFE0/FFE1' : 'SPP'}</div>
          <div className="runtime-grid">
            <span>Estado</span>
            <strong className="mono">
              {instanceRuntime.connected ? 'conectado' : instanceRuntime.mode === 'at' ? 'modo AT' : 'anunciando'}
            </strong>
            <span>Endereço</span>
            <strong className="mono">{instanceRuntime.address}</strong>
            <span>Baud</span>
            <strong className="mono">
              {instanceRuntime.baud} {instanceRuntime.baudOk ? '✓' : '≠ UART'}
            </strong>
            <span>TX / RX</span>
            <strong className="mono">
              {instanceRuntime.txBytes} / {instanceRuntime.rxBytes} B
            </strong>
          </div>
          <div className="bt-wiring">
            <span className={instanceRuntime.wiring.power ? 'ok' : 'bad'}>VCC/GND</span>
            <span className={instanceRuntime.wiring.tx ? 'ok' : 'bad'}>TXD→{instanceRuntime.wiring.txPin ?? '—'}</span>
            <span className={instanceRuntime.wiring.rx ? 'ok' : 'bad'}>RXD→{instanceRuntime.wiring.rxPin ?? '—'}</span>
          </div>
          {instanceRuntime.lastError ? <div className="runtime-warn">{instanceRuntime.lastError}</div> : null}
          <div className="bt-inspector-actions">
            <button
              className="btn btn-sm"
              disabled={simState !== 'running' || instanceRuntime.mode === 'at'}
              onClick={() => onSimInput('connected', instanceRuntime.connected ? false : instanceRuntime.pin)}
            >
              {instanceRuntime.connected ? <Unplug size={13} /> : <BluetoothConnected size={13} />}
              {instanceRuntime.connected ? 'Desconectar' : 'Conectar'}
            </button>
            <button
              className="btn btn-sm"
              disabled={simState !== 'running'}
              onClick={() => onSimInput('mode', instanceRuntime.mode === 'at' ? 'data' : 'at')}
            >
              <Radio size={13} /> {instanceRuntime.mode === 'at' ? 'Sair do AT' : 'Modo AT'}
            </button>
            {onOpenBluetooth ? (
              <button className="btn btn-sm" onClick={onOpenBluetooth}>
                <Bluetooth size={13} /> Painel
              </button>
            ) : null}
          </div>
          <div className="small muted">A ponte usa D0/D1. O PIN vem das propriedades do módulo.</div>
        </div>
      ) : null}

      {!isBoard ? (
        <div className="inspector-section">
          <div className="inspector-label">Posição (mm)</div>
          <div className="axis-inputs">
            {(['x', 'y', 'z'] as const).map((axis) => (
              <label key={axis}>
                <span>{axis.toUpperCase()}</span>
                <input
                  className="input input-sm mono"
                  type="number"
                  step={0.5}
                  value={Math.round(instance.position[axis] * 100) / 100}
                  disabled={readOnly}
                  onChange={(event) => {
                    const value = Number(event.target.value);
                    if (Number.isFinite(value)) onMove({ ...instance.position, [axis]: value });
                  }}
                />
              </label>
            ))}
          </div>
          <div className="inspector-row">
            <span className="small muted">Rotação Y: {instance.rotation.y}°</span>
            <button className="btn btn-sm" onClick={onRotate} disabled={readOnly}>
              Girar 90°
            </button>
          </div>
        </div>
      ) : null}

      {part.properties.length ? (
        <div className="inspector-section">
          <div className="inspector-label">Propriedades</div>
          <div className="property-list">
            {part.properties.map((property) => (
              <PropertyField
                key={property.id}
                property={property}
                value={instance.properties[property.id] ?? property.default}
                disabled={readOnly}
                onChange={(value) => onProperty(property.id, value)}
              />
            ))}
          </div>
        </div>
      ) : null}

      <div className="inspector-section">
        <div className="inspector-label">Pinos e rede</div>
        <div className="pin-table">
          {part.pins.map((pin) => {
            const key = `${instance.id}:${pin.id}`;
            const netId = netlist.pinToNet.get(key);
            const net = netlist.nets.find((n) => n.id === netId);
            const pending = pendingPin?.instanceId === instance.id && pendingPin.pinId === pin.id;
            return (
              <button
                key={pin.id}
                className={`pin-row ${pending ? 'pending' : ''}`}
                onClick={() => onStartWire({ instanceId: instance.id, pinId: pin.id })}
                disabled={readOnly}
                title={pin.description ?? pin.functions?.join(' · ')}
              >
                <span className={`pin-role role-${pin.role}`} />
                <span className="pin-name mono">{isBoard ? pin.id : pin.label}</span>
                <span className="pin-net">{net?.name ?? 'sem conexão'}</span>
              </button>
            );
          })}
        </div>
        {pendingPin?.instanceId === instance.id ? <div className="field-hint">Selecione o pino de destino. Esc cancela o fio.</div> : null}
      </div>

      {part.engineeringNotes?.length ? (
        <div className="inspector-section">
          <div className="inspector-label">Notas de engenharia</div>
          <ul className="eng-notes">
            {part.engineeringNotes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {!isBoard ? (
        <div className="inspector-foot">
          <button className="btn btn-sm" onClick={onDuplicate} disabled={readOnly}>
            Duplicar
          </button>
          <button className="btn btn-danger btn-sm" onClick={onDelete} disabled={readOnly}>
            Excluir
          </button>
        </div>
      ) : null}
    </div>
  );
}

function PropertyField({
  property,
  value,
  disabled,
  onChange,
}: {
  property: ComponentDef['properties'][number];
  value: string | number | boolean;
  disabled: boolean;
  onChange: (value: string | number | boolean) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  if (property.type === 'select') {
    return (
      <label className="property">
        <span>{property.label}</span>
        <select className="select input-sm" value={String(value)} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
          {property.options?.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
    );
  }
  if (property.type === 'boolean') {
    return (
      <label className="property property-check">
        <span>{property.label}</span>
        <input type="checkbox" checked={Boolean(value)} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
      </label>
    );
  }
  if (property.type === 'number') {
    const commit = () => {
      if (draft === null) return;
      const parsed = Number(draft);
      if (Number.isFinite(parsed)) {
        onChange(property.min !== undefined ? Math.max(property.min, parsed) : parsed);
      }
      setDraft(null);
    };
    return (
      <label className="property">
        <span>
          {property.label} {property.unit ? <em>{property.unit}</em> : null}
        </span>
        <input
          className="input input-sm mono"
          type="number"
          min={property.min}
          max={property.max}
          step="any"
          value={draft ?? String(value)}
          disabled={disabled}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') commit();
          }}
        />
      </label>
    );
  }
  if (property.type === 'color') {
    return (
      <label className="property">
        <span>{property.label}</span>
        <span className="color-field">
          <input type="color" value={String(value)} disabled={disabled} onChange={(event) => onChange(event.target.value)} />
          <span className="mono small">{String(value)}</span>
        </span>
      </label>
    );
  }
  return (
    <label className="property">
      <span>{property.label}</span>
      <input className="input input-sm" value={String(value)} disabled={disabled} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

function InspectorEmpty() {
  return (
    <div className="inspector inspector-empty">
      <div className="empty-glyph">
        <Wrench size={20} />
      </div>
      <h3>Nada selecionado</h3>
      <p className="small muted">
        Clique em uma peça, fio ou pino na bancada. O inspetor mostra propriedades elétricas, posição e a rede calculada pela netlist.
      </p>
      <div className="inspector-tip">
        <Zap size={13} /> No modo fio, clique em um pino e depois no destino. Furos da protoboard também são pinos elétricos.
      </div>
    </div>
  );
}
