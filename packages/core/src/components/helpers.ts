import type { ComponentSupport, PinDef, PinRole, PropertyDef } from '../types.js';

export function pin(
  id: string,
  label: string,
  role: PinRole,
  anchor: { x: number; y?: number; z: number },
  extra: Partial<PinDef> = {},
): PinDef {
  return {
    id,
    label,
    role,
    anchor: { x: anchor.x, y: anchor.y ?? 0, z: anchor.z },
    ...extra,
  };
}

/** Header horizontal de 2,54 mm, ancorado no topo dos pinos. */
export function header(
  defs: Array<[id: string, label: string, role: PinRole, description?: string]>,
  startX: number,
  z: number,
  y: number,
  group = 'header',
  extraByPin: Record<string, Partial<PinDef>> = {},
): PinDef[] {
  return defs.map(([id, label, role, description], i) =>
    pin(id, label, role, { x: +(startX + i * 2.54).toFixed(2), y, z }, {
      group,
      description,
      ...(extraByPin[id] ?? {}),
    }),
  );
}

/** Header 2×N (ex.: módulos NRF24, ICSP). */
export function header2x(
  defs: Array<[id: string, label: string, role: PinRole, description?: string]>,
  startX: number,
  startZ: number,
  y: number,
  group = 'header2x',
): PinDef[] {
  return defs.map(([id, label, role, description], i) => {
    const row = i % 2;
    const col = Math.floor(i / 2);
    return pin(id, label, role, { x: +(startX + row * 2.54).toFixed(2), y, z: +(startZ + col * 2.54).toFixed(2) }, {
      group,
      description,
    });
  });
}

export function supports(overrides: Partial<ComponentSupport> = {}): ComponentSupport {
  return {
    visual: true,
    logical: true,
    rules: true,
    behavioral: false,
    compile: false,
    execute: false,
    ...overrides,
  };
}

export function num(
  id: string,
  label: string,
  def: number,
  opts: Partial<PropertyDef> = {},
): PropertyDef {
  return { id, label, type: 'number', default: def, ...opts };
}

export function select(
  id: string,
  label: string,
  def: string,
  options: Array<[string, string]>,
  opts: Partial<PropertyDef> = {},
): PropertyDef {
  return { id, label, type: 'select', default: def, options: options.map(([value, l]) => ({ value, label: l })), ...opts };
}

export function toggle(id: string, label: string, def: boolean, opts: Partial<PropertyDef> = {}): PropertyDef {
  return { id, label, type: 'boolean', default: def, ...opts };
}

export function text(id: string, label: string, def: string, opts: Partial<PropertyDef> = {}): PropertyDef {
  return { id, label, type: 'text', default: def, ...opts };
}
