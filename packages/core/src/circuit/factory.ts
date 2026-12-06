import type {
  Circuit,
  ComponentInstance,
  PinRef,
  Project,
  Rotation3,
  Vec3,
  Wire,
  LabLayout,
  FirmwareProject,
  SimulationSettings,
} from '../types.js';
import { getPart, nextReference, requirePart } from '../components/index.js';
import { requireBoard } from '../boards/index.js';
import { newId } from './transform.js';

export const DEFAULT_LAYOUT: LabLayout = {
  leftWidth: 264,
  rightWidth: 292,
  bottomHeight: 208,
  leftCollapsed: false,
  rightCollapsed: false,
  bottomCollapsed: false,
  view: '3d',
  bottomTab: 'console',
};

export const DEFAULT_SIMULATION: SimulationSettings = {
  speed: 1,
  serialBaud: 9600,
  captureDigital: true,
  maxStepsPerTick: 250_000,
};

export function starterFirmware(boardId: string): FirmwareProject {
  const boardName = getPart(boardId)?.name ?? 'placa';
  const entry = 'sketch.ino';
  const content = `// ${boardName} — primeiro firmware VOLTIX
// O LED da placa (D13) pisca e o estado também aparece no monitor serial.

void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
  Serial.begin(9600);
  Serial.println("VOLTIX pronto.");
}

void loop() {
  digitalWrite(LED_BUILTIN, HIGH);
  Serial.println("LED ligado");
  delay(500);
  digitalWrite(LED_BUILTIN, LOW);
  Serial.println("LED desligado");
  delay(500);
}
`;
  return {
    entryFile: entry,
    files: [{ path: entry, content }],
    libraries: [],
  };
}

export function createCircuit(boardId: string): Circuit {
  const board = requireBoard(boardId);
  const instance: ComponentInstance = {
    id: newId(),
    componentId: board.id,
    reference: 'A1',
    position: { x: 0, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    properties: Object.fromEntries(board.properties.map((p) => [p.id, p.default])),
  };
  return { schemaVersion: 1, boardInstanceId: instance.id, instances: [instance], wires: [] };
}

export function createProject(ownerId: string, name: string, boardId: string): Project {
  const now = new Date().toISOString();
  return {
    id: newId(),
    ownerId,
    name,
    description: '',
    boardId,
    visibility: 'private',
    status: 'draft',
    favorite: false,
    circuit: createCircuit(boardId),
    firmware: starterFirmware(boardId),
    simulation: { ...DEFAULT_SIMULATION },
    layout: { ...DEFAULT_LAYOUT },
    tags: [],
    folder: null,
    version: 1,
    createdAt: now,
    updatedAt: now,
  };
}

export function getInstance(circuit: Circuit, instanceId: string): ComponentInstance | undefined {
  return circuit.instances.find((i) => i.id === instanceId);
}

export function addInstance(
  circuit: Circuit,
  componentId: string,
  options: {
    position?: Vec3;
    rotation?: Rotation3;
    reference?: string;
    properties?: Record<string, string | number | boolean>;
  } = {},
): { circuit: Circuit; instance: ComponentInstance } {
  const part = requirePart(componentId);
  if (part.category === 'boards') {
    throw new Error('Placas são definidas no projeto; não podem ser adicionadas como componente solto.');
  }
  const reference = options.reference ?? nextReference(componentId, circuit.instances.map((i) => i.reference));
  const instance: ComponentInstance = {
    id: newId(),
    componentId,
    reference,
    position: options.position ?? { x: 0, y: 0, z: 0 },
    rotation: options.rotation ?? { x: 0, y: 0, z: 0 },
    properties: {
      ...Object.fromEntries(part.properties.map((p) => [p.id, p.default])),
      ...(options.properties ?? {}),
    },
  };
  circuit.instances.push(instance);
  return { circuit, instance };
}

export function removeInstance(circuit: Circuit, instanceId: string): Circuit {
  if (instanceId === circuit.boardInstanceId) {
    throw new Error('A placa principal do projeto não pode ser removida sem trocar a placa.');
  }
  circuit.instances = circuit.instances.filter((i) => i.id !== instanceId);
  circuit.wires = circuit.wires.filter((w) => w.from.instanceId !== instanceId && w.to.instanceId !== instanceId);
  return circuit;
}

export function canConnect(circuit: Circuit, from: PinRef, to: PinRef): { ok: true } | { ok: false; reason: string } {
  if (from.instanceId === to.instanceId && from.pinId === to.pinId) {
    return { ok: false, reason: 'Origem e destino são o mesmo pino.' };
  }
  const fromInstance = getInstance(circuit, from.instanceId);
  const toInstance = getInstance(circuit, to.instanceId);
  if (!fromInstance || !toInstance) return { ok: false, reason: 'Instância inexistente no circuito.' };
  if (!getPart(fromInstance.componentId)?.pins.some((p) => p.id === from.pinId)) return { ok: false, reason: 'Pino de origem inválido.' };
  if (!getPart(toInstance.componentId)?.pins.some((p) => p.id === to.pinId)) return { ok: false, reason: 'Pino de destino inválido.' };
  const duplicate = circuit.wires.some(
    (w) =>
      (w.from.instanceId === from.instanceId && w.from.pinId === from.pinId && w.to.instanceId === to.instanceId && w.to.pinId === to.pinId) ||
      (w.from.instanceId === to.instanceId && w.from.pinId === to.pinId && w.to.instanceId === from.instanceId && w.to.pinId === from.pinId),
  );
  if (duplicate) return { ok: false, reason: 'Já existe um fio ligando estes dois pinos.' };
  return { ok: true };
}

export function addWire(circuit: Circuit, from: PinRef, to: PinRef, color = '#1f5eff'): Wire {
  const check = canConnect(circuit, from, to);
  if (!check.ok) throw new Error(check.reason);
  const wire: Wire = { id: newId(), from, to, color };
  circuit.wires.push(wire);
  return wire;
}

export function removeWire(circuit: Circuit, wireId: string): Circuit {
  circuit.wires = circuit.wires.filter((w) => w.id !== wireId);
  return circuit;
}

export function updateInstance(circuit: Circuit, instanceId: string, patch: Partial<ComponentInstance>): Circuit {
  const instance = getInstance(circuit, instanceId);
  if (!instance) throw new Error('Instância inexistente.');
  if (patch.componentId && patch.componentId !== instance.componentId) {
    throw new Error('Troca de componente deve ser feita por operação dedicada.');
  }
  Object.assign(instance, patch, { id: instance.id });
  return circuit;
}

export function setProperty(circuit: Circuit, instanceId: string, propertyId: string, value: string | number | boolean): Circuit {
  const instance = getInstance(circuit, instanceId);
  if (!instance) throw new Error('Instância inexistente.');
  const part = requirePart(instance.componentId);
  if (!part.properties.some((p) => p.id === propertyId)) throw new Error('Propriedade inexistente.');
  instance.properties[propertyId] = value;
  return circuit;
}

export function changeBoard(circuit: Circuit, boardId: string): Circuit {
  const board = requireBoard(boardId);
  const current = circuit.boardInstanceId ? getInstance(circuit, circuit.boardInstanceId) : undefined;
  if (current) {
    circuit.instances = circuit.instances.filter((i) => i.id !== current.id);
    circuit.wires = circuit.wires.filter((w) => w.from.instanceId !== current.id && w.to.instanceId !== current.id);
  }
  const instance: ComponentInstance = {
    id: newId(),
    componentId: board.id,
    reference: 'A1',
    position: current?.position ?? { x: 0, y: 0, z: 0 },
    rotation: current?.rotation ?? { x: 0, y: 0, z: 0 },
    properties: Object.fromEntries(board.properties.map((p) => [p.id, p.default])),
  };
  circuit.boardInstanceId = instance.id;
  circuit.instances.push(instance);
  return circuit;
}
