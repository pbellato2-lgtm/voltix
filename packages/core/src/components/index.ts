import type { ComponentDef, ComponentCategory } from '../types.js';
import { BASIC_COMPONENTS } from './basic.js';
import { SENSOR_COMPONENTS } from './sensors.js';
import {
  FLAME_SENSOR,
  JOYSTICK,
  KEYPAD_4X4,
  RELAY_MODULE,
  SOIL_MOISTURE,
  TRAFFIC_LIGHT,
} from './devices.js';
import {
  COMMUNICATION_COMPONENTS,
  DISPLAY_COMPONENTS,
  LIGHTING_COMPONENTS,
  MOTOR_COMPONENTS,
  POWER_COMPONENTS,
  SOUND_COMPONENTS,
} from './modules.js';
import { BOARD_CATALOG } from '../boards/index.js';

export const COMPONENT_CATALOG: ComponentDef[] = [
  ...BASIC_COMPONENTS,
  ...SENSOR_COMPONENTS,
  ...DISPLAY_COMPONENTS,
  ...SOUND_COMPONENTS,
  ...LIGHTING_COMPONENTS,
  ...MOTOR_COMPONENTS,
  ...COMMUNICATION_COMPONENTS,
  ...POWER_COMPONENTS,
  RELAY_MODULE,
  FLAME_SENSOR,
  SOIL_MOISTURE,
  JOYSTICK,
  KEYPAD_4X4,
  TRAFFIC_LIGHT,
];

export const ALL_PARTS: ComponentDef[] = [...BOARD_CATALOG, ...COMPONENT_CATALOG];

const partMap = new Map(ALL_PARTS.map((c) => [c.id, c]));

export function getPart(id: string): ComponentDef | undefined {
  return partMap.get(id);
}

export function requirePart(id: string): ComponentDef {
  const part = partMap.get(id);
  if (!part) throw new Error(`Componente desconhecido: ${id}`);
  return part;
}

export const CATEGORY_LABELS: Record<ComponentCategory, string> = {
  boards: 'Placas',
  basic: 'Eletrônica básica',
  sensors: 'Sensores',
  sound: 'Som',
  displays: 'Displays',
  lighting: 'Iluminação',
  motors: 'Motores',
  communication: 'Comunicação',
  power: 'Alimentação',
  prototyping: 'Prototipagem',
};

export const CATALOG_CATEGORIES: ComponentCategory[] = [
  'basic',
  'sensors',
  'displays',
  'lighting',
  'motors',
  'sound',
  'communication',
  'power',
  'prototyping',
];

const REF_PREFIX: Record<string, string> = {
  boards: 'A',
  'prototyping': 'BB',
  resistor: 'R',
  'led-5mm': 'LED',
  'led-rgb': 'LED',
  'led-module': 'LED',
  'pushbutton-6mm': 'SW',
  'slide-switch-spdt': 'SW',
  'capacitor-100nf': 'C',
  'capacitor-10uf': 'C',
  'diode-1n4007': 'D',
  'diode-1n4148': 'D',
  'transistor-bc547': 'Q',
  'mosfet-irfz44n': 'Q',
  'potentiometer-10k': 'RV',
  'servo-sg90': 'SERVO',
  'servo-mg996r': 'SERVO',
  'lcd-1602': 'LCD',
  'lcd-2004': 'LCD',
  'oled-096-i2c': 'OLED',
  'oled-130-i2c': 'OLED',
  'hc-sr04': 'US',
  'dht11': 'DHT',
  'dht22': 'DHT',
  'seven-segment': 'SEG',
  'led-matrix-max7219': 'MATRIX',
  'tft-28-spi': 'TFT',
  'relay-module-5v': 'K',
  'pir-hc-sr501': 'PIR',
  'flame-sensor': 'FLAME',
  'soil-moisture': 'SOIL',
  'joystick-ky023': 'JOY',
  'keypad-4x4': 'KEY',
  'rotary-encoder': 'ENC',
  'stepper-28byj-48': 'M',
  'traffic-light-module': 'TL',
  'buzzer-active': 'BZ',
  'buzzer-passive': 'BZ',
  'hc-05': 'BT',
  'hc-06': 'BT',
  'hm-10': 'BT',
};

export function referencePrefixFor(componentId: string): string {
  return REF_PREFIX[componentId] ?? 'U';
}

export function nextReference(componentId: string, existing: string[]): string {
  const prefix = referencePrefixFor(componentId);
  const taken = new Set(existing);
  let n = 1;
  while (taken.has(`${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}

export function findPin(componentId: string, pinId: string) {
  return requirePart(componentId).pins.find((p) => p.id === pinId);
}

export function searchParts(query: string, category?: ComponentCategory): ComponentDef[] {
  const q = query.trim().toLowerCase();
  return ALL_PARTS.filter((part) => {
    if (category && part.category !== category) return false;
    if (!q) return true;
    const hay = `${part.name} ${part.manufacturer} ${part.model} ${part.tags.join(' ')} ${part.description}`.toLowerCase();
    return q.split(/\s+/).every((word) => hay.includes(word));
  });
}

export { BASIC_COMPONENTS, SENSOR_COMPONENTS, DISPLAY_COMPONENTS, SOUND_COMPONENTS, LIGHTING_COMPONENTS, MOTOR_COMPONENTS, COMMUNICATION_COMPONENTS, POWER_COMPONENTS };
