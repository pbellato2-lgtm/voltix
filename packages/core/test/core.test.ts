import { describe, expect, it } from 'vitest';
import {
  BREADBOARD_830,
  addInstance,
  addWire,
  computeNetlist,
  createCircuit,
  exportProjectFile,
  getBreadboardPinGroups,
  getPart,
  validateCircuit,
  validateImportedProject,
  createProject,
} from '../src/index.js';

function makeUnoCircuit() {
  const circuit = createCircuit('arduino-uno-r3');
  const board = circuit.instances[0]!;
  return { circuit, board };
}

describe('breadboard 830', () => {
  it('has 830 holes and the four 50-hole rails', () => {
    expect(BREADBOARD_830.pins.length).toBe(830);
    expect(BREADBOARD_830.pins.filter((p) => p.id.startsWith('TP')).length).toBe(50);
    expect(BREADBOARD_830.pins.filter((p) => p.id.startsWith('BN')).length).toBe(50);
  });

  it('connects five holes per column half and splits rails into 25', () => {
    const groups = getBreadboardPinGroups();
    expect(groups.get('bb:col-1-top')?.length).toBe(5);
    expect(groups.get('bb:col-63-bottom')?.length).toBe(5);
    expect(groups.get('bb:TP-1')?.length).toBe(25);
    expect(groups.get('bb:TP-2')?.length).toBe(25);
    expect(groups.get('bb:col-1-top')).toEqual(['a1', 'b1', 'c1', 'd1', 'e1']);
  });

  it('does not connect the center channel', () => {
    const a = BREADBOARD_830.pins.find((p) => p.id === 'e10')!;
    const f = BREADBOARD_830.pins.find((p) => p.id === 'f10')!;
    expect(a.netGroup).not.toBe(f.netGroup);
  });
});

describe('netlist', () => {
  it('joins two pins through a wire', () => {
    const { circuit, board } = makeUnoCircuit();
    const { instance } = addInstance(circuit, 'resistor');
    addWire(circuit, { instanceId: board.id, pinId: 'D9' }, { instanceId: instance.id, pinId: '1' });
    const net = computeNetlist(circuit);
    const netId = net.pinToNet.get(`${board.id}:D9`);
    expect(netId).toBeDefined();
    expect(net.pinToNet.get(`${instance.id}:1`)).toBe(netId);
  });

  it('unions breadboard column holes when wired', () => {
    const { circuit } = makeUnoCircuit();
    const { instance: bb } = addInstance(circuit, 'breadboard-830');
    addWire(circuit, { instanceId: bb.id, pinId: 'a10' }, { instanceId: bb.id, pinId: 'e10' });
    const net = computeNetlist(circuit);
    expect(net.pinToNet.get(`${bb.id}:a10`)).toBe(net.pinToNet.get(`${bb.id}:e10`));
    expect(net.pinToNet.get(`${bb.id}:e10`)).not.toBe(net.pinToNet.get(`${bb.id}:f10`));
  });

  it('keeps rail groups 1 and 2 electrically separate', () => {
    const { circuit } = makeUnoCircuit();
    const { instance: bb } = addInstance(circuit, 'breadboard-830');
    const net = computeNetlist(circuit);
    expect(net.pinToNet.get(`${bb.id}:TP1`)).not.toBe(net.pinToNet.get(`${bb.id}:TP26`));
    expect(net.pinToNet.get(`${bb.id}:TP1`)).toBe(net.pinToNet.get(`${bb.id}:TP25`));
  });

  it('respects tactile switch internal pairs', () => {
    const { circuit } = makeUnoCircuit();
    const { instance } = addInstance(circuit, 'pushbutton-6mm');
    const net = computeNetlist(circuit);
    expect(net.pinToNet.get(`${instance.id}:1`)).toBe(net.pinToNet.get(`${instance.id}:2`));
    expect(net.pinToNet.get(`${instance.id}:3`)).toBe(net.pinToNet.get(`${instance.id}:4`));
    expect(net.pinToNet.get(`${instance.id}:1`)).not.toBe(net.pinToNet.get(`${instance.id}:3`));
  });

  it('is deterministic across instance order', () => {
    const { circuit, board } = makeUnoCircuit();
    const a = addInstance(circuit, 'resistor', { position: { x: 0, y: 0, z: 0 } }).instance;
    const b = addInstance(circuit, 'led-5mm', { position: { x: 20, y: 0, z: 0 } }).instance;
    addWire(circuit, { instanceId: board.id, pinId: 'D13' }, { instanceId: a.id, pinId: '1' });
    addWire(circuit, { instanceId: a.id, pinId: '2' }, { instanceId: b.id, pinId: 'A' });
    addWire(circuit, { instanceId: b.id, pinId: 'K' }, { instanceId: board.id, pinId: 'GND_D' });
    const first = computeNetlist(circuit).nets.map((n) => n.pins.map((p) => `${p.reference}.${p.pinId}`));
    circuit.instances.reverse();
    circuit.wires.reverse();
    const second = computeNetlist(circuit).nets.map((n) => n.pins.map((p) => `${p.reference}.${p.pinId}`));
    expect(second).toEqual(first);
  });

  it('puts all Uno ground pins in one net', () => {
    const { circuit, board } = makeUnoCircuit();
    const net = computeNetlist(circuit);
    expect(net.pinToNet.get(`${board.id}:GND_D`)).toBe(net.pinToNet.get(`${board.id}:GND_P1`));
    expect(net.pinToNet.get(`${board.id}:GND_P2`)).toBe(net.pinToNet.get(`${board.id}:ICSP_D_GND`));
  });
});

describe('electrical rules', () => {
  it('flags an LED connected directly between D9 and GND', () => {
    const { circuit, board } = makeUnoCircuit();
    const { instance } = addInstance(circuit, 'led-5mm');
    addWire(circuit, { instanceId: board.id, pinId: 'D9' }, { instanceId: instance.id, pinId: 'A' });
    addWire(circuit, { instanceId: board.id, pinId: 'GND_D' }, { instanceId: instance.id, pinId: 'K' });
    const result = validateCircuit(circuit);
    expect(result.issues.some((i) => i.code === 'LED_NO_RESISTOR' && i.severity === 'error')).toBe(true);
  });

  it('does not flag an LED when the current path crosses a resistor', () => {
    const { circuit, board } = makeUnoCircuit();
    const r = addInstance(circuit, 'resistor', { properties: { resistance: 220 } }).instance;
    const led = addInstance(circuit, 'led-5mm').instance;
    addWire(circuit, { instanceId: board.id, pinId: 'D9' }, { instanceId: r.id, pinId: '1' });
    addWire(circuit, { instanceId: r.id, pinId: '2' }, { instanceId: led.id, pinId: 'A' });
    addWire(circuit, { instanceId: led.id, pinId: 'K' }, { instanceId: board.id, pinId: 'GND_D' });
    const result = validateCircuit(circuit);
    expect(result.issues.some((i) => i.code === 'LED_NO_RESISTOR')).toBe(false);
    expect(result.issues.some((i) => i.code === 'LED_REVERSED')).toBe(false);
  });

  it('flags reversed LED polarity', () => {
    const { circuit, board } = makeUnoCircuit();
    const led = addInstance(circuit, 'led-5mm').instance;
    addWire(circuit, { instanceId: board.id, pinId: 'GND_D' }, { instanceId: led.id, pinId: 'A' });
    addWire(circuit, { instanceId: board.id, pinId: '5V' }, { instanceId: led.id, pinId: 'K' });
    const result = validateCircuit(circuit);
    expect(result.issues.some((i) => i.code === 'LED_REVERSED')).toBe(true);
  });

  it('detects a power-to-ground short', () => {
    const { circuit, board } = makeUnoCircuit();
    addWire(circuit, { instanceId: board.id, pinId: '5V' }, { instanceId: board.id, pinId: 'GND_D' });
    const result = validateCircuit(circuit);
    expect(result.issues.some((i) => i.code === 'POWER_SHORT' && i.severity === 'error')).toBe(true);
  });

  it('detects a button across 5V and GND', () => {
    const { circuit, board } = makeUnoCircuit();
    const sw = addInstance(circuit, 'pushbutton-6mm').instance;
    addWire(circuit, { instanceId: board.id, pinId: '5V' }, { instanceId: sw.id, pinId: '1' });
    addWire(circuit, { instanceId: board.id, pinId: 'GND_D' }, { instanceId: sw.id, pinId: '3' });
    const result = validateCircuit(circuit);
    expect(result.issues.some((i) => i.code === 'BUTTON_SHORT')).toBe(true);
  });

  it('warns when two digital pins are tied', () => {
    const { circuit, board } = makeUnoCircuit();
    addWire(circuit, { instanceId: board.id, pinId: 'D2' }, { instanceId: board.id, pinId: 'D3' });
    const result = validateCircuit(circuit);
    expect(result.issues.some((i) => i.code === 'BOARD_IO_TIED')).toBe(true);
  });
});

describe('project serialization', () => {
  it('round-trips an exported project', () => {
    const project = createProject('user-1', 'Teste', 'arduino-uno-r3');
    const file = exportProjectFile(project);
    const result = validateImportedProject(JSON.parse(JSON.stringify(file)));
    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it('rejects firmware paths with traversal', () => {
    const project = createProject('user-1', 'Teste', 'arduino-uno-r3');
    const file = exportProjectFile(project);
    file.project.firmware.files[0]!.path = '../evil.ino';
    file.project.firmware.entryFile = '../evil.ino';
    const result = validateImportedProject(file);
    expect(result.ok).toBe(false);
  });

  it('rejects wires to unknown pins', () => {
    const project = createProject('user-1', 'Teste', 'arduino-uno-r3');
    const file = exportProjectFile(project);
    const board = project.circuit.instances[0]!;
    file.project.circuit.wires.push({
      id: 'wire-x',
      from: { instanceId: board.id, pinId: 'D9' },
      to: { instanceId: board.id, pinId: 'NAO_EXISTE' },
      color: '#000000',
    });
    const result = validateImportedProject(file);
    expect(result.ok).toBe(false);
  });

  it('has component definitions for every catalog entry pin', () => {
    for (const id of ['led-5mm', 'resistor', 'hc-sr04', 'servo-sg90', 'lcd-1602', 'pushbutton-6mm']) {
      const part = getPart(id)!;
      expect(part.pins.length).toBeGreaterThan(0);
      const ids = new Set(part.pins.map((p) => p.id));
      expect(ids.size).toBe(part.pins.length);
    }
  });
});
