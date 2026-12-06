import type { ComponentDef } from '../types.js';
import { BREADBOARD_830 } from './breadboard.js';
import { num, pin, select, supports, toggle } from './helpers.js';

export const LED_5MM: ComponentDef = {
  id: 'led-5mm',
  name: 'LED 5 mm',
  category: 'lighting',
  subcategory: 'LEDs',
  manufacturer: 'Genérica',
  model: 'LED THT 5 mm difuso',
  description:
    'Diodo emissor de luz de 5 mm, passo de 2,54 mm, ânodo no pino longo. Tensão direta típica de 2,0 V e corrente nominal de 20 mA; requer resistor limitador em série.',
  tags: ['led', 'luz', '5mm', 'tht'],
  dimensions: { width: 5, height: 8.6, depth: 5 },
  pins: [pin('A', 'A (ânodo)', 'passive', { x: -1.27, y: 0, z: 0 }, { voltageMax: 5.5 }), pin('K', 'K (cátodo)', 'passive', { x: 1.27, y: 0, z: 0 })],
  properties: [
    select('color', 'Cor do LED', 'red', [
      ['red', 'Vermelho'],
      ['green', 'Verde'],
      ['blue', 'Azul'],
      ['yellow', 'Amarelo'],
      ['white', 'Branco'],
      ['orange', 'Laranja'],
    ]),
    num('forwardVoltage', 'Tensão direta', 2.0, { unit: 'V', min: 1.5, max: 3.6, help: 'Varia com a cor: vermelho ≈ 1,8–2,2 V; azul/branco ≈ 3,0–3,3 V.' }),
    num('nominalCurrent', 'Corrente nominal', 20, { unit: 'mA', min: 1, max: 60 }),
    num('intensity', 'Brilho relativo', 1, { unit: '×', min: 0.1, max: 2, help: 'Escala visual do brilho; não altera a corrente elétrica.' }),
  ],
  simulationModel: 'led',
  support: supports({ behavioral: true, rules: true }),
  electrical: { forwardVoltage: 2.0, nominalCurrentA: 0.02, polarity: { positive: 'A', negative: 'K' }, maxVoltage: 5.5 },
  source: { geometry: 'procedural', license: 'VOLTIX original', reference: 'Dimensões públicas de LED THT 5 mm' },
  appearance: { bodyColor: '#d63b32', material: 'glass' },
  engineeringNotes: [
    'O ânodo é o terminal longo; o lado achatado da lente marca o cátodo.',
    'O brilho é calculado a partir do estado elétrico do nó; não é uma animação independente.',
  ],
};

export const RESISTOR: ComponentDef = {
  id: 'resistor',
  name: 'Resistor 1/4 W',
  category: 'basic',
  subcategory: 'Resistores',
  manufacturer: 'Genérica',
  model: 'Resistor de filme metálico THT',
  description:
    'Resistor axial de filme metálico, corpo de 6,3 × 2,3 mm e potência de 1/4 W. Valor configurável, com código de cores de 4 faixas no modelo 3D.',
  tags: ['resistor', 'passivo', 'limitador'],
  dimensions: { width: 6.3, height: 2.3, depth: 2.3 },
  pins: [pin('1', 'Pino 1', 'passive', { x: -7.62, y: 0, z: 0 }), pin('2', 'Pino 2', 'passive', { x: 7.62, y: 0, z: 0 })],
  properties: [
    num('resistance', 'Resistência', 220, { unit: 'Ω', min: 0.1, max: 1e7 }),
    num('powerRating', 'Potência máxima', 0.25, { unit: 'W', min: 0.0625, max: 5 }),
  ],
  simulationModel: 'resistor',
  support: supports({ behavioral: true }),
  source: { geometry: 'procedural', license: 'VOLTIX original', reference: 'Cotas padrão de resistor axial 1/4 W' },
  appearance: { bodyColor: '#d9c7a3', material: 'ceramic' },
  engineeringNotes: [
    'As faixas coloridas são geradas a partir do valor E12 mais próximo; o valor elétrico usado na simulação é exatamente o configurado.',
  ],
};

export const PUSH_BUTTON: ComponentDef = {
  id: 'pushbutton-6mm',
  name: 'Botão tátil 6 mm',
  category: 'basic',
  subcategory: 'Botões e chaves',
  manufacturer: 'Genérica',
  model: 'Tact switch THT 6×6 mm',
  description:
    'Chave tátil de contato momentâneo, quatro pinos, corpo de 6 × 6 mm. Os pinos de um mesmo lado estão ligados internamente; pressionar conecta os dois lados.',
  tags: ['botão', 'tact', 'entrada', 'pull-up'],
  dimensions: { width: 6, height: 5, depth: 6 },
  pins: [
    pin('1', '1', 'passive', { x: -3.25, y: 0, z: -2.5 }),
    pin('2', '2', 'passive', { x: -3.25, y: 0, z: 2.5 }),
    pin('3', '3', 'passive', { x: 3.25, y: 0, z: -2.5 }),
    pin('4', '4', 'passive', { x: 3.25, y: 0, z: 2.5 }),
  ],
  properties: [
    toggle('pressed', 'Pressionado (teste)', false, { help: 'Use o botão 3D ou o inspetor para pressionar durante a simulação.' }),
  ],
  internalConnections: [
    ['1', '2'],
    ['3', '4'],
  ],
  simulationModel: 'pushbutton',
  support: supports({ behavioral: true }),
  source: { geometry: 'procedural', license: 'VOLTIX original', reference: 'Datasheet de tact switch 6×6 mm' },
  appearance: { bodyColor: '#2b2b2b', accentColor: '#c9c9c9', material: 'plastic' },
  engineeringNotes: [
    'Pinos 1–2 e 3–4 são conectados internamente. Ao pressionar, 1/2 liga-se a 3/4.',
    'Para usar como entrada com pull-up interno, ligue um lado ao pino digital e o outro ao GND.',
    'O runtime aplica a transição de forma limpa (sem bouncing elétrico). Debounce, se necessário, deve ser feito no firmware.',
  ],
};

export const POTENTIOMETER: ComponentDef = {
  id: 'potentiometer-10k',
  name: 'Potenciômetro 10 kΩ',
  category: 'basic',
  subcategory: 'Resistores variáveis',
  manufacturer: 'Genérica',
  model: 'RV09 / trimpot linear',
  description: 'Resistor variável linear de 10 kΩ com três terminais: extremidades e cursor.',
  tags: ['potenciômetro', 'analógico', 'divisor'],
  dimensions: { width: 9.5, height: 5, depth: 9.5 },
  pins: [
    pin('1', '1 (fim A)', 'passive', { x: -2.54, y: 0, z: 4.75 }),
    pin('2', '2 (cursor)', 'passive', { x: 0, y: 0, z: 4.75 }),
    pin('3', '3 (fim B)', 'passive', { x: 2.54, y: 0, z: 4.75 }),
  ],
  properties: [
    num('resistance', 'Resistência total', 10000, { unit: 'Ω', min: 100, max: 1e6 }),
    num('position', 'Posição do cursor', 50, { unit: '%', min: 0, max: 100 }),
  ],
  simulationModel: 'potentiometer',
  support: supports({ behavioral: true }),
  source: { geometry: 'procedural', license: 'VOLTIX original' },
  appearance: { bodyColor: '#1f3f75', accentColor: '#d6d6d6', material: 'plastic' },
};

export const CERAMIC_CAPACITOR: ComponentDef = {
  id: 'capacitor-100nf',
  name: 'Capacitor cerâmico 100 nF',
  category: 'basic',
  subcategory: 'Capacitores',
  manufacturer: 'Genérica',
  model: 'Disco cerâmico',
  description: 'Capacitor cerâmico de desacoplamento, passo 5,08 mm. Sem polaridade.',
  tags: ['capacitor', 'cerâmico', 'desacoplamento'],
  dimensions: { width: 5.08, height: 7, depth: 2.5 },
  pins: [pin('1', 'Pino 1', 'passive', { x: -2.54, y: 0, z: 0 }), pin('2', 'Pino 2', 'passive', { x: 2.54, y: 0, z: 0 })],
  properties: [num('capacitance', 'Capacitância', 100, { unit: 'nF', min: 0.001, max: 1e6 })],
  simulationModel: 'none',
  support: supports(),
  source: { geometry: 'procedural', license: 'VOLTIX original' },
  appearance: { bodyColor: '#b06a2c', material: 'ceramic' },
  engineeringNotes: ['Modelo lógico/rede apenas: capacitância e transitórios ainda não são simulados.'],
};

export const ELECTROLYTIC_CAPACITOR: ComponentDef = {
  id: 'capacitor-10uf',
  name: 'Capacitor eletrolítico 10 µF',
  category: 'basic',
  subcategory: 'Capacitores',
  manufacturer: 'Genérica',
  model: 'Radial 16 V',
  description: 'Capacitor eletrolítico polarizado de 10 µF / 16 V, passo 2,54 mm.',
  tags: ['capacitor', 'eletrolítico', 'polarizado'],
  dimensions: { width: 5, height: 11, depth: 5 },
  pins: [pin('+', '+', 'passive', { x: -1.27, y: 0, z: 0 }), pin('-', '−', 'passive', { x: 1.27, y: 0, z: 0 })],
  properties: [num('capacitance', 'Capacitância', 10, { unit: 'µF', min: 0.1, max: 10000 }), num('voltage', 'Tensão máxima', 16, { unit: 'V', min: 6.3, max: 450 })],
  simulationModel: 'none',
  support: supports(),
  electrical: { polarity: { positive: '+', negative: '-' }, maxVoltage: 16 },
  source: { geometry: 'procedural', license: 'VOLTIX original' },
  appearance: { bodyColor: '#1f2f55', material: 'metal' },
  engineeringNotes: ['Polaridade verificada nas regras. Transitórios não são simulados nesta versão.'],
};

export const DIODE_1N4007: ComponentDef = {
  id: 'diode-1n4007',
  name: 'Diodo retificador 1N4007',
  category: 'basic',
  subcategory: 'Diodos',
  manufacturer: 'Genérica',
  model: '1N4007',
  description: 'Diodo retificador de 1 A / 1000 V em encapsulamento DO-41. A faixa prateada indica o cátodo.',
  tags: ['diodo', 'retificador', '1n4007'],
  dimensions: { width: 5.2, height: 2.6, depth: 2.6 },
  pins: [pin('A', 'A (ânodo)', 'passive', { x: -7.62, y: 0, z: 0 }), pin('K', 'K (cátodo)', 'passive', { x: 7.62, y: 0, z: 0 })],
  properties: [],
  simulationModel: 'none',
  support: supports(),
  electrical: { forwardVoltage: 0.7, nominalCurrentA: 1, polarity: { positive: 'A', negative: 'K' } },
  source: { geometry: 'procedural', license: 'VOLTIX original', reference: 'Datasheet 1N4007' },
  appearance: { bodyColor: '#1c1c1c', material: 'plastic' },
};

export const DIODE_1N4148: ComponentDef = {
  id: 'diode-1n4148',
  name: 'Diodo de sinal 1N4148',
  category: 'basic',
  subcategory: 'Diodos',
  manufacturer: 'Genérica',
  model: '1N4148',
  description: 'Diodo rápido de sinal, 100 V / 200 mA, encapsulamento DO-35.',
  tags: ['diodo', 'sinal', '1n4148'],
  dimensions: { width: 4.5, height: 1.8, depth: 1.8 },
  pins: [pin('A', 'A (ânodo)', 'passive', { x: -7.62, y: 0, z: 0 }), pin('K', 'K (cátodo)', 'passive', { x: 7.62, y: 0, z: 0 })],
  properties: [],
  simulationModel: 'none',
  support: supports(),
  electrical: { forwardVoltage: 0.7, nominalCurrentA: 0.2, polarity: { positive: 'A', negative: 'K' } },
  source: { geometry: 'procedural', license: 'VOLTIX original', reference: 'Datasheet 1N4148' },
  appearance: { bodyColor: '#e08a2e', material: 'glass' },
};

export const TRANSISTOR_BC547: ComponentDef = {
  id: 'transistor-bc547',
  name: 'Transistor NPN BC547',
  category: 'basic',
  subcategory: 'Transistores',
  manufacturer: 'Genérica',
  model: 'BC547',
  description: 'Transistor bipolar NPN de sinal, encapsulamento TO-92. Base no pino central.',
  tags: ['transistor', 'npn', 'bc547'],
  dimensions: { width: 5, height: 5, depth: 4 },
  pins: [
    pin('C', 'C (coletor)', 'passive', { x: -1.27, y: 0, z: 2 }),
    pin('B', 'B (base)', 'passive', { x: 0, y: 0, z: 2 }),
    pin('E', 'E (emissor)', 'passive', { x: 1.27, y: 0, z: 2 }),
  ],
  properties: [],
  simulationModel: 'none',
  support: supports(),
  source: { geometry: 'procedural', license: 'VOLTIX original', reference: 'Datasheet BC547 (pinagem C-B-E)' },
  appearance: { bodyColor: '#1a1a1a', material: 'plastic' },
  engineeringNotes: ['Modelo lógico apenas. Comportamento de chave/amplificação ainda não é simulado.'],
};

export const MOSFET_IRFZ44N: ComponentDef = {
  id: 'mosfet-irfz44n',
  name: 'MOSFET N IRFZ44N',
  category: 'basic',
  subcategory: 'Transistores',
  manufacturer: 'Infineon',
  model: 'IRFZ44N',
  description: 'MOSFET de potência em TO-220, 55 V / 49 A, usado para acionar cargas com PWM.',
  tags: ['mosfet', 'potência', 'to-220'],
  dimensions: { width: 10, height: 15, depth: 4.5 },
  pins: [
    pin('G', 'Gate', 'passive', { x: -2.54, y: 0, z: 0 }),
    pin('D', 'Drain', 'passive', { x: 0, y: 0, z: 0 }),
    pin('S', 'Source', 'passive', { x: 2.54, y: 0, z: 0 }),
  ],
  properties: [],
  simulationModel: 'none',
  support: supports(),
  source: { geometry: 'procedural', license: 'VOLTIX original', reference: 'Datasheet IRFZ44N' },
  appearance: { bodyColor: '#1a1a1a', accentColor: '#b8b8b8', material: 'plastic' },
  engineeringNotes: ['Sem modelo de chaveamento nesta versão. Não use o laboratório para validar dissipação térmica.'],
};

export const SLIDE_SWITCH: ComponentDef = {
  id: 'slide-switch-spdt',
  name: 'Chave deslizante SPDT',
  category: 'basic',
  subcategory: 'Botões e chaves',
  manufacturer: 'Genérica',
  model: 'SS-12D00',
  description: 'Chave deslizante de uma via e duas posições, três terminais.',
  tags: ['chave', 'spdt', 'deslizante'],
  dimensions: { width: 8, height: 4, depth: 3.5 },
  pins: [
    pin('1', '1', 'passive', { x: -2.54, y: 0, z: 0 }),
    pin('2', '2 (COM)', 'passive', { x: 0, y: 0, z: 0 }),
    pin('3', '3', 'passive', { x: 2.54, y: 0, z: 0 }),
  ],
  properties: [select('position', 'Posição', '1', [['1', '1–COM'], ['2', 'COM–3']])],
  simulationModel: 'none',
  support: supports(),
  source: { geometry: 'procedural', license: 'VOLTIX original' },
  appearance: { bodyColor: '#c0c0c0', accentColor: '#1a1a1a', material: 'plastic' },
};

export const BASIC_COMPONENTS: ComponentDef[] = [
  BREADBOARD_830,
  LED_5MM,
  RESISTOR,
  PUSH_BUTTON,
  POTENTIOMETER,
  CERAMIC_CAPACITOR,
  ELECTROLYTIC_CAPACITOR,
  DIODE_1N4007,
  DIODE_1N4148,
  TRANSISTOR_BC547,
  MOSFET_IRFZ44N,
  SLIDE_SWITCH,
];
