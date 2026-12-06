import type { ComponentDef } from '../types.js';
import { header, num, pin, select, supports, toggle } from './helpers.js';

const row = (
  defs: Array<[id: string, label: string, role: 'power' | 'ground' | 'io' | 'analog' | 'passive']>,
  startX: number,
  z: number,
  y: number,
) => header(defs, startX, z, y);

/* -------------------------------- relés -------------------------------- */

export const RELAY_MODULE: ComponentDef = {
  id: 'relay-module-5v',
  name: 'Módulo relé 5 V (1 canal)',
  category: 'basic',
  subcategory: 'Relés',
  manufacturer: 'Genérica',
  model: 'SRD-05VDC-SL-C com optoacoplador',
  description:
    'Módulo de relé de 5 V com optoacoplador, contato SPDT (COM, NO, NC) e opto-isolamento entre o sinal de controle e a carga. Contato típico de 10 A / 250 VAC.',
  tags: ['relé', 'relay', 'comutação', 'carga', 'isolamento'],
  dimensions: { width: 43, height: 19, depth: 27 },
  pins: [
    pin('IN', 'IN', 'io', { x: -15.24, y: 0, z: 13.5 }),
    pin('VCC', 'VCC', 'power', { x: -12.7, y: 0, z: 13.5 }),
    pin('GND', 'GND', 'ground', { x: -10.16, y: 0, z: 13.5 }),
    pin('COM', 'COM', 'passive', { x: 8.89, y: 0, z: -13.5 }),
    pin('NO', 'NO', 'passive', { x: 11.43, y: 0, z: -13.5 }),
    pin('NC', 'NC', 'passive', { x: 13.97, y: 0, z: -13.5 }),
  ],
  properties: [
    toggle('activeLow', 'Aciona em nível baixo', false, {
      help: 'Alguns módulos acionam o relé quando IN vai a LOW. Verifique o silk do seu módulo.',
    }),
  ],
  simulationModel: 'relay',
  support: supports({ behavioral: true }),
  electrical: { supplyVoltage: { min: 4.5, max: 5.5, nominal: 5 } },
  source: { geometry: 'procedural', license: 'VOLTIX original', reference: 'Datasheet SRD-05VDC-SL-C' },
  appearance: { bodyColor: '#1d4f9a', accentColor: '#2f6fe0', material: 'pcb' },
  engineeringNotes: [
    'IN é entrada de alta impedância: o módulo tem transistor/optoacoplador. O solver não soma a corrente da bobina ao pino do microcontrolador.',
    'COM–NO fecha quando o relé está energizado; COM–NC fecha quando está em repouso. O contato é modelado como chave ideal, sem bounce, arco ou tempo de comutação.',
    'Cargas indutivas reais exigem snubber/diodo e respeitam o limite do contato; o solver DC não avalia isolação, 250 VAC nem corrente de carga.',
  ],
};

/* ------------------------------- sensores ------------------------------- */

export const FLAME_SENSOR: ComponentDef = {
  id: 'flame-sensor',
  name: 'Sensor de chama infravermelho',
  category: 'sensors',
  subcategory: 'Chama',
  manufacturer: 'Genérica',
  model: 'Módulo LM393 + fotodiodo IR',
  description:
    'Sensor de chama com fotodiodo infravermelho, comparador LM393 e ajuste de sensibilidade. Saídas analógica e digital; detecta chama na faixa de 760–1100 nm.',
  tags: ['chama', 'fogo', 'infravermelho', 'lm393'],
  dimensions: { width: 32, height: 8, depth: 14 },
  pins: row(
    [
      ['VCC', 'VCC', 'power'],
      ['GND', 'GND', 'ground'],
      ['DO', 'DO', 'io'],
      ['AO', 'AO', 'analog'],
    ],
    -3.81,
    7,
    8,
  ),
  properties: [
    num('flameLevel', 'Intensidade da chama', 0, { unit: '%', min: 0, max: 100 }),
    num('threshold', 'Limiar do comparador', 40, { unit: '%', min: 1, max: 99 }),
    toggle('activeLow', 'DO ativo em nível baixo', false),
  ],
  simulationModel: 'flame',
  support: supports({ behavioral: true }),
  electrical: { supplyVoltage: { min: 3.3, max: 5.5, nominal: 5 } },
  source: { geometry: 'procedural', license: 'VOLTIX original', reference: 'Módulo sensor de chama LM393' },
  appearance: { bodyColor: '#1f4f8f', accentColor: '#c9c9c9', material: 'pcb' },
  engineeringNotes: [
    'AO entrega VCC × (1 − intensidade/100). A maioria dos módulos reais entrega tensão menor com mais chama; o comparador DO comuta no limiar configurado.',
    'A resposta é uma aproximação linear para fins didáticos; distância, ângulo e espectro da chama não são modelados.',
  ],
};

export const SOIL_MOISTURE: ComponentDef = {
  id: 'soil-moisture',
  name: 'Sensor de umidade do solo',
  category: 'sensors',
  subcategory: 'Umidade',
  manufacturer: 'Genérica',
  model: 'Módulo LM393 + sonda resistiva',
  description:
    'Sensor capacitivo/resistivo de umidade do solo com comparador LM393, sonda de dois eletrodos e saídas analógica e digital.',
  tags: ['solo', 'umidade', 'irrigação', 'lm393'],
  dimensions: { width: 32, height: 8, depth: 62 },
  pins: row(
    [
      ['VCC', 'VCC', 'power'],
      ['GND', 'GND', 'ground'],
      ['DO', 'DO', 'io'],
      ['AO', 'AO', 'analog'],
    ],
    -3.81,
    28,
    8,
  ),
  properties: [
    num('moisture', 'Umidade do solo', 40, { unit: '%', min: 0, max: 100 }),
    num('dryThreshold', 'Limiar de solo seco', 35, { unit: '%', min: 1, max: 99 }),
    toggle('activeLow', 'DO ativo em nível baixo', false),
  ],
  simulationModel: 'soil',
  support: supports({ behavioral: true }),
  electrical: { supplyVoltage: { min: 3.3, max: 5.5, nominal: 5 } },
  source: { geometry: 'procedural', license: 'VOLTIX original', reference: 'Módulo sensor de umidade do solo' },
  appearance: { bodyColor: '#1f4f8f', accentColor: '#2f8f5f', material: 'pcb' },
  engineeringNotes: [
    'AO entrega VCC × (1 − umidade/100); DO indica solo seco abaixo do limiar. A sonda é representada como parte do módulo.',
    'Sondas resistivas reais corroem com o uso contínuo; a simulação não modela eletrólise nem envelhecimento.',
  ],
};

/* ------------------------------- entradas ------------------------------- */

export const JOYSTICK: ComponentDef = {
  id: 'joystick-ky023',
  name: 'Joystick analógico KY-023',
  category: 'sensors',
  subcategory: 'Entrada',
  manufacturer: 'Genérica',
  model: 'KY-023 (dois potenciômetros + botão)',
  description:
    'Módulo joystick com dois potenciômetros de 10 kΩ nos eixos X/Y e botão momentâneo no eixo Z. Saídas analógicas e digitais.',
  tags: ['joystick', 'analógico', 'potenciômetro', 'entrada'],
  dimensions: { width: 32, height: 32, depth: 32 },
  pins: row(
    [
      ['GND', 'GND', 'ground'],
      ['VCC', 'VCC', 'power'],
      ['VRX', 'VRx', 'analog'],
      ['VRY', 'VRy', 'analog'],
      ['SW', 'SW', 'io'],
    ],
    -5.08,
    16,
    32,
  ),
  properties: [
    num('x', 'Eixo X', 50, { unit: '%', min: 0, max: 100, help: 'Cursor do potenciômetro: 0% = GND, 100% = VCC.' }),
    num('y', 'Eixo Y', 50, { unit: '%', min: 0, max: 100 }),
    toggle('pressed', 'Botão pressionado', false),
  ],
  simulationModel: 'joystick',
  support: supports({ behavioral: true }),
  electrical: { supplyVoltage: { min: 3.3, max: 5.5, nominal: 5 } },
  source: { geometry: 'procedural', license: 'VOLTIX original' },
  appearance: { bodyColor: '#1f4f8f', accentColor: '#1a1a1a', material: 'pcb' },
  engineeringNotes: [
    'Cada eixo é um divisor resistivo real entre VCC e GND; o ADC lê a tensão do cursor. O botão liga SW a GND e exige pull-up (interno ou externo).',
    'O repouso real raramente é exatamente 50% — os potenciômetros têm tolerância. O modelo usa o valor configurado.',
  ],
};

export const KEYPAD_4X4: ComponentDef = {
  id: 'keypad-4x4',
  name: 'Teclado matricial 4×4',
  category: 'sensors',
  subcategory: 'Entrada',
  manufacturer: 'Genérica',
  model: 'Teclado de membrana 4×4',
  description:
    'Teclado de membrana com 16 teclas (0–9, *, #, A–D) organizadas em matriz de 4 linhas por 4 colunas. Sem pull-ups internos.',
  tags: ['teclado', 'keypad', 'matriz', 'entrada'],
  dimensions: { width: 69, height: 2, depth: 76 },
  pins: row(
    [
      ['R1', 'R1', 'io'],
      ['R2', 'R2', 'io'],
      ['R3', 'R3', 'io'],
      ['R4', 'R4', 'io'],
      ['C1', 'C1', 'io'],
      ['C2', 'C2', 'io'],
      ['C3', 'C3', 'io'],
      ['C4', 'C4', 'io'],
    ],
    -8.89,
    38,
    2,
  ),
  properties: [],
  simulationModel: 'keypad',
  support: supports({ behavioral: true }),
  electrical: { supplyVoltage: { min: 3.3, max: 5.5, nominal: 5 } },
  source: { geometry: 'procedural', license: 'VOLTIX original' },
  appearance: { bodyColor: '#1b1b1b', accentColor: '#d8d8d2', material: 'plastic' },
  engineeringNotes: [
    'Cada tecla fecha exatamente uma linha com uma coluna. O firmware precisa varrer a matriz e usar pull-ups; o teclado não tem pull-ups internos.',
    'Use as teclas no inspetor durante a execução. Pressionar duas teclas ao mesmo tempo não é suportado pelo modelo.',
  ],
};

/* ------------------------------- atuadores ------------------------------ */

export const TRAFFIC_LIGHT: ComponentDef = {
  id: 'traffic-light-module',
  name: 'Módulo semáforo 3 LEDs',
  category: 'lighting',
  subcategory: 'Módulos',
  manufacturer: 'Genérica',
  model: 'Semáforo 5 V (cátodo comum)',
  description:
    'Módulo semáforo com LEDs vermelho, amarelo e verde e cátodo comum. Cada canal precisa de resistor limitador próprio.',
  tags: ['semáforo', 'led', 'módulo', 'trânsito'],
  dimensions: { width: 30, height: 20, depth: 66 },
  pins: row(
    [
      ['GND', 'GND (comum)', 'ground'],
      ['R', 'R', 'passive'],
      ['Y', 'Y', 'passive'],
      ['G', 'G', 'passive'],
    ],
    -3.81,
    33,
    20,
  ),
  properties: [
    num('nominalCurrent', 'Corrente por canal', 20, { unit: 'mA', min: 1, max: 40 }),
  ],
  simulationModel: 'traffic-light',
  support: supports({ behavioral: true }),
  electrical: { forwardVoltage: 2.0, nominalCurrentA: 0.02, polarity: { positive: 'R', negative: 'GND' }, maxVoltage: 5.5 },
  source: { geometry: 'procedural', license: 'VOLTIX original' },
  appearance: { bodyColor: '#1a1a1a', accentColor: '#d63b32', material: 'plastic' },
  engineeringNotes: [
    'Três LEDs independentes com cátodo comum. Ligue GND ao terra e cada canal ao seu resistor + pino.',
    'O brilho vem da corrente calculada por canal; não é uma animação de semáforo pronta.',
  ],
};

/* ------------------------------- decodificador -------------------------- */

export const TRAFFIC_LIGHT_HELPER = {
  labels: ['R', 'Y', 'G'] as const,
};

void select;
void toggle;
void num;
void pin;
