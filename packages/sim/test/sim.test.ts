import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  addInstance,
  addWire,
  computeNetlist,
  createCircuit,
  PROJECT_TEMPLATES,
  type BoardDef,
  type Circuit,
} from '@voltix/core';
import { AvrSimulation, parseIntelHex, solveDc, type SimulationEvent } from '../src/index.js';

const fixture = (name: string) => readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)), 'utf8');

function boardPinNet(circuit: Circuit, pin: string): string {
  const board = circuit.instances.find((i) => i.id === circuit.boardInstanceId)!;
  const net = computeNetlist(circuit).pinToNet.get(`${board.id}:${pin}`);
  if (!net) throw new Error(`Pino ${pin} sem net`);
  return net;
}

describe('Intel HEX', () => {
  it('loads the real blink firmware', () => {
    const parsed = parseIntelHex(fixture('blink.hex'));
    expect(parsed.bytes).toBeGreaterThan(1000);
    expect(parsed.maxAddress).toBeLessThan(32 * 1024);
  });

  it('rejects a corrupted checksum', () => {
    const text = fixture('blink.hex');
    const lines = text.split('\n');
    const first = lines[0]!.trim();
    lines[0] = first.slice(0, -1) + (first.endsWith('0') ? '1' : '0');
    expect(() => parseIntelHex(lines.join('\n'))).toThrow(/checksum/i);
  });
});

describe('solver DC', () => {
  it('calculates current through a 220 Ω resistor and a red LED', () => {
    const circuit = createCircuit('arduino-uno-r3');
    const board = circuit.instances[0]!;
    const r = addInstance(circuit, 'resistor', { properties: { resistance: 220 } }).instance;
    const led = addInstance(circuit, 'led-5mm', { properties: { forwardVoltage: 2.0, nominalCurrent: 20 } }).instance;
    addWire(circuit, { instanceId: board.id, pinId: 'D9' }, { instanceId: r.id, pinId: '1' });
    addWire(circuit, { instanceId: r.id, pinId: '2' }, { instanceId: led.id, pinId: 'A' });
    addWire(circuit, { instanceId: led.id, pinId: 'K' }, { instanceId: board.id, pinId: 'GND_D' });

    const netlist = computeNetlist(circuit);
    const groundNet = netlist.pinToNet.get(`${board.id}:GND_D`)!;
    const drives = new Map<string, number>();
    drives.set(boardPinNet(circuit, 'D9'), 5);
    const result = solveDc({
      circuit,
      netlist,
      groundNetId: groundNet,
      drives,
      pullupNets: new Set(),
      vccVoltage: 5,
      buttonStates: new Map(),
    });
    expect(result.ok).toBe(true);
    const state = result.leds.get(led.id)!;
    expect(state.on).toBe(true);
    expect(state.currentA).toBeGreaterThan(0.005);
    expect(state.currentA).toBeLessThan(0.02);
    expect(state.overcurrent).toBe(false);
  });

  it('flags an LED connected directly to 5 V', () => {
    const circuit = createCircuit('arduino-uno-r3');
    const board = circuit.instances[0]!;
    const led = addInstance(circuit, 'led-5mm').instance;
    addWire(circuit, { instanceId: board.id, pinId: '5V' }, { instanceId: led.id, pinId: 'A' });
    addWire(circuit, { instanceId: led.id, pinId: 'K' }, { instanceId: board.id, pinId: 'GND_D' });
    const netlist = computeNetlist(circuit);
    const result = solveDc({
      circuit,
      netlist,
      groundNetId: netlist.pinToNet.get(`${board.id}:GND_D`)!,
      drives: new Map([[boardPinNet(circuit, '5V'), 5]]),
      pullupNets: new Set(),
      vccVoltage: 5,
      buttonStates: new Map(),
    });
    const state = result.leds.get(led.id)!;
    expect(state.currentA).toBeGreaterThan(0.03);
    expect(state.overcurrent).toBe(true);
  });
});

describe('solver DC — novos modelos', () => {
  const solve = (circuit: Circuit, drives: Map<string, number>, pullups = new Set<string>(), overrides?: Map<string, Record<string, unknown>>) => {
    const board = circuit.instances.find((i) => i.id === circuit.boardInstanceId)!;
    const netlist = computeNetlist(circuit);
    return solveDc({
      circuit,
      netlist,
      groundNetId: netlist.pinToNet.get(`${board.id}:GND_D`)!,
      drives,
      pullupNets: pullups,
      vccVoltage: 5,
      buttonStates: new Map(),
      propertyOverrides: overrides,
    });
  };

  it('acende canais independentes do LED RGB', () => {
    const circuit = createCircuit('arduino-uno-r3');
    const board = circuit.instances[0]!;
    const rgb = addInstance(circuit, 'led-rgb').instance;
    const rr = addInstance(circuit, 'resistor', { properties: { resistance: 220 } }).instance;
    const rg = addInstance(circuit, 'resistor', { properties: { resistance: 220 } }).instance;
    const rb = addInstance(circuit, 'resistor', { properties: { resistance: 220 } }).instance;
    addWire(circuit, { instanceId: board.id, pinId: 'D9' }, { instanceId: rr.id, pinId: '1' });
    addWire(circuit, { instanceId: rr.id, pinId: '2' }, { instanceId: rgb.id, pinId: 'R' });
    addWire(circuit, { instanceId: board.id, pinId: 'D10' }, { instanceId: rg.id, pinId: '1' });
    addWire(circuit, { instanceId: rg.id, pinId: '2' }, { instanceId: rgb.id, pinId: 'G' });
    addWire(circuit, { instanceId: board.id, pinId: 'D11' }, { instanceId: rb.id, pinId: '1' });
    addWire(circuit, { instanceId: rb.id, pinId: '2' }, { instanceId: rgb.id, pinId: 'B' });
    addWire(circuit, { instanceId: rgb.id, pinId: 'K' }, { instanceId: board.id, pinId: 'GND_D' });
    const drives = new Map<string, number>([
      [boardPinNet(circuit, 'D9'), 5],
      [boardPinNet(circuit, 'D10'), 0],
      [boardPinNet(circuit, 'D11'), 5],
    ]);
    const result = solve(circuit, drives);
    expect(result.ok).toBe(true);
    expect(result.ledChannels.get(`${rgb.id}:r`)?.on).toBe(true);
    expect(result.ledChannels.get(`${rgb.id}:g`)?.on).toBe(false);
    expect(result.ledChannels.get(`${rgb.id}:b`)?.on).toBe(true);
  });

  it('decodifica segmentos individuais do display de 7 segmentos', () => {
    const circuit = createCircuit('arduino-uno-r3');
    const board = circuit.instances[0]!;
    const seg = addInstance(circuit, 'seven-segment').instance;
    const r = addInstance(circuit, 'resistor', { properties: { resistance: 330 } }).instance;
    addWire(circuit, { instanceId: board.id, pinId: 'D9' }, { instanceId: r.id, pinId: '1' });
    addWire(circuit, { instanceId: r.id, pinId: '2' }, { instanceId: seg.id, pinId: 'A' });
    addWire(circuit, { instanceId: seg.id, pinId: 'COM1' }, { instanceId: board.id, pinId: 'GND_D' });
    const result = solve(circuit, new Map([[boardPinNet(circuit, 'D9'), 5]]));
    expect(result.ledChannels.get(`${seg.id}:a`)?.on).toBe(true);
    expect(result.ledChannels.get(`${seg.id}:b`)?.on).toBe(false);
  });

  it('fecha o contato NO do relé quando IN está alto', () => {
    const circuit = createCircuit('arduino-uno-r3');
    const board = circuit.instances[0]!;
    const relay = addInstance(circuit, 'relay-module-5v').instance;
    const r = addInstance(circuit, 'resistor', { properties: { resistance: 220 } }).instance;
    const led = addInstance(circuit, 'led-5mm').instance;
    addWire(circuit, { instanceId: board.id, pinId: 'D9' }, { instanceId: relay.id, pinId: 'IN' });
    addWire(circuit, { instanceId: board.id, pinId: '5V' }, { instanceId: relay.id, pinId: 'VCC' });
    addWire(circuit, { instanceId: board.id, pinId: 'GND_D' }, { instanceId: relay.id, pinId: 'GND' });
    addWire(circuit, { instanceId: board.id, pinId: '5V' }, { instanceId: relay.id, pinId: 'COM' });
    addWire(circuit, { instanceId: relay.id, pinId: 'NO' }, { instanceId: r.id, pinId: '1' });
    addWire(circuit, { instanceId: r.id, pinId: '2' }, { instanceId: led.id, pinId: 'A' });
    addWire(circuit, { instanceId: led.id, pinId: 'K' }, { instanceId: board.id, pinId: 'GND_D' });

    const on = solve(circuit, new Map([[boardPinNet(circuit, 'D9'), 5], [boardPinNet(circuit, '5V'), 5]]));
    expect(on.relays.get(relay.id)).toBe(true);
    expect(on.leds.get(led.id)?.on).toBe(true);

    const off = solve(circuit, new Map([[boardPinNet(circuit, 'D9'), 0], [boardPinNet(circuit, '5V'), 5]]));
    expect(off.relays.get(relay.id)).toBe(false);
    expect(off.leds.get(led.id)?.on).toBe(false);
  });

  it('dirige a saída do PIR só quando alimentado e com movimento ativo', () => {
    const circuit = createCircuit('arduino-uno-r3');
    const board = circuit.instances[0]!;
    const pir = addInstance(circuit, 'pir-hc-sr501').instance;
    addWire(circuit, { instanceId: board.id, pinId: '5V' }, { instanceId: pir.id, pinId: 'VCC' });
    addWire(circuit, { instanceId: board.id, pinId: 'GND_D' }, { instanceId: pir.id, pinId: 'GND' });
    addWire(circuit, { instanceId: board.id, pinId: 'D2' }, { instanceId: pir.id, pinId: 'OUT' });

    const idle = solve(circuit, new Map([[boardPinNet(circuit, '5V'), 5]]));
    expect(idle.voltages.get(boardPinNet(circuit, 'D2'))).toBe(0);

    const motion = solve(
      circuit,
      new Map([[boardPinNet(circuit, '5V'), 5]]),
      new Set(),
      new Map([[pir.id, { motionActive: true }]]),
    );
    expect(motion.voltages.get(boardPinNet(circuit, 'D2'))).toBeCloseTo(3.3, 1);
  });

  it('converte intensidade de chama em AO e comuta DO no limiar', () => {
    const circuit = createCircuit('arduino-uno-r3');
    const board = circuit.instances[0]!;
    const flame = addInstance(circuit, 'flame-sensor', { properties: { flameLevel: 30, threshold: 40 } }).instance;
    addWire(circuit, { instanceId: board.id, pinId: '5V' }, { instanceId: flame.id, pinId: 'VCC' });
    addWire(circuit, { instanceId: board.id, pinId: 'GND_D' }, { instanceId: flame.id, pinId: 'GND' });
    addWire(circuit, { instanceId: board.id, pinId: 'A1' }, { instanceId: flame.id, pinId: 'AO' });
    addWire(circuit, { instanceId: board.id, pinId: 'D3' }, { instanceId: flame.id, pinId: 'DO' });

    const calm = solve(circuit, new Map([[boardPinNet(circuit, '5V'), 5]]));
    expect(calm.voltages.get(boardPinNet(circuit, 'A1'))).toBeCloseTo(3.5, 1);
    expect(calm.voltages.get(boardPinNet(circuit, 'D3'))).toBe(0);

    const fire = solve(
      circuit,
      new Map([[boardPinNet(circuit, '5V'), 5]]),
      new Set(),
      new Map([[flame.id, { flameLevel: 80 }]]),
    );
    expect(fire.voltages.get(boardPinNet(circuit, 'A1'))).toBeCloseTo(1, 1);
    expect(fire.voltages.get(boardPinNet(circuit, 'D3'))).toBeCloseTo(5, 1);
  });

  it('converte umidade do solo em AO e sinaliza solo seco em DO', () => {
    const circuit = createCircuit('arduino-uno-r3');
    const board = circuit.instances[0]!;
    const soil = addInstance(circuit, 'soil-moisture', { properties: { moisture: 40, dryThreshold: 35 } }).instance;
    addWire(circuit, { instanceId: board.id, pinId: '5V' }, { instanceId: soil.id, pinId: 'VCC' });
    addWire(circuit, { instanceId: board.id, pinId: 'GND_D' }, { instanceId: soil.id, pinId: 'GND' });
    addWire(circuit, { instanceId: board.id, pinId: 'A2' }, { instanceId: soil.id, pinId: 'AO' });
    addWire(circuit, { instanceId: board.id, pinId: 'D4' }, { instanceId: soil.id, pinId: 'DO' });

    const wet = solve(circuit, new Map([[boardPinNet(circuit, '5V'), 5]]));
    expect(wet.voltages.get(boardPinNet(circuit, 'A2'))).toBeCloseTo(3, 1);
    expect(wet.voltages.get(boardPinNet(circuit, 'D4'))).toBe(0);

    const dry = solve(
      circuit,
      new Map([[boardPinNet(circuit, '5V'), 5]]),
      new Set(),
      new Map([[soil.id, { moisture: 20 }]]),
    );
    expect(dry.voltages.get(boardPinNet(circuit, 'A2'))).toBeCloseTo(4, 1);
    expect(dry.voltages.get(boardPinNet(circuit, 'D4'))).toBeCloseTo(5, 1);
  });

  it('fecha a tecla correta da matriz 4×4', () => {
    const circuit = createCircuit('arduino-uno-r3');
    const board = circuit.instances[0]!;
    const keypad = addInstance(circuit, 'keypad-4x4').instance;
    addWire(circuit, { instanceId: board.id, pinId: 'D9' }, { instanceId: keypad.id, pinId: 'R1' });
    addWire(circuit, { instanceId: board.id, pinId: 'D8' }, { instanceId: keypad.id, pinId: 'C1' });
    const drives = new Map([[boardPinNet(circuit, 'D8'), 0]]);
    const pullups = new Set([boardPinNet(circuit, 'D9')]);

    const idle = solve(circuit, drives, pullups);
    expect(idle.voltages.get(boardPinNet(circuit, 'D9'))).toBeCloseTo(5, 0);

    const pressed = solve(circuit, drives, pullups, new Map([[keypad.id, { key: '1' }]]));
    expect(pressed.voltages.get(boardPinNet(circuit, 'D9'))).toBeLessThan(0.5);

    const other = solve(circuit, drives, pullups, new Map([[keypad.id, { key: '2' }]]));
    expect(other.voltages.get(boardPinNet(circuit, 'D9'))).toBeCloseTo(5, 0);
  });

  it('entrega tensão proporcional do joystick', () => {
    const circuit = createCircuit('arduino-uno-r3');
    const board = circuit.instances[0]!;
    const joy = addInstance(circuit, 'joystick-ky023', { properties: { x: 25, y: 75 } }).instance;
    addWire(circuit, { instanceId: board.id, pinId: '5V' }, { instanceId: joy.id, pinId: 'VCC' });
    addWire(circuit, { instanceId: board.id, pinId: 'GND_D' }, { instanceId: joy.id, pinId: 'GND' });
    addWire(circuit, { instanceId: board.id, pinId: 'A0' }, { instanceId: joy.id, pinId: 'VRX' });
    addWire(circuit, { instanceId: board.id, pinId: 'A1' }, { instanceId: joy.id, pinId: 'VRY' });
    const result = solve(circuit, new Map([[boardPinNet(circuit, '5V'), 5]]));
    expect(result.voltages.get(boardPinNet(circuit, 'A0'))).toBeCloseTo(1.25, 1);
    expect(result.voltages.get(boardPinNet(circuit, 'A1'))).toBeCloseTo(3.75, 1);
  });

  it('gera quadratura no encoder com pull-ups internos', () => {
    const circuit = createCircuit('arduino-uno-r3');
    const board = circuit.instances[0]!;
    const enc = addInstance(circuit, 'rotary-encoder').instance;
    addWire(circuit, { instanceId: board.id, pinId: '5V' }, { instanceId: enc.id, pinId: 'VCC' });
    addWire(circuit, { instanceId: board.id, pinId: 'GND_D' }, { instanceId: enc.id, pinId: 'GND' });
    addWire(circuit, { instanceId: board.id, pinId: 'D2' }, { instanceId: enc.id, pinId: 'CLK' });
    addWire(circuit, { instanceId: board.id, pinId: 'D3' }, { instanceId: enc.id, pinId: 'DT' });

    const rest = solve(circuit, new Map([[boardPinNet(circuit, '5V'), 5]]));
    expect(rest.voltages.get(boardPinNet(circuit, 'D2'))).toBeCloseTo(5, 0);
    expect(rest.voltages.get(boardPinNet(circuit, 'D3'))).toBeCloseTo(5, 0);

    const phase1 = solve(circuit, new Map([[boardPinNet(circuit, '5V'), 5]]), new Set(), new Map([[enc.id, { phase: 1 }]]));
    expect(phase1.voltages.get(boardPinNet(circuit, 'D2'))).toBeLessThan(0.5);
    expect(phase1.voltages.get(boardPinNet(circuit, 'D3'))).toBeCloseTo(5, 0);
  });
});

async function runSim(circuit: Circuit, hex: string, totalMs: number, onStep?: (sim: AvrSimulation, elapsed: number) => void) {
  const events: SimulationEvent[] = [];
  const sim = new AvrSimulation({ hex, circuit, speed: 1, onEvent: (e) => events.push(e) });
  sim.start();
  let elapsed = 0;
  while (elapsed < totalMs) {
    sim.tick(20);
    elapsed += 20;
    onStep?.(sim, elapsed);
  }
  sim.stop();
  return { sim, events };
}

describe('AVR runtime', () => {
  it('executes real blink firmware and emits serial + changing pins', async () => {
    const circuit = createCircuit('arduino-uno-r3');
    const { events, sim } = await runSim(circuit, fixture('blink.hex'), 1400);
    expect(sim.state).toBe('stopped');
    const serial = events.filter((e) => e.type === 'serial').map((e) => (e as { text: string }).text).join('');
    expect(serial).toContain('ON');
    expect(serial).toContain('OFF');
    const digital = events.filter((e) => e.type === 'digital').flatMap((e) => (e as { samples: Array<{ pin: string; value: boolean }> }).samples);
    expect(digital.some((s) => s.pin === 'D13' && s.value === true)).toBe(true);
    expect(digital.some((s) => s.pin === 'D13' && s.value === false)).toBe(true);
  }, 30_000);

  it('reads a simulated button press and drives the external LED', async () => {
    const template = PROJECT_TEMPLATES.find((t) => t.id === 'botao-led')!;
    const { circuit } = template.build();
    const events: SimulationEvent[] = [];
    const sim = new AvrSimulation({ hex: fixture('button.hex'), circuit, speed: 1, onEvent: (e) => events.push(e) });
    sim.start();
    for (let i = 0; i < 20; i++) sim.tick(20);
    const button = circuit.instances.find((i) => i.componentId === 'pushbutton-6mm')!;
    sim.pressButton(button.id, true);
    for (let i = 0; i < 30; i++) sim.tick(20);
    sim.stop();

    const serial = events.filter((e) => e.type === 'serial').map((e) => (e as { text: string }).text).join('');
    expect(serial).toContain('pressed');
    const componentEvents = events.filter((e) => e.type === 'components');
    const last = componentEvents.at(-1) as { states: Array<{ type: string; on?: boolean; brightness?: number }> } | undefined;
    const led = last?.states.find((s) => s.type === 'led');
    expect(led?.on).toBe(true);
    expect(led?.brightness).toBeGreaterThan(0.2);
  }, 30_000);
});

/** Placa + módulo Bluetooth ligado no UART de hardware (TXD→D0, RXD→D1). */
function bluetoothCircuit(componentId: string) {
  const circuit = createCircuit('arduino-uno-r3');
  const board = circuit.instances[0]!;
  const bt = addInstance(circuit, componentId).instance;
  addWire(circuit, { instanceId: board.id, pinId: '5V' }, { instanceId: bt.id, pinId: 'VCC' });
  addWire(circuit, { instanceId: board.id, pinId: 'GND_D' }, { instanceId: bt.id, pinId: 'GND' });
  addWire(circuit, { instanceId: board.id, pinId: 'D0' }, { instanceId: bt.id, pinId: 'TXD' });
  addWire(circuit, { instanceId: board.id, pinId: 'D1' }, { instanceId: bt.id, pinId: 'RXD' });
  return { circuit, board, bt };
}

function bluetoothEvents(events: SimulationEvent[]) {
  return events.filter((event): event is Extract<SimulationEvent, { type: 'bluetooth' }> => event.type === 'bluetooth');
}

function bluetoothState(events: SimulationEvent[], instanceId: string) {
  const snapshots = events.filter((event) => event.type === 'components');
  const latest = snapshots.at(-1) as { states: Array<{ type: string; instanceId: string }> } | undefined;
  const state = latest?.states.find((item) => item.type === 'bluetooth' && item.instanceId === instanceId);
  return state as
    | {
        connected: boolean;
        rxBytes: number;
        txBytes: number;
        droppedBytes: number;
        lastError: string | null;
      }
    | undefined;
}

describe('Ponte Bluetooth', () => {
  it('leva ao host os bytes reais que o firmware escreveu na UART', async () => {
    const { circuit, bt } = bluetoothCircuit('hc-05');
    let sent = false;
    const { events, sim } = await runSim(circuit, fixture('bt-echo.hex'), 1400, (running, elapsed) => {
      if (sent || elapsed < 300) return;
      sent = true;
      running.bluetoothCommand(bt.id, 'connect', '1234');
      running.bluetoothCommand(bt.id, 'send', 'ping\n');
    });

    const log = bluetoothEvents(events);
    const fromHost = log.filter((event) => event.direction === 'from-host').map((event) => event.text).join('');
    const toHost = log.filter((event) => event.direction === 'host').map((event) => event.text).join('');
    expect(fromHost).toContain('ping');
    // O eco só existe porque o firmware leu os bytes e respondeu na mesma UART.
    expect(toHost).toContain('ECHO:ping');

    const state = bluetoothState(events, bt.id)!;
    expect(state.connected).toBe(false); // stop() derruba o host e devolve o módulo ao anúncio
    expect(state.rxBytes).toBeGreaterThanOrEqual(5);
    expect(state.txBytes).toBeGreaterThan(state.rxBytes);
    expect(state.lastError).toBeNull();
  }, 30_000);

  it('não deixa bytes antigos vazarem para o host recém-conectado', async () => {
    const { circuit, bt } = bluetoothCircuit('hc-05');
    let linked = false;
    const { events } = await runSim(circuit, fixture('bt-echo.hex'), 700, (running, elapsed) => {
      if (linked || elapsed < 400) return;
      linked = true;
      running.bluetoothCommand(bt.id, 'connect', '1234');
    });
    const toHost = bluetoothEvents(events).filter((event) => event.direction === 'host').map((event) => event.text).join('');
    // BT-READY foi escrito antes de qualquer host existir; fica registrado como descarte.
    expect(toHost).not.toContain('BT-READY');
    expect(bluetoothState(events, bt.id)?.droppedBytes).toBeGreaterThan(0);
  }, 30_000);

  it('recusa PIN errado e baud incompatível sem parar a simulação', async () => {
    const { circuit, bt } = bluetoothCircuit('hc-05');
    let tried = false;
    const { sim, events } = await runSim(circuit, fixture('bt-echo.hex'), 500, (running, elapsed) => {
      if (tried || elapsed < 300) return;
      tried = true;
      running.bluetoothCommand(bt.id, 'connect', '0000');
    });
    expect(sim.state).toBe('stopped');
    const fault = bluetoothEvents(events)
      .filter((event) => event.direction === 'system')
      .map((event) => event.text)
      .join('\n');
    expect(fault).toContain('PIN incorreto');
    expect(bluetoothEvents(events).some((event) => event.direction === 'host')).toBe(false);

    const mismatch = bluetoothCircuit('hc-05');
    mismatch.bt.properties.baud = 115200;
    let triedMismatch = false;
    const other = await runSim(mismatch.circuit, fixture('bt-echo.hex'), 500, (running, elapsed) => {
      if (triedMismatch || elapsed < 300) return;
      triedMismatch = true;
      running.bluetoothCommand(mismatch.bt.id, 'connect', '1234');
    });
    expect(bluetoothState(other.events, mismatch.bt.id)?.lastError).toMatch(/Baud incompatível/);
  }, 30_000);

  it('responde comandos AT escritos pelo firmware em modo AT', async () => {
    const { circuit, bt } = bluetoothCircuit('hc-05');
    const { events } = await runSim(circuit, fixture('bt-at.hex'), 900, (running, elapsed) => {
      if (elapsed < 40) running.bluetoothCommand(bt.id, 'at-on');
    });
    const log = bluetoothEvents(events);
    const commands = log.filter((event) => event.direction === 'at').map((event) => event.text);
    const replies = log.filter((event) => event.direction === 'board').map((event) => event.text).join('');
    expect(commands).toContain('AT');
    expect(commands).toContain('AT+NAME?');
    expect(replies).toContain('OK');
    expect(replies).toContain('HC-05');
  }, 30_000);

  it('fatia notificações do HM-10 em blocos de 20 bytes', async () => {
    const { circuit, bt } = bluetoothCircuit('hm-10');
    const payload = 'A'.repeat(45);
    let sent = false;
    const { events } = await runSim(circuit, fixture('bt-echo.hex'), 500, (running, elapsed) => {
      if (sent || elapsed < 300) return;
      sent = true;
      running.bluetoothCommand(bt.id, 'connect');
      running.bluetoothCommand(bt.id, 'send', payload);
    });
    const chunks = bluetoothEvents(events).filter((event) => event.direction === 'from-host');
    expect(chunks.map((chunk) => chunk.text.length)).toEqual([20, 20, 5]);
    expect(chunks.map((chunk) => chunk.text).join('')).toBe(payload);
    expect(bluetoothState(events, bt.id)?.rxBytes).toBe(45);
  }, 30_000);
});
