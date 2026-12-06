import type { ComponentDef, PinDef } from '../types.js';

/**
 * Protoboard 830 furos (padrão MB-102).
 *
 * Topologia adotada:
 * - 63 colunas × 10 linhas (a–e / f–j), passo 2,54 mm, canal central isolante.
 * - Cada coluna de 5 furos é um nó elétrico.
 * - Quatro trilhos de alimentação com 50 furos, divididos em grupos de 25.
 *   A divisão é conservadora: não inventa continuidade entre as metades.
 */
export const BREADBOARD_COLUMNS = 63;
export const BREADBOARD_ROWS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'] as const;
export const BREADBOARD_RAIL_HOLES = 50;
export const PITCH = 2.54;

const ROW_Z: Record<(typeof BREADBOARD_ROWS)[number], number> = {
  a: -12.7,
  b: -10.16,
  c: -7.62,
  d: -5.08,
  e: -2.54,
  f: 2.54,
  g: 5.08,
  h: 7.62,
  i: 10.16,
  j: 12.7,
};

export function breadboardColumnX(col: number): number {
  return (col - 32) * PITCH;
}

export function breadboardHolePosition(pinId: string): { x: number; z: number } | null {
  if (/^[a-j]\d{1,2}$/.test(pinId)) {
    const row = pinId[0] as (typeof BREADBOARD_ROWS)[number];
    const col = Number(pinId.slice(1));
    if (col < 1 || col > BREADBOARD_COLUMNS) return null;
    return { x: breadboardColumnX(col), z: ROW_Z[row] };
  }
  const rail = /^(TP|TN|BP|BN)(\d{1,2})$/.exec(pinId);
  if (rail) {
    const index = Number(rail[2]);
    if (index < 1 || index > BREADBOARD_RAIL_HOLES) return null;
    const x = (index - 25.5) * PITCH;
    const z = rail[1] === 'TP' ? -20.32 : rail[1] === 'TN' ? -17.78 : rail[1] === 'BP' ? 17.78 : 20.32;
    return { x, z };
  }
  return null;
}

function railPin(prefix: string, index: number, labelPrefix: string, role: 'power' | 'ground'): PinDef {
  const groupIndex = index <= 25 ? 1 : 2;
  const pos = breadboardHolePosition(`${prefix}${index}`)!;
  return {
    id: `${prefix}${index}`,
    label: `${labelPrefix}${index}`,
    role,
    anchor: { x: pos.x, y: 8.25, z: pos.z },
    netGroup: `bb:${prefix}-${groupIndex}`,
    group: 'rails',
    description:
      role === 'power'
        ? `Trilho positivo (${prefix.startsWith('T') ? 'superior' : 'inferior'}), grupo ${groupIndex}.`
        : `Trilho negativo (${prefix.startsWith('T') ? 'superior' : 'inferior'}), grupo ${groupIndex}.`,
  };
}

function buildPins(): PinDef[] {
  const pins: PinDef[] = [];
  for (const row of BREADBOARD_ROWS) {
    const isTop = row === 'a' || row === 'b' || row === 'c' || row === 'd' || row === 'e';
    const half = isTop ? 'top' : 'bottom';
    for (let col = 1; col <= BREADBOARD_COLUMNS; col++) {
      const pos = breadboardHolePosition(`${row}${col}`)!;
      pins.push({
        id: `${row}${col}`,
        label: `${row}${col}`,
        role: 'passive',
        anchor: { x: pos.x, y: 8.25, z: pos.z },
        netGroup: `bb:col-${col}-${half}`,
        group: half,
        description: `Coluna ${col}, linha ${row}. Nó compartilhado com os 5 furos da mesma coluna nesta metade.`,
      });
    }
  }
  for (let i = 1; i <= BREADBOARD_RAIL_HOLES; i++) {
    pins.push(railPin('TP', i, '+', 'power'));
    pins.push(railPin('TN', i, '−', 'ground'));
    pins.push(railPin('BP', i, '+', 'power'));
    pins.push(railPin('BN', i, '−', 'ground'));
  }
  return pins;
}

export const BREADBOARD_830: ComponentDef = {
  id: 'breadboard-830',
  name: 'Protoboard 830 furos',
  shortName: 'Protoboard',
  category: 'prototyping',
  subcategory: 'Protoboards',
  manufacturer: 'Genérica',
  model: 'MB-102',
  description:
    'Protoboard com 830 pontos de inserção, duas fileiras de alimentação e canal central. A topologia elétrica é modelada furo a furo, com trilhos divididos em grupos de 25.',
  tags: ['protoboard', 'prototipagem', '830', 'mb-102'],
  dimensions: { width: 165, height: 8.5, depth: 55 },
  pins: buildPins(),
  properties: [],
  simulationModel: 'none',
  support: {
    visual: true,
    logical: true,
    rules: true,
    behavioral: false,
    compile: false,
    execute: false,
  },
  source: {
    geometry: 'procedural',
    license: 'VOLTIX original (geometria procedural)',
    reference: 'Dimensões públicas do padrão MB-102',
  },
  appearance: { bodyColor: '#f2f2ee', accentColor: '#d8d8d2', material: 'plastic' },
  engineeringNotes: [
    'Cada coluna de cinco furos forma um nó elétrico; as metades superior e inferior são isoladas pelo canal central.',
    'Os quatro trilhos de alimentação foram modelados divididos em dois grupos de 25 furos. Em algumas réplicas os trilhos são contínuos: confirme a continuidade da sua placa antes de montar.',
    'Buracos estão no passo padrão de 2,54 mm e as âncoras dos pinos coincidem com a geometria renderizada.',
  ],
};

export function getBreadboardPinGroups(): Map<string, string[]> {
  const groups = new Map<string, string[]>();
  for (const pin of BREADBOARD_830.pins) {
    if (!pin.netGroup) continue;
    const list = groups.get(pin.netGroup) ?? [];
    list.push(pin.id);
    groups.set(pin.netGroup, list);
  }
  return groups;
}
