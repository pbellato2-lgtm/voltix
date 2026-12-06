import type { Circuit, ComponentInstance } from '@voltix/core';
import { getPart, type Netlist } from '@voltix/core';

/**
 * Solver DC para a camada elétrica do VOLTIX.
 *
 * Modelos:
 * - resistores: condutância linear;
 * - LEDs (simples, RGB, 7 segmentos e semáforo): diodo com tensão de joelho
 *   Vf + resistência série interna (Rint), um canal por diodo;
 * - botões, teclado matricial, encoder, relé e joystick: chaves ideais;
 * - potenciômetro/LDR/joystick: resistores variáveis;
 * - PIR, chama e umidade do solo: fontes de tensão de saída do módulo,
 *   válidas apenas quando o módulo tem VCC e GND no circuito;
 * - fontes de placa/PSU: nós de tensão fixa referenciados ao GND da placa.
 *
 * Limitações explícitas: capacitores, indutores, transistores e semicondutores
 * além do LED não são modelados. Nós flutuantes retornam tensão nula.
 */

export interface DcSolveInput {
  circuit: Circuit;
  netlist: Netlist;
  groundNetId: string | null;
  /** Tensão fixa, em volts, para nós dirigidos pela placa ou por fontes externas. */
  drives: Map<string, number>;
  /** Nós com pull-up interno ativo (ligados à tensão VCC por ~35 kΩ). */
  pullupNets: Set<string>;
  vccVoltage: number;
  buttonStates: Map<string, boolean>;
  /** Sobrescritas de propriedades feitas durante a execução (sem salvar). */
  propertyOverrides?: Map<string, Record<string, unknown>>;
}

export interface LedResult {
  on: boolean;
  currentA: number | null;
  voltage: number | null;
  overcurrent: boolean;
}

export interface ResistorResult {
  currentA: number | null;
  powerW: number | null;
  overpower: boolean;
}

export interface DcResult {
  ok: boolean;
  errors: string[];
  unsupported: string[];
  voltages: Map<string, number | null>;
  leds: Map<string, LedResult>;
  /** Resultado por canal: chave `${instanceId}:${canal}`. */
  ledChannels: Map<string, LedResult>;
  resistors: Map<string, ResistorResult>;
  relays: Map<string, boolean>;
  solvedNodes: number;
}

type Branch = { a: string; b: string; g: number; vf?: number };

type Diode = {
  instanceId: string;
  channel: string;
  a: string;
  b: string;
  vf: number;
  rint: number;
  nominalA: number;
};

class UnionFind {
  parent = new Map<string, string>();
  add(n: string) {
    if (!this.parent.has(n)) this.parent.set(n, n);
  }
  find(n: string): string {
    this.add(n);
    let r = n;
    while (this.parent.get(r) !== r) r = this.parent.get(r)!;
    while (this.parent.get(n) !== r) {
      const next = this.parent.get(n)!;
      this.parent.set(n, r);
      n = next;
    }
    return r;
  }
  union(a: string, b: string) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }
}

function pinNet(netlist: Netlist, instanceId: string, pinId: string): string | undefined {
  return netlist.pinToNet.get(`${instanceId}:${pinId}`);
}

function readOverride(
  overrides: Map<string, Record<string, unknown>> | undefined,
  instanceId: string,
  key: string,
): unknown {
  return overrides?.get(instanceId)?.[key];
}

function numProp(
  instance: ComponentInstance,
  overrides: Map<string, Record<string, unknown>> | undefined,
  key: string,
  fallback: number,
): number {
  const override = readOverride(overrides, instance.id, key);
  if (typeof override === 'number' && Number.isFinite(override)) return override;
  const raw = instance.properties[key];
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function boolProp(
  instance: ComponentInstance,
  overrides: Map<string, Record<string, unknown>> | undefined,
  key: string,
  fallback: boolean,
): boolean {
  const override = readOverride(overrides, instance.id, key);
  if (typeof override === 'boolean') return override;
  const raw = instance.properties[key];
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'string') return raw === 'true';
  return fallback;
}

function strProp(
  instance: ComponentInstance,
  overrides: Map<string, Record<string, unknown>> | undefined,
  key: string,
  fallback: string,
): string {
  const override = readOverride(overrides, instance.id, key);
  if (typeof override === 'string') return override;
  const raw = instance.properties[key];
  return typeof raw === 'string' ? raw : fallback;
}

const clampPct = (value: number) => Math.max(0, Math.min(100, value));
const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

/** Matriz 4×4 do teclado de membrana. */
const KEYPAD_MAP: Record<string, [string, string]> = {
  '1': ['R1', 'C1'],
  '2': ['R1', 'C2'],
  '3': ['R1', 'C3'],
  A: ['R1', 'C4'],
  '4': ['R2', 'C1'],
  '5': ['R2', 'C2'],
  '6': ['R2', 'C3'],
  B: ['R2', 'C4'],
  '7': ['R3', 'C1'],
  '8': ['R3', 'C2'],
  '9': ['R3', 'C3'],
  C: ['R3', 'C4'],
  '*': ['R4', 'C1'],
  '0': ['R4', 'C2'],
  '#': ['R4', 'C3'],
  D: ['R4', 'C4'],
};

export function solveDc(input: DcSolveInput): DcResult {
  const { circuit, netlist, groundNetId } = input;
  const errors: string[] = [];
  const unsupported = new Set<string>();
  const ground = groundNetId;
  const vccNode = '__VOLTIX_VCC__';

  const empty = (): DcResult => ({
    ok: false,
    errors,
    unsupported: [...unsupported],
    voltages: new Map(),
    leds: new Map(),
    ledChannels: new Map(),
    resistors: new Map(),
    relays: new Map(),
    solvedNodes: 0,
  });

  if (!ground) {
    errors.push('Nenhum pino de GND da placa encontrado. Sem referência de terra, o solver DC não pode operar.');
    return empty();
  }

  const fixed = new Map<string, number>();
  fixed.set(ground, 0);
  for (const [net, v] of input.drives) {
    if (net === ground) {
      if (Math.abs(v) > 0.25) errors.push(`O nó de GND está sendo dirigido a ${v.toFixed(2)} V. Curto entre alimentação e terra.`);
      continue;
    }
    const existing = fixed.get(net);
    if (existing !== undefined && Math.abs(existing - v) > 0.5) {
      errors.push(`Conflito de fontes no nó ${net}: ${existing.toFixed(2)} V e ${v.toFixed(2)} V.`);
      continue;
    }
    fixed.set(net, v);
  }

  // Pull-ups da placa: resistor de 35 kΩ até VCC virtual.
  if (input.pullupNets.size) {
    fixed.set(vccNode, input.vccVoltage);
  }

  const driveOutput = (netId: string | undefined, value: number, label: string) => {
    if (!netId || netId === ground) return;
    const existing = fixed.get(netId);
    if (existing !== undefined) {
      if (Math.abs(existing - value) > 0.5) {
        errors.push(`${label}: conflito no nó ${netId} — ${existing.toFixed(2)} V já dirigidos, saída pede ${value.toFixed(2)} V.`);
      }
      return;
    }
    fixed.set(netId, value);
  };

  const supplyOf = (instance: ComponentInstance, vccPin: string, gndPin: string): number | null => {
    const vccNet = pinNet(netlist, instance.id, vccPin);
    const gndNet = pinNet(netlist, instance.id, gndPin);
    if (!vccNet || !gndNet || gndNet !== ground) return null;
    const value = fixed.get(vccNet);
    return value === undefined ? null : value;
  };

  // Fontes externas: só contam se o terminal negativo estiver no GND da placa.
  for (const instance of circuit.instances) {
    const part = getPart(instance.componentId);
    if (!part) continue;
    if (part.id === 'psu-5v' || part.id === 'battery-9v' || part.id === 'battery-aa-4x') {
      const plusPin = part.pins.find((p) => p.role === 'power');
      const minusPin = part.pins.find((p) => p.role === 'ground');
      if (!plusPin || !minusPin) continue;
      const plusNet = pinNet(netlist, instance.id, plusPin.id);
      const minusNet = pinNet(netlist, instance.id, minusPin.id);
      if (!plusNet || !minusNet) continue;
      if (minusNet !== ground) {
        unsupported.add(`${instance.reference}: terminal negativo fora do nó de GND da placa; fonte ignorada no solver.`);
        continue;
      }
      const voltage = Number(instance.properties.voltage ?? (part.id === 'battery-9v' ? 9 : part.id === 'battery-aa-4x' ? 6 : 5));
      if (plusNet !== ground) {
        const existing = fixed.get(plusNet);
        if (existing !== undefined && Math.abs(existing - voltage) > 0.5) {
          errors.push(`Conflito de fontes em ${plusNet}: ${existing.toFixed(2)} V e ${voltage.toFixed(2)} V.`);
        } else {
          fixed.set(plusNet, voltage);
        }
      }
    }
  }

  // Saídas analógicas/digitais de módulos sensores. Só valem com VCC e GND
  // no circuito; a tensão de saída é referenciada ao GND da placa.
  for (const instance of circuit.instances) {
    const part = getPart(instance.componentId);
    if (!part) continue;
    if (part.simulationModel === 'pir') {
      const supply = supplyOf(instance, 'VCC', 'GND');
      if (supply === null) continue;
      const motion = boolProp(instance, input.propertyOverrides, 'motionActive', false) ||
        boolProp(instance, input.propertyOverrides, 'motion', false);
      const high = Math.min(supply, Math.max(1.8, numProp(instance, input.propertyOverrides, 'outputHigh', 3.3)));
      driveOutput(pinNet(netlist, instance.id, 'OUT'), motion ? high : 0, `${instance.reference} PIR`);
    } else if (part.simulationModel === 'flame') {
      const supply = supplyOf(instance, 'VCC', 'GND');
      if (supply === null) continue;
      const level = clampPct(numProp(instance, input.propertyOverrides, 'flameLevel', 0));
      const threshold = clampPct(numProp(instance, input.propertyOverrides, 'threshold', 40));
      const activeLow = boolProp(instance, input.propertyOverrides, 'activeLow', false);
      const detected = level >= threshold;
      const doHigh = activeLow ? !detected : detected;
      driveOutput(pinNet(netlist, instance.id, 'AO'), supply * (1 - level / 100), `${instance.reference} chama AO`);
      driveOutput(pinNet(netlist, instance.id, 'DO'), doHigh ? supply : 0, `${instance.reference} chama DO`);
    } else if (part.simulationModel === 'soil') {
      const supply = supplyOf(instance, 'VCC', 'GND');
      if (supply === null) continue;
      const moisture = clampPct(numProp(instance, input.propertyOverrides, 'moisture', 40));
      const threshold = clampPct(numProp(instance, input.propertyOverrides, 'dryThreshold', 35));
      const activeLow = boolProp(instance, input.propertyOverrides, 'activeLow', false);
      const dry = moisture < threshold;
      const doHigh = activeLow ? !dry : dry;
      driveOutput(pinNet(netlist, instance.id, 'AO'), supply * (1 - moisture / 100), `${instance.reference} solo AO`);
      driveOutput(pinNet(netlist, instance.id, 'DO'), doHigh ? supply : 0, `${instance.reference} solo DO`);
    } else if (part.simulationModel === 'bluetooth-classic' || part.simulationModel === 'bluetooth-ble') {
      const supply = supplyOf(instance, 'VCC', 'GND');
      if (supply === null) continue;
      const connected = boolProp(instance, input.propertyOverrides, 'btConnected', false);
      const stateNet = pinNet(netlist, instance.id, 'STATE');
      if (stateNet) {
        // STATE é uma saída de 3,3 V do módulo; só existe nos breakouts que expõem o pino.
        driveOutput(stateNet, connected ? Math.min(supply, 3.3) : 0, `${instance.reference} STATE`);
      }
    }
  }

  const resistors: Array<{ instanceId: string; a: string; b: string; ohms: number; powerRating: number }> = [];
  const diodes: Diode[] = [];
  const switches: Array<{ instanceId: string; a: string; b: string; closed: boolean }> = [];
  const relays = new Map<string, boolean>();

  const addDiode = (
    instanceId: string,
    channel: string,
    a: string | undefined,
    b: string | undefined,
    vf: number,
    nominalA: number,
  ) => {
    if (!a || !b || a === b) return;
    diodes.push({ instanceId, channel, a, b, vf: Math.max(1.2, Math.min(3.6, vf)), rint: 10, nominalA: Math.max(0.001, nominalA) });
  };

  for (const instance of circuit.instances) {
    const part = getPart(instance.componentId);
    if (!part) continue;

    if (part.simulationModel === 'resistor') {
      const a = pinNet(netlist, instance.id, '1');
      const b = pinNet(netlist, instance.id, '2');
      if (!a || !b || a === b) continue;
      const ohms = Math.max(0.01, numProp(instance, input.propertyOverrides, 'resistance', 220));
      const powerRating = Math.max(0.001, Number(instance.properties.powerRating ?? 0.25));
      resistors.push({ instanceId: instance.id, a, b, ohms, powerRating });
    } else if (part.simulationModel === 'potentiometer') {
      const a = pinNet(netlist, instance.id, '1');
      const b = pinNet(netlist, instance.id, '2');
      const c = pinNet(netlist, instance.id, '3');
      const total = Math.max(10, numProp(instance, input.propertyOverrides, 'resistance', 10000));
      const pos = clamp01(numProp(instance, input.propertyOverrides, 'position', 50) / 100);
      if (a && b && a !== b) resistors.push({ instanceId: instance.id, a, b, ohms: Math.max(0.1, total * pos), powerRating: 0.25 });
      if (b && c && b !== c) resistors.push({ instanceId: instance.id, a: b, b: c, ohms: Math.max(0.1, total * (1 - pos)), powerRating: 0.25 });
    } else if (part.simulationModel === 'ldr') {
      const a = pinNet(netlist, instance.id, '1');
      const b = pinNet(netlist, instance.id, '2');
      if (!a || !b || a === b) continue;
      const lux = Math.max(0.1, numProp(instance, input.propertyOverrides, 'lux', 100));
      // Curva aproximada do GL5528: ~15 kΩ a 10 lux, ~1,5 kΩ a 1000 lux.
      const ohms = Math.min(1_000_000, Math.max(300, 15000 * (lux / 10) ** -0.7));
      resistors.push({ instanceId: instance.id, a, b, ohms, powerRating: 0.1 });
    } else if (part.simulationModel === 'pushbutton') {
      const a = pinNet(netlist, instance.id, '1');
      const b = pinNet(netlist, instance.id, '3');
      if (!a || !b || a === b) continue;
      const pressed = input.buttonStates.get(instance.id) ?? boolProp(instance, input.propertyOverrides, 'pressed', false);
      switches.push({ instanceId: instance.id, a, b, closed: pressed });
    } else if (part.simulationModel === 'led') {
      const nominal = Math.max(0.001, numProp(instance, input.propertyOverrides, 'nominalCurrent', 20) / 1000);
      addDiode(
        instance.id,
        'main',
        pinNet(netlist, instance.id, 'A'),
        pinNet(netlist, instance.id, 'K'),
        numProp(instance, input.propertyOverrides, 'forwardVoltage', 2.0),
        nominal,
      );
    } else if (part.simulationModel === 'rgb-led') {
      const k = pinNet(netlist, instance.id, 'K');
      const nominal = Math.max(0.001, numProp(instance, input.propertyOverrides, 'nominalCurrent', 20) / 1000);
      addDiode(instance.id, 'r', pinNet(netlist, instance.id, 'R'), k, 2.0, nominal);
      addDiode(instance.id, 'g', pinNet(netlist, instance.id, 'G'), k, 2.1, nominal);
      addDiode(instance.id, 'b', pinNet(netlist, instance.id, 'B'), k, 3.0, nominal);
    } else if (part.simulationModel === 'seven-segment') {
      const com = pinNet(netlist, instance.id, 'COM1') ?? pinNet(netlist, instance.id, 'COM2');
      const nominal = Math.max(0.001, numProp(instance, input.propertyOverrides, 'nominalCurrent', 20) / 1000);
      for (const channel of ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'DP']) {
        addDiode(instance.id, channel.toLowerCase(), pinNet(netlist, instance.id, channel), com, 2.0, nominal);
      }
    } else if (part.simulationModel === 'traffic-light') {
      const com = pinNet(netlist, instance.id, 'GND');
      const nominal = Math.max(0.001, numProp(instance, input.propertyOverrides, 'nominalCurrent', 20) / 1000);
      addDiode(instance.id, 'r', pinNet(netlist, instance.id, 'R'), com, 2.0, nominal);
      addDiode(instance.id, 'y', pinNet(netlist, instance.id, 'Y'), com, 2.1, nominal);
      addDiode(instance.id, 'g', pinNet(netlist, instance.id, 'G'), com, 2.1, nominal);
    } else if (part.simulationModel === 'relay') {
      const inNet = pinNet(netlist, instance.id, 'IN');
      const com = pinNet(netlist, instance.id, 'COM');
      const no = pinNet(netlist, instance.id, 'NO');
      const nc = pinNet(netlist, instance.id, 'NC');
      const activeLow = boolProp(instance, input.propertyOverrides, 'activeLow', false);
      const inVoltage = inNet ? fixed.get(inNet) : undefined;
      const energized = inVoltage === undefined ? false : activeLow ? inVoltage < 2.5 : inVoltage >= 2.5;
      relays.set(instance.id, energized);
      if (com && no && com !== no) switches.push({ instanceId: instance.id, a: com, b: no, closed: energized });
      if (com && nc && com !== nc) switches.push({ instanceId: instance.id, a: com, b: nc, closed: !energized });
    } else if (part.simulationModel === 'joystick') {
      const vcc = pinNet(netlist, instance.id, 'VCC');
      const gnd = pinNet(netlist, instance.id, 'GND');
      const vrx = pinNet(netlist, instance.id, 'VRX');
      const vry = pinNet(netlist, instance.id, 'VRY');
      const sw = pinNet(netlist, instance.id, 'SW');
      const x = clamp01(numProp(instance, input.propertyOverrides, 'x', 50) / 100);
      const y = clamp01(numProp(instance, input.propertyOverrides, 'y', 50) / 100);
      const total = 10000;
      // 0% = cursor no GND; 100% = cursor no VCC.
      if (vcc && vrx && vcc !== vrx) resistors.push({ instanceId: instance.id, a: vcc, b: vrx, ohms: Math.max(0.1, total * (1 - x)), powerRating: 0.05 });
      if (vrx && gnd && vrx !== gnd) resistors.push({ instanceId: instance.id, a: vrx, b: gnd, ohms: Math.max(0.1, total * x), powerRating: 0.05 });
      if (vcc && vry && vcc !== vry) resistors.push({ instanceId: instance.id, a: vcc, b: vry, ohms: Math.max(0.1, total * (1 - y)), powerRating: 0.05 });
      if (vry && gnd && vry !== gnd) resistors.push({ instanceId: instance.id, a: vry, b: gnd, ohms: Math.max(0.1, total * y), powerRating: 0.05 });
      const pressed = boolProp(instance, input.propertyOverrides, 'pressed', false);
      if (sw && gnd && sw !== gnd) switches.push({ instanceId: instance.id, a: sw, b: gnd, closed: pressed });
    } else if (part.simulationModel === 'keypad') {
      const key = strProp(instance, input.propertyOverrides, 'key', '');
      const target = KEYPAD_MAP[key];
      if (!target) continue;
      const a = pinNet(netlist, instance.id, target[0]);
      const b = pinNet(netlist, instance.id, target[1]);
      if (a && b && a !== b) switches.push({ instanceId: instance.id, a, b, closed: true });
    } else if (part.simulationModel === 'rotary-encoder') {
      const vcc = pinNet(netlist, instance.id, 'VCC');
      const gnd = pinNet(netlist, instance.id, 'GND');
      const a = pinNet(netlist, instance.id, 'CLK');
      const b = pinNet(netlist, instance.id, 'DT');
      const sw = pinNet(netlist, instance.id, 'SW');
      const phase = ((Math.round(numProp(instance, input.propertyOverrides, 'phase', 0)) % 4) + 4) % 4;
      // Quadratura: 0 = A/B altos; 1 = A baixo/B alto; 2 = ambos baixos; 3 = A alto/B baixo.
      const aHigh = phase === 0 || phase === 3;
      const bHigh = phase === 0 || phase === 1;
      if (vcc && a) resistors.push({ instanceId: instance.id, a: vcc, b: a, ohms: 10000, powerRating: 0.01 });
      if (vcc && b) resistors.push({ instanceId: instance.id, a: vcc, b, ohms: 10000, powerRating: 0.01 });
      if (vcc && sw) resistors.push({ instanceId: instance.id, a: vcc, b: sw, ohms: 10000, powerRating: 0.01 });
      if (a && gnd && !aHigh) switches.push({ instanceId: instance.id, a, b: gnd, closed: true });
      if (b && gnd && !bHigh) switches.push({ instanceId: instance.id, a: b, b: gnd, closed: true });
      const pressed = boolProp(instance, input.propertyOverrides, 'pressed', false);
      if (sw && gnd && pressed) switches.push({ instanceId: instance.id, a: sw, b: gnd, closed: true });
    } else if (part.support.behavioral) {
      // Servo, HC-SR04, buzzer, motor de passo etc. não contribuem como carga
      // elétrica mensurável nesta versão; o comportamento fica no runtime.
    }
  }

  const branches: Branch[] = [];
  for (const r of resistors) branches.push({ a: r.a, b: r.b, g: 1 / r.ohms });
  for (const s of switches) if (s.closed) branches.push({ a: s.a, b: s.b, g: 1 });
  for (const net of input.pullupNets) branches.push({ a: net, b: vccNode, g: 1 / 35_000 });

  // Conectividade: nós sem caminho para uma fonte fixa ficam nulos.
  const uf = new UnionFind();
  for (const net of fixed.keys()) uf.add(net);
  for (const br of branches) {
    uf.add(br.a);
    uf.add(br.b);
    uf.union(br.a, br.b);
  }
  for (const diode of diodes) {
    uf.add(diode.a);
    uf.add(diode.b);
    uf.union(diode.a, diode.b);
  }
  const fixedRoots = new Set([...fixed.keys()].map((n) => uf.find(n)));
  const solvable = (net: string) => fixedRoots.has(uf.find(net));

  // Iteração dos LEDs (ON/OFF por canal).
  let diodeState = diodes.map(() => true);
  let voltages = new Map<string, number>();
  let converged = false;

  for (let iteration = 0; iteration < 12; iteration++) {
    const diodeBranches: Branch[] = [];
    diodes.forEach((diode, i) => {
      if (!diodeState[i]) return;
      if (!solvable(diode.a) || !solvable(diode.b)) {
        diodeState[i] = false;
        return;
      }
      diodeBranches.push({ a: diode.a, b: diode.b, g: 1 / diode.rint, vf: diode.vf });
    });

    const all = [...branches, ...diodeBranches];
    const unknowns = [...new Set(all.flatMap((b) => [b.a, b.b]))]
      .filter((n) => !fixed.has(n) && solvable(n))
      .sort();
    if (unknowns.length > 220) {
      errors.push('O circuito excede o limite de 220 nós desconhecidos para o solver DC.');
      return empty();
    }
    const index = new Map(unknowns.map((n, i) => [n, i]));
    const size = unknowns.length;
    const A: number[][] = Array.from({ length: size }, () => new Array(size).fill(0));
    const bvec = new Array(size).fill(0);

    const stamp = (a: string, b: string, g: number, vf = 0) => {
      const ia = index.get(a);
      const ib = index.get(b);
      if (ia !== undefined) A[ia]![ia]! += g;
      if (ib !== undefined) A[ib]![ib]! += g;
      if (ia !== undefined && ib !== undefined) {
        A[ia]![ib]! -= g;
        A[ib]![ia]! -= g;
      }
      if (vf !== 0) {
        if (ia !== undefined) bvec[ia]! += g * vf;
        if (ib !== undefined) bvec[ib]! -= g * vf;
      }
      const va = fixed.get(a);
      const vb = fixed.get(b);
      if (ia !== undefined && vb !== undefined) bvec[ia]! += g * vb;
      if (ib !== undefined && va !== undefined) bvec[ib]! += g * va;
    };

    for (const br of all) {
      const aFixed = fixed.has(br.a);
      const bFixed = fixed.has(br.b);
      if (aFixed && bFixed) {
        if (Math.abs((fixed.get(br.a) ?? 0) - (fixed.get(br.b) ?? 0)) > 0.5 && br.g > 1) {
          errors.push(`Curto entre fontes de tensões diferentes: ${br.a} x ${br.b}.`);
        }
        continue;
      }
      if (!solvable(br.a) || !solvable(br.b)) continue;
      stamp(br.a, br.b, br.g, br.vf ?? 0);
    }

    // Leak mínimo para estabilidade numérica.
    for (let i = 0; i < size; i++) A[i]![i]! += 1e-12;

    const solved = gaussianSolve(A, bvec, unknowns);
    if (!solved) {
      errors.push('O sistema elétrico não pôde ser resolvido (matriz singular).');
      break;
    }
    voltages = solved;

    let changed = false;
    diodes.forEach((diode, i) => {
      if (!diodeState[i]) return;
      const va = voltages.get(diode.a) ?? fixed.get(diode.a);
      const vk = voltages.get(diode.b) ?? fixed.get(diode.b);
      if (va === undefined || vk === undefined) {
        diodeState[i] = false;
        changed = true;
        return;
      }
      const current = (va - vk - diode.vf) / diode.rint;
      if (current <= 0) {
        diodeState[i] = false;
        changed = true;
      }
    });
    if (!changed) {
      converged = true;
      break;
    }
  }
  if (!converged && diodes.length) errors.push('A iteração dos LEDs não convergiu em 12 passos.');

  const voltageOf = (net: string): number | null => {
    if (fixed.has(net)) return fixed.get(net) ?? null;
    if (!solvable(net)) return null;
    return voltages.get(net) ?? null;
  };

  const ledResults = new Map<string, LedResult>();
  const channelResults = new Map<string, LedResult>();
  diodes.forEach((diode, i) => {
    const va = voltageOf(diode.a);
    const vk = voltageOf(diode.b);
    if (va === null || vk === null) {
      const result: LedResult = { on: false, currentA: null, voltage: null, overcurrent: false };
      channelResults.set(`${diode.instanceId}:${diode.channel}`, result);
      if (diode.channel === 'main') ledResults.set(diode.instanceId, result);
      return;
    }
    const on = diodeState[i] ?? false;
    const current = on ? Math.max(0, (va - vk - diode.vf) / diode.rint) : 0;
    const result: LedResult = {
      on: current > 0.0002,
      currentA: current,
      voltage: Math.max(0, va - vk),
      overcurrent: current > diode.nominalA * 1.5,
    };
    channelResults.set(`${diode.instanceId}:${diode.channel}`, result);
    if (diode.channel === 'main') ledResults.set(diode.instanceId, result);
  });

  const resistorResults = new Map<string, ResistorResult>();
  for (const r of resistors) {
    const va = voltageOf(r.a);
    const vb = voltageOf(r.b);
    if (va === null || vb === null) {
      resistorResults.set(r.instanceId, { currentA: null, powerW: null, overpower: false });
      continue;
    }
    const current = (va - vb) / r.ohms;
    const power = current * current * r.ohms;
    resistorResults.set(r.instanceId, {
      currentA: current,
      powerW: power,
      overpower: power > r.powerRating * 1.2,
    });
  }

  const allNets = new Map<string, number | null>();
  for (const net of netlist.nets) allNets.set(net.id, voltageOf(net.id));

  return {
    ok: errors.length === 0,
    errors,
    unsupported: [...unsupported],
    voltages: allNets,
    leds: ledResults,
    ledChannels: channelResults,
    resistors: resistorResults,
    relays,
    solvedNodes: voltages.size,
  };
}

function gaussianSolve(A: number[][], b: number[], unknowns: string[]): Map<string, number> | null {
  const n = b.length;
  if (n === 0) return new Map();
  const M = A.map((row, i) => [...row, b[i]!]);

  for (let col = 0; col < n; col++) {
    let pivot = col;
    let best = Math.abs(M[col]![col]!);
    for (let row = col + 1; row < n; row++) {
      const v = Math.abs(M[row]![col]!);
      if (v > best) {
        best = v;
        pivot = row;
      }
    }
    if (best < 1e-18) return null;
    if (pivot !== col) {
      const tmp = M[pivot]!;
      M[pivot] = M[col]!;
      M[col] = tmp;
    }
    const pivotRow = M[col]!;
    const pv = pivotRow[col]!;
    for (let row = col + 1; row < n; row++) {
      const factor = M[row]![col]! / pv;
      if (factor === 0) continue;
      const target = M[row]!;
      for (let k = col; k <= n; k++) target[k]! -= factor * pivotRow[k]!;
    }
  }

  const x = new Array(n).fill(0);
  for (let row = n - 1; row >= 0; row--) {
    let sum = M[row]![n]!;
    for (let col = row + 1; col < n; col++) sum -= M[row]![col]! * x[col]!;
    const diag = M[row]![row]!;
    if (Math.abs(diag) < 1e-18) return null;
    x[row] = sum / diag;
  }

  const result = new Map<string, number>();
  unknowns.forEach((name, i) => result.set(name, x[i]!));
  return result;
}
