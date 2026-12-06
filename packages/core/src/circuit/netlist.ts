import type { Circuit, PinRef, PinRole } from '../types.js';
import { getPart, requirePart } from '../components/index.js';

export interface NetPin {
  instanceId: string;
  pinId: string;
  reference: string;
  pinLabel: string;
  role: PinRole;
  componentId: string;
}

export interface NetlistNet {
  id: string;
  pins: NetPin[];
  /** Rótulos de pinos de placa/fonte presentes no nó (ex.: 5V, GND, D13). */
  labels: string[];
  /** Nome curto para exibição. */
  name: string;
}

export interface Netlist {
  nets: NetlistNet[];
  pinToNet: Map<string, string>;
  issues: Array<{ code: string; message: string; pin?: PinRef }>;
}

export function pinKey(ref: PinRef): string {
  return `${ref.instanceId}:${ref.pinId}`;
}

class UnionFind {
  private parent = new Map<string, string>();

  add(key: string): void {
    if (!this.parent.has(key)) this.parent.set(key, key);
  }

  find(key: string): string {
    let root = key;
    while (this.parent.get(root) !== root) {
      const next = this.parent.get(root);
      if (!next) throw new Error(`Nó ausente: ${key}`);
      root = next;
    }
    while (this.parent.get(key) !== root) {
      const next = this.parent.get(key)!;
      this.parent.set(key, root);
      key = next;
    }
    return root;
  }

  union(a: string, b: string): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }
}

function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' });
}

/**
 * Gera a netlist de forma determinística:
 * - fios unem pinos;
 * - grupos internos de protoboard (netGroup) unem furos;
 * - pares internos de componentes (ex.: botão) são respeitados;
 * - pinos de terra da placa são unidos;
 * - ordem dos fios/instâncias não altera os nomes dos nós.
 */
export function computeNetlist(circuit: Circuit): Netlist {
  const uf = new UnionFind();
  const issues: Netlist['issues'] = [];
  const meta = new Map<string, NetPin>();

  const instances = [...circuit.instances].sort((a, b) => naturalCompare(a.reference, b.reference));
  for (const instance of instances) {
    const part = getPart(instance.componentId);
    if (!part) {
      issues.push({ code: 'UNKNOWN_COMPONENT', message: `Componente desconhecido: ${instance.componentId}`, pin: { instanceId: instance.id, pinId: '' } });
      continue;
    }
    for (const pin of part.pins) {
      const key = pinKey({ instanceId: instance.id, pinId: pin.id });
      uf.add(key);
      meta.set(key, {
        instanceId: instance.id,
        pinId: pin.id,
        reference: instance.reference,
        pinLabel: pin.label,
        role: pin.role,
        componentId: instance.componentId,
      });
    }

    // Grupos elétricos internos (protoboard, etc.)
    const groups = new Map<string, string[]>();
    for (const pin of part.pins) {
      if (!pin.netGroup) continue;
      const arr = groups.get(pin.netGroup) ?? [];
      arr.push(pin.id);
      groups.set(pin.netGroup, arr);
    }
    for (const pins of groups.values()) {
      for (let i = 1; i < pins.length; i++) {
        uf.union(pinKey({ instanceId: instance.id, pinId: pins[0]! }), pinKey({ instanceId: instance.id, pinId: pins[i]! }));
      }
    }

    for (const [a, b] of part.internalConnections ?? []) {
      if (meta.has(pinKey({ instanceId: instance.id, pinId: a })) && meta.has(pinKey({ instanceId: instance.id, pinId: b }))) {
        uf.union(pinKey({ instanceId: instance.id, pinId: a }), pinKey({ instanceId: instance.id, pinId: b }));
      }
    }
  }

  const seen = new Set<string>();
  for (const wire of circuit.wires) {
    const a = pinKey(wire.from);
    const b = pinKey(wire.to);
    if (!meta.has(a) || !meta.has(b)) {
      issues.push({ code: 'WIRE_INVALID', message: 'Fio referencia um pino inexistente.', pin: meta.has(a) ? wire.to : wire.from });
      continue;
    }
    const signature = [a, b].sort().join('|');
    if (seen.has(signature)) {
      issues.push({ code: 'WIRE_DUPLICATE', message: 'Fio duplicado ignorado na netlist.', pin: wire.from });
      continue;
    }
    seen.add(signature);
    uf.union(a, b);
  }

  const groups = new Map<string, string[]>();
  for (const key of meta.keys()) {
    const root = uf.find(key);
    const arr = groups.get(root) ?? [];
    arr.push(key);
    groups.set(root, arr);
  }

  const sortedGroups = [...groups.values()]
    .map((keys) => keys.sort((a, b) => naturalCompare(pinKeyToDisplay(meta.get(a)!), pinKeyToDisplay(meta.get(b)!))))
    .sort((a, b) => naturalCompare(pinKeyToDisplay(meta.get(a[0]!)!), pinKeyToDisplay(meta.get(b[0]!)!)));

  const nets: NetlistNet[] = [];
  const pinToNet = new Map<string, string>();
  sortedGroups.forEach((keys, index) => {
    const pins = keys.map((k) => meta.get(k)!);
    const boardLabels = pins
      .filter((p) => {
        const part = getPart(p.componentId);
        return part?.category === 'boards';
      })
      .map((p) => p.pinLabel);
    const powerLabels = pins.filter((p) => p.role === 'power' || p.role === 'ground').map((p) => p.pinLabel);
    const labels = [...new Set([...boardLabels, ...powerLabels])];
    const name = labels[0] ?? `${pins[0]!.reference}.${pins[0]!.pinLabel}`;
    const id = `N${index + 1}`;
    nets.push({ id, pins, labels, name });
    for (const p of pins) pinToNet.set(pinKey(p), id);
  });

  return { nets, pinToNet, issues };
}

function pinKeyToDisplay(p: NetPin): string {
  return `${p.reference}.${p.pinLabel}`;
}

export function netOf(netlist: Netlist, ref: PinRef): NetlistNet | undefined {
  const id = netlist.pinToNet.get(pinKey(ref));
  return id ? netlist.nets.find((n) => n.id === id) : undefined;
}

export function netHasPinRole(net: NetlistNet | undefined, role: PinRole): boolean {
  return !!net?.pins.some((p) => p.role === role);
}

export function netHasBoardPin(net: NetlistNet | undefined): boolean {
  return !!net?.pins.some((p) => getPart(p.componentId)?.category === 'boards');
}

export function netHasLabel(net: NetlistNet | undefined, labels: string[]): boolean {
  if (!net) return false;
  const set = new Set(labels.map((l) => l.toLowerCase()));
  return net.labels.some((l) => set.has(l.toLowerCase()));
}

/** Lista de nets em formato serializável para a API/visualizador. */
export function netlistForApi(netlist: Netlist) {
  return netlist.nets.map((net) => ({
    id: net.id,
    name: net.name,
    labels: net.labels,
    pins: net.pins.map((p) => ({
      instanceId: p.instanceId,
      pinId: p.pinId,
      reference: p.reference,
      pinLabel: p.pinLabel,
      role: p.role,
    })),
  }));
}

export function componentPinCount(componentId: string): number {
  return requirePart(componentId).pins.length;
}
