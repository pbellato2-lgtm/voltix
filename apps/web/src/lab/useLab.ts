import { create } from 'zustand';
import {
  getPart,
  nextReference,
  worldPinPosition,
  type Circuit,
  type ComponentInstance,
  type PinRef,
  type Project,
  type Vec3,
} from '@voltix/core';

export type LabTool = 'select' | 'wire' | 'move';

export type LabSelection =
  | { kind: 'instance'; id: string }
  | { kind: 'wire'; id: string }
  | { kind: 'pin'; instanceId: string; pinId: string }
  | null;

interface LabStore {
  project: Project | null;
  selection: LabSelection;
  tool: LabTool;
  pendingPin: PinRef | null;
  dirty: number;
  undoStack: Project[];
  redoStack: Project[];
  readOnly: boolean;
  conflict: Project | null;

  init: (project: Project, readOnly: boolean) => void;
  reset: () => void;
  rebase: (version: number) => void;
  setReadOnly: (readOnly: boolean) => void;
  patchLocalMeta: (patch: Partial<Pick<Project, 'visibility' | 'description' | 'tags' | 'favorite'>>) => void;
  replaceFromServer: (project: Project) => void;
  markSaved: (project: Project, options?: { preserveLocal?: boolean }) => void;
  setConflict: (project: Project | null) => void;
  setSelection: (selection: LabSelection) => void;
  selectInstance: (id: string) => void;
  setTool: (tool: LabTool) => void;
  setPendingPin: (pin: PinRef | null) => void;
  addPart: (componentId: string, position?: Vec3) => ComponentInstance | null;
  moveInstance: (id: string, position: Vec3) => void;
  rotateInstance: (id: string, degrees?: number) => void;
  updateProperties: (id: string, patch: Record<string, string | number | boolean>) => void;
  duplicateInstance: (id: string) => void;
  removeSelection: () => void;
  addWire: (from: PinRef, to: PinRef, color?: string) => boolean;
  completeWire: (to: PinRef) => boolean;
  undo: () => void;
  redo: () => void;
  renameProject: (name: string) => void;
  updateFirmwareFile: (path: string, content: string) => void;
  addFirmwareFile: (path: string) => void;
  removeFirmwareFile: (path: string) => void;
  setEntryFile: (path: string) => void;
  updateSimulation: (patch: Partial<Project['simulation']>) => void;
  updateLayout: (patch: Partial<Project['layout']>) => void;
  updateSimulationLocal: (patch: Partial<Project['simulation']>) => void;
  updateLayoutLocal: (patch: Partial<Project['layout']>) => void;
}

const WIRE_COLORS = ['#20242c', '#c23b32', '#2f6bff', '#0d8a5f', '#d99a1f', '#8b5cf6', '#e7e7e2'];

function clone(project: Project): Project {
  return structuredClone(project);
}

function nextColor(project: Project): string {
  const used = project.circuit.wires.map((wire) => wire.color);
  return WIRE_COLORS.find((color) => !used.includes(color)) ?? WIRE_COLORS[project.circuit.wires.length % WIRE_COLORS.length]!;
}

function partDefaultY(componentId: string): number {
  const part = getPart(componentId);
  if (!part) return 8.25;
  if (part.category === 'prototyping' || part.category === 'boards') return 0;
  return 8.25;
}

export const useLab = create<LabStore>((set, get) => {
  const commit = (mutate: (project: Project) => void) => {
    const current = get().project;
    if (!current || get().readOnly) return;
    const next = clone(current);
    mutate(next);
    next.updatedAt = new Date().toISOString();
    const undoStack = [...get().undoStack.slice(-39), current];
    set({ project: next, undoStack, redoStack: [], dirty: get().dirty + 1 });
  };

  return {
    project: null,
    selection: null,
    tool: 'select',
    pendingPin: null,
    dirty: 0,
    undoStack: [],
    redoStack: [],
    readOnly: false,
    conflict: null,

    init: (project, readOnly) =>
      set({
        project,
        readOnly,
        dirty: 0,
        undoStack: [],
        redoStack: [],
        selection: null,
        pendingPin: null,
        tool: 'select',
        conflict: null,
      }),

    reset: () =>
      set({
        project: null,
        readOnly: false,
        dirty: 0,
        undoStack: [],
        redoStack: [],
        selection: null,
        pendingPin: null,
        tool: 'select',
        conflict: null,
      }),

    setReadOnly: (readOnly) => set({ readOnly }),

    patchLocalMeta: (patch) =>
      set((state) => ({
        project: state.project ? { ...state.project, ...patch } : null,
      })),
    replaceFromServer: (project) => set({ project, dirty: 0, conflict: null, undoStack: [], redoStack: [] }),
    markSaved: (project, options) =>
      set((state) => {
        // Os snapshots de undo/redo carregam uma cópia inteira do documento.
        // Sem rebasar a versão deles, desfazer um item já salvo faria o próximo
        // autosave enviar uma baseVersion antiga e provocar um conflito falso.
        const rebaseStack = (stack: Project[]): Project[] =>
          stack.map((snapshot) => ({ ...snapshot, version: project.version, updatedAt: project.updatedAt }));
        const undoStack = rebaseStack(state.undoStack);
        const redoStack = rebaseStack(state.redoStack);
        if (options?.preserveLocal && state.project) {
          return {
            project: { ...state.project, version: project.version, updatedAt: project.updatedAt },
            undoStack,
            redoStack,
            conflict: null,
          };
        }
        return { project, dirty: 0, undoStack, redoStack, conflict: null };
      }),
    setConflict: (project) => set({ conflict: project }),
    rebase: (version) =>
      set((state) => ({
        project: state.project ? { ...state.project, version } : null,
        conflict: null,
        dirty: state.dirty + 1,
      })),
    setSelection: (selection) => set({ selection }),
    selectInstance: (id) =>
      set((state) => ({
        selection: { kind: 'instance', id },
        // Durante o modo fio, trocar a peça no inspetor não pode perder a
        // origem já escolhida: é assim que se conecta pino-a-pino pela lista.
        tool: state.tool === 'wire' ? 'wire' : 'select',
        pendingPin: state.tool === 'wire' ? state.pendingPin : null,
      })),
    setTool: (tool) => set({ tool, pendingPin: null, selection: tool === 'wire' ? null : get().selection }),
    setPendingPin: (pin) => set({ pendingPin: pin }),

    addPart: (componentId, position) => {
      const part = getPart(componentId);
      const current = get().project;
      if (!part || !current || get().readOnly || part.category === 'boards') return null;
      let instance: ComponentInstance | null = null;
      const ref = nextReference(componentId, current.circuit.instances.map((i) => i.reference));
      commit((project) => {
        const breadboard = project.circuit.instances.find((i) => i.componentId === 'breadboard-830');
        const baseX = breadboard ? breadboard.position.x : 0;
        const baseZ = breadboard ? breadboard.position.z : 0;
        const offset = project.circuit.instances.length * 5;
        const target: Vec3 = position ?? {
          x: baseX + (breadboard ? 15 : 12) + (offset % 30),
          y: partDefaultY(componentId),
          z: baseZ + (breadboard ? -8 : 10),
        };
        instance = {
          id: crypto.randomUUID(),
          componentId,
          reference: ref,
          position: target,
          rotation: { x: 0, y: 0, z: 0 },
          properties: Object.fromEntries(part.properties.map((p) => [p.id, p.default])),
        };
        project.circuit.instances.push(instance);
      });
      if (instance) set({ selection: { kind: 'instance', id: (instance as ComponentInstance).id } });
      return instance;
    },

    moveInstance: (id, position) => {
      commit((project) => {
        const instance = project.circuit.instances.find((i) => i.id === id);
        if (!instance) return;
        instance.position = {
          x: Math.round(position.x * 100) / 100,
          y: Math.round(position.y * 100) / 100,
          z: Math.round(position.z * 100) / 100,
        };
      });
    },

    rotateInstance: (id, degrees = 90) => {
      commit((project) => {
        const instance = project.circuit.instances.find((i) => i.id === id);
        if (!instance) return;
        instance.rotation.y = (instance.rotation.y + degrees + 360) % 360;
      });
    },

    updateProperties: (id, patch) => {
      commit((project) => {
        const instance = project.circuit.instances.find((i) => i.id === id);
        if (!instance) return;
        instance.properties = { ...instance.properties, ...patch };
      });
    },

    duplicateInstance: (id) => {
      const current = get().project;
      if (!current || get().readOnly) return;
      const source = current.circuit.instances.find((i) => i.id === id);
      if (!source) return;
      const newId = crypto.randomUUID();
      const ref = nextReference(source.componentId, current.circuit.instances.map((i) => i.reference));
      commit((project) => {
        const original = project.circuit.instances.find((i) => i.id === id);
        if (!original) return;
        project.circuit.instances.push({
          ...structuredClone(original),
          id: newId,
          reference: ref,
          position: { ...original.position, x: original.position.x + 12, z: original.position.z + 12 },
        });
      });
      set({ selection: { kind: 'instance', id: newId } });
    },

    removeSelection: () => {
      const { selection, project, readOnly } = get();
      if (!selection || !project || readOnly) return;
      if (selection.kind === 'instance') {
        if (selection.id === project.circuit.boardInstanceId) return;
        commit((p) => {
          p.circuit.instances = p.circuit.instances.filter((i) => i.id !== selection.id);
          p.circuit.wires = p.circuit.wires.filter((w) => w.from.instanceId !== selection.id && w.to.instanceId !== selection.id);
        });
      } else if (selection.kind === 'wire') {
        commit((p) => {
          p.circuit.wires = p.circuit.wires.filter((w) => w.id !== selection.id);
        });
      }
      set({ selection: null, pendingPin: null });
    },

    addWire: (from, to, color) => {
      const current = get().project;
      if (!current || get().readOnly) return false;
      if (from.instanceId === to.instanceId && from.pinId === to.pinId) return false;
      const duplicate = current.circuit.wires.some((wire) => {
        const a = `${wire.from.instanceId}:${wire.from.pinId}`;
        const b = `${wire.to.instanceId}:${wire.to.pinId}`;
        const x = `${from.instanceId}:${from.pinId}`;
        const y = `${to.instanceId}:${to.pinId}`;
        return (a === x && b === y) || (a === y && b === x);
      });
      if (duplicate) return false;
      const wire = {
        id: crypto.randomUUID(),
        from,
        to,
        color: color ?? nextColor(current),
      };
      commit((project) => {
        project.circuit.wires.push(wire);
      });
      set({ selection: { kind: 'wire', id: wire.id }, pendingPin: null });
      return true;
    },

    completeWire: (to) => {
      const { pendingPin, addWire } = get();
      if (!pendingPin) return false;
      const ok = addWire(pendingPin, to);
      if (!ok) set({ pendingPin: null });
      return ok;
    },

    undo: () => {
      const { undoStack, project, readOnly } = get();
      if (!project || readOnly) return;
      const previous = undoStack.at(-1);
      if (!previous) return;
      set({
        project: previous,
        undoStack: undoStack.slice(0, -1),
        redoStack: [...get().redoStack.slice(-39), project],
        dirty: get().dirty + 1,
        selection: null,
        pendingPin: null,
      });
    },

    redo: () => {
      const { redoStack, project, readOnly } = get();
      if (!project || readOnly) return;
      const next = redoStack.at(-1);
      if (!next) return;
      set({
        project: next,
        redoStack: redoStack.slice(0, -1),
        undoStack: [...get().undoStack.slice(-39), project],
        dirty: get().dirty + 1,
        selection: null,
        pendingPin: null,
      });
    },

    renameProject: (name) => {
      commit((project) => {
        project.name = name.slice(0, 120);
      });
    },

    updateFirmwareFile: (path, content) => {
      commit((project) => {
        const file = project.firmware.files.find((f) => f.path === path);
        if (file) file.content = content;
      });
    },

    addFirmwareFile: (path) => {
      const current = get().project;
      if (!current || get().readOnly) return;
      if (current.firmware.files.some((f) => f.path === path)) return;
      commit((project) => {
        project.firmware.files.push({ path, content: '' });
      });
    },

    removeFirmwareFile: (path) => {
      const current = get().project;
      if (!current || get().readOnly) return;
      if (current.firmware.entryFile === path || current.firmware.files.length <= 1) return;
      commit((project) => {
        project.firmware.files = project.firmware.files.filter((f) => f.path !== path);
      });
    },

    setEntryFile: (path) => {
      commit((project) => {
        if (project.firmware.files.some((f) => f.path === path && f.path.endsWith('.ino'))) project.firmware.entryFile = path;
      });
    },

    updateSimulation: (patch) => {
      commit((project) => {
        project.simulation = { ...project.simulation, ...patch };
      });
    },

    updateLayout: (patch) => {
      commit((project) => {
        project.layout = { ...project.layout, ...patch };
      });
    },

    // Preferências de visualização não alteram o documento elétrico nem o
    // firmware; persistir cada aba como uma nova versão criaria conflitos e
    // invalidaria compilações sem necessidade.
    updateSimulationLocal: (patch) => {
      const current = get().project;
      if (!current) return;
      set({ project: { ...current, simulation: { ...current.simulation, ...patch } } });
    },

    updateLayoutLocal: (patch) => {
      const current = get().project;
      if (!current) return;
      set({ project: { ...current, layout: { ...current.layout, ...patch } } });
    },
  };
});

/** Posição mundial do pino, com fallback nulo para pinos inexistentes. */
export function pinWorld(project: Project, ref: PinRef): Vec3 | null {
  const instance = project.circuit.instances.find((i) => i.id === ref.instanceId);
  if (!instance) return null;
  const part = getPart(instance.componentId);
  const pin = part?.pins.find((p) => p.id === ref.pinId);
  if (!pin) return null;
  return worldPinPosition(instance, pin);
}

export function instanceCenter(project: Project, id: string): Vec3 | null {
  const instance = project.circuit.instances.find((i) => i.id === id);
  return instance ? instance.position : null;
}

export function selectedNet(circuit: Circuit, selection: LabSelection): string | null {
  if (!selection) return null;
  if (selection.kind === 'pin') {
    return `${selection.instanceId}:${selection.pinId}`;
  }
  return null;
}
