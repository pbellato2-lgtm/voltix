import type { ComponentDef } from '../types.js';
import { header, num, pin, select, supports, toggle } from './helpers.js';

const modulePins = (
  defs: Array<[id: string, label: string, role: 'power' | 'ground' | 'io' | 'analog' | 'passive']>,
  width: number,
  z: number,
  y: number,
) => header(defs, -((defs.length - 1) * 2.54) / 2, z, y);

export const HC_SR04: ComponentDef = {
  id: 'hc-sr04',
  name: 'Sensor ultrassônico HC-SR04',
  category: 'sensors',
  subcategory: 'Distância',
  manufacturer: 'Genérica',
  model: 'HC-SR04',
  description:
    'Sensor de distância por ultrassom, alcance de 2 cm a 4 m, dois transdutores de 40 kHz. Trigger recebe pulso de 10 µs; Echo devolve pulso proporcional ao tempo de voo.',
  tags: ['ultrassom', 'distância', 'hc-sr04'],
  dimensions: { width: 45, height: 15, depth: 20 },
  pins: [
    ...header(
      [
        ['VCC', 'VCC', 'power'],
        ['TRIG', 'TRIG', 'io'],
        ['ECHO', 'ECHO', 'io'],
        ['GND', 'GND', 'ground'],
      ],
      -3.81,
      10,
      13,
    ),
  ],
  properties: [
    num('distanceCm', 'Distância do obstáculo', 35, { unit: 'cm', min: 2, max: 400, help: 'Distância física simulada entre o sensor e o obstáculo.' }),
    num('rangeMinCm', 'Alcance mínimo', 2, { unit: 'cm', min: 1, max: 20 }),
    num('rangeMaxCm', 'Alcance máximo', 400, { unit: 'cm', min: 50, max: 500 }),
  ],
  simulationModel: 'hcsr04',
  support: supports({ behavioral: true }),
  electrical: { supplyVoltage: { min: 4.5, max: 5.5, nominal: 5 } },
  source: { geometry: 'procedural', license: 'VOLTIX original', reference: 'Datasheet HC-SR04' },
  appearance: { bodyColor: '#1d5b8f', accentColor: '#c9c9c9', material: 'pcb' },
  engineeringNotes: [
    'O modelo gera o pulso de Echo a partir da distância configurada e da velocidade do som (343 m/s a 20 °C).',
    'O sensor real não é tolerante a 3,3 V no Echo em todas as variantes quando alimentado com 5 V; verifique o módulo físico.',
  ],
};

export const DHT11: ComponentDef = {
  id: 'dht11',
  name: 'Sensor de temperatura e umidade DHT11',
  category: 'sensors',
  subcategory: 'Temperatura e umidade',
  manufacturer: 'Aosong',
  model: 'DHT11',
  description: 'Sensor digital de temperatura (0–50 °C, ±2 °C) e umidade (20–90% RH, ±5% RH) com protocolo one-wire proprietário.',
  tags: ['temperatura', 'umidade', 'dht11'],
  dimensions: { width: 15.5, height: 5.5, depth: 12 },
  pins: [
    optionPin('1', 'VCC', 'power', -2.54),
    optionPin('2', 'DATA', 'io', 0),
    optionPin('3', 'GND', 'ground', 2.54),
  ],
  properties: [
    num('temperatureC', 'Temperatura', 24, { unit: '°C', min: 0, max: 50 }),
    num('humidity', 'Umidade relativa', 55, { unit: '%', min: 20, max: 90 }),
  ],
  simulationModel: 'none',
  support: supports(),
  electrical: { supplyVoltage: { min: 3.3, max: 5.5, nominal: 5 } },
  source: { geometry: 'procedural', license: 'VOLTIX original', reference: 'Datasheet DHT11' },
  appearance: { bodyColor: '#2b6fa8', material: 'plastic' },
  engineeringNotes: ['Protocolo one-wire do DHT11 ainda não é emulado. Componente disponível para montagem e netlist.'],
};

export const DHT22: ComponentDef = {
  id: 'dht22',
  name: 'Sensor de temperatura e umidade DHT22',
  category: 'sensors',
  subcategory: 'Temperatura e umidade',
  manufacturer: 'Aosong',
  model: 'AM2302',
  description: 'Sensor digital de temperatura (−40–80 °C) e umidade (0–100% RH) com maior precisão que o DHT11.',
  tags: ['temperatura', 'umidade', 'dht22', 'am2302'],
  dimensions: { width: 15.1, height: 7, depth: 25 },
  pins: [
    optionPin('1', 'VCC', 'power', -2.54),
    optionPin('2', 'DATA', 'io', 0),
    optionPin('3', 'GND', 'ground', 2.54),
  ],
  properties: [
    num('temperatureC', 'Temperatura', 23, { unit: '°C', min: -40, max: 80 }),
    num('humidity', 'Umidade relativa', 50, { unit: '%', min: 0, max: 100 }),
  ],
  simulationModel: 'none',
  support: supports(),
  electrical: { supplyVoltage: { min: 3.3, max: 6, nominal: 5 } },
  source: { geometry: 'procedural', license: 'VOLTIX original', reference: 'Datasheet AM2302' },
  appearance: { bodyColor: '#e5e5e0', material: 'plastic' },
  engineeringNotes: ['Protocolo one-wire do AM2302 ainda não é emulado.'],
};

export const BMP280: ComponentDef = {
  id: 'bmp280',
  name: 'Sensor de pressão BMP280 (I²C)',
  category: 'sensors',
  subcategory: 'Pressão',
  manufacturer: 'Bosch',
  model: 'BMP280',
  description: 'Sensor barométrico digital de 300–1100 hPa, interface I²C/SPI. Módulo de breakout com regulador de 3,3 V.',
  tags: ['pressão', 'barômetro', 'i2c'],
  dimensions: { width: 15.5, height: 4, depth: 10.7 },
  pins: modulePins(
    [
      ['VCC', 'VCC', 'power'],
      ['GND', 'GND', 'ground'],
      ['SCL', 'SCL', 'io'],
      ['SDA', 'SDA', 'io'],
    ],
    15.5,
    5.35,
    4,
  ),
  properties: [],
  simulationModel: 'none',
  support: supports(),
  electrical: { supplyVoltage: { min: 3.3, max: 5.5, nominal: 3.3 } },
  source: { geometry: 'procedural', license: 'VOLTIX original', reference: 'Datasheet BMP280' },
  appearance: { bodyColor: '#1b4a8a', material: 'pcb' },
};

export const BME280: ComponentDef = {
  id: 'bme280',
  name: 'Sensor ambiental BME280 (I²C)',
  category: 'sensors',
  subcategory: 'Temperatura, umidade e pressão',
  manufacturer: 'Bosch',
  model: 'BME280',
  description: 'Combina temperatura, umidade e pressão em um único sensor I²C/SPI. Módulo de breakout com regulador.',
  tags: ['temperatura', 'umidade', 'pressão', 'i2c'],
  dimensions: { width: 15.5, height: 4, depth: 10.7 },
  pins: modulePins(
    [
      ['VCC', 'VCC', 'power'],
      ['GND', 'GND', 'ground'],
      ['SCL', 'SCL', 'io'],
      ['SDA', 'SDA', 'io'],
    ],
    15.5,
    5.35,
    4,
  ),
  properties: [
    num('temperatureC', 'Temperatura', 24, { unit: '°C', min: -40, max: 85 }),
    num('humidity', 'Umidade relativa', 55, { unit: '%', min: 0, max: 100 }),
    num('pressureHpa', 'Pressão', 1013, { unit: 'hPa', min: 300, max: 1100 }),
  ],
  simulationModel: 'none',
  support: supports(),
  electrical: { supplyVoltage: { min: 3.3, max: 5.5, nominal: 3.3 } },
  source: { geometry: 'procedural', license: 'VOLTIX original', reference: 'Datasheet BME280' },
  appearance: { bodyColor: '#1b4a8a', material: 'pcb' },
};

export const MPU6050: ComponentDef = {
  id: 'mpu6050',
  name: 'Acelerômetro e giroscópio MPU6050',
  category: 'sensors',
  subcategory: 'Movimento',
  manufacturer: 'TDK InvenSense',
  model: 'MPU-6050 (módulo GY-521)',
  description: 'IMU de 6 eixos com acelerômetro e giroscópio, interface I²C, módulo GY-521 com regulador de 3,3 V.',
  tags: ['imu', 'acelerômetro', 'giroscópio', 'i2c'],
  dimensions: { width: 21, height: 4, depth: 16 },
  pins: [
    ...header(
      [
        ['VCC', 'VCC', 'power'],
        ['GND', 'GND', 'ground'],
        ['SCL', 'SCL', 'io'],
        ['SDA', 'SDA', 'io'],
        ['XDA', 'XDA', 'io'],
        ['XCL', 'XCL', 'io'],
        ['AD0', 'AD0', 'io'],
        ['INT', 'INT', 'io'],
      ],
      -8.89,
      8,
      4,
    ),
  ],
  properties: [],
  simulationModel: 'none',
  support: supports(),
  electrical: { supplyVoltage: { min: 3.3, max: 5.5, nominal: 5 } },
  source: { geometry: 'procedural', license: 'VOLTIX original', reference: 'Datasheet MPU-6050 / GY-521' },
  appearance: { bodyColor: '#1f3f8a', material: 'pcb' },
  engineeringNotes: ['Barramento I²C e dados inerciais ainda não simulados.'],
};

export const LDR: ComponentDef = {
  id: 'ldr',
  name: 'Fotoresistor LDR',
  category: 'sensors',
  subcategory: 'Luz',
  manufacturer: 'Genérica',
  model: 'GL5528',
  description: 'Resistor dependente de luz, aproximadamente 8–20 kΩ com 10 lux e 1 MΩ no escuro. Usado em divisor com resistor fixo.',
  tags: ['luz', 'ldr', 'fotoresistor', 'analógico'],
  dimensions: { width: 5, height: 4, depth: 4 },
  pins: [pin('1', 'Pino 1', 'passive', { x: -2.54, y: 0, z: 0 }), pin('2', 'Pino 2', 'passive', { x: 2.54, y: 0, z: 0 })],
  properties: [num('lux', 'Iluminância', 100, { unit: 'lux', min: 0.1, max: 10000 })],
  simulationModel: 'ldr',
  support: supports({ behavioral: true }),
  source: { geometry: 'procedural', license: 'VOLTIX original', reference: 'Datasheet GL5528' },
  appearance: { bodyColor: '#e8d9b5', material: 'ceramic' },
  engineeringNotes: ['A resistência é calculada em função da iluminância e pode alimentar o ADC do microcontrolador quando ligada em divisor.'],
};

export const PIR: ComponentDef = {
  id: 'pir-hc-sr501',
  name: 'Sensor de presença PIR HC-SR501',
  category: 'sensors',
  subcategory: 'Movimento',
  manufacturer: 'Genérica',
  model: 'HC-SR501',
  description: 'Sensor infravermelho passivo com detecção de movimento, saída digital e ajustes de sensibilidade e tempo de retenção.',
  tags: ['pir', 'presença', 'movimento'],
  dimensions: { width: 32, height: 27, depth: 24 },
  pins: [
    ...header(
      [
        ['VCC', 'VCC', 'power'],
        ['OUT', 'OUT', 'io'],
        ['GND', 'GND', 'ground'],
      ],
      -2.54,
      13,
      25,
    ),
  ],
  properties: [
    toggle('motion', 'Movimento detectado', false),
    num('retriggerMs', 'Tempo de retenção', 2000, { unit: 'ms', min: 200, max: 200000 }),
    num('outputHigh', 'Tensão de saída alta', 3.3, { unit: 'V', min: 1.8, max: 5 }),
  ],
  simulationModel: 'pir',
  support: supports({ behavioral: true }),
  electrical: { supplyVoltage: { min: 4.5, max: 20, nominal: 5 } },
  source: { geometry: 'procedural', license: 'VOLTIX original', reference: 'Datasheet HC-SR501' },
  appearance: { bodyColor: '#e5e5dd', accentColor: '#e8d9b5', material: 'plastic' },
  engineeringNotes: [
    'A saída é dirigida pelo modelo: movimento detectado mantém OUT alto durante o tempo de retenção, respeitando a alimentação real do módulo.',
    'O HC-SR501 real tem saída de 3,3 V e requer ~1 minuto de aquecimento; o modelo parte pronto e não simula o aquecimento.',
  ],
};

export const MQ2: ComponentDef = {
  id: 'mq-2',
  name: 'Sensor de gás e fumaça MQ-2',
  category: 'sensors',
  subcategory: 'Gás',
  manufacturer: 'Genérica',
  model: 'MQ-2',
  description: 'Sensor de gás/fumaça com aquecimento interno e saídas analógica e digital. Requer aquecimento de pré-uso no módulo real.',
  tags: ['gás', 'fumaça', 'mq-2', 'analógico'],
  dimensions: { width: 32, height: 22, depth: 20 },
  pins: [
    ...header(
      [
        ['VCC', 'VCC', 'power'],
        ['GND', 'GND', 'ground'],
        ['DO', 'DO', 'io'],
        ['AO', 'AO', 'analog'],
      ],
      -3.81,
      10,
      22,
    ),
  ],
  properties: [num('smokePpm', 'Concentração', 50, { unit: 'ppm', min: 0, max: 10000 })],
  simulationModel: 'none',
  support: supports(),
  electrical: { supplyVoltage: { min: 4.9, max: 5.1, nominal: 5 } },
  source: { geometry: 'procedural', license: 'VOLTIX original', reference: 'Datasheet MQ-2' },
  appearance: { bodyColor: '#2f4f6f', accentColor: '#7a6b58', material: 'pcb' },
  engineeringNotes: ['O sensor consome cerca de 150 mA no aquecimento; a simulação elétrica atual não modela esta carga.'],
};

export const DS18B20: ComponentDef = {
  id: 'ds18b20',
  name: 'Sensor de temperatura DS18B20',
  category: 'sensors',
  subcategory: 'Temperatura',
  manufacturer: 'Analog Devices',
  model: 'DS18B20 (TO-92)',
  description: 'Sensor digital de temperatura −55–125 °C com barramento 1-Wire, precisão de ±0,5 °C. Versão TO-92.',
  tags: ['temperatura', '1-wire', 'ds18b20'],
  dimensions: { width: 5, height: 5, depth: 4 },
  pins: [
    optionPin('1', 'GND', 'ground', -1.27),
    optionPin('2', 'DQ', 'io', 0),
    optionPin('3', 'VDD', 'power', 1.27),
  ],
  properties: [num('temperatureC', 'Temperatura', 24, { unit: '°C', min: -55, max: 125 })],
  simulationModel: 'none',
  support: supports(),
  electrical: { supplyVoltage: { min: 3, max: 5.5, nominal: 5 } },
  source: { geometry: 'procedural', license: 'VOLTIX original', reference: 'Datasheet DS18B20' },
  appearance: { bodyColor: '#1a1a1a', material: 'plastic' },
  engineeringNotes: ['Barramento 1-Wire ainda não emulado.'],
};

export const RAIN_SENSOR: ComponentDef = {
  id: 'rain-sensor',
  name: 'Sensor de chuva',
  category: 'sensors',
  subcategory: 'Umidade',
  manufacturer: 'Genérica',
  model: 'Módulo LM393 + placa sensora',
  description: 'Sensor de chuva com placa condutiva e comparador LM393, saídas analógica e digital ajustável por trimpot.',
  tags: ['chuva', 'umidade', 'analógico'],
  dimensions: { width: 30, height: 12, depth: 15 },
  pins: modulePins(
    [
      ['VCC', 'VCC', 'power'],
      ['GND', 'GND', 'ground'],
      ['DO', 'DO', 'io'],
      ['AO', 'AO', 'analog'],
    ],
    30,
    7.5,
    12,
  ),
  properties: [num('wetness', 'Umidade da placa', 30, { unit: '%', min: 0, max: 100 })],
  simulationModel: 'none',
  support: supports(),
  electrical: { supplyVoltage: { min: 3.3, max: 5.5, nominal: 5 } },
  source: { geometry: 'procedural', license: 'VOLTIX original' },
  appearance: { bodyColor: '#1f4f8f', material: 'pcb' },
  engineeringNotes: ['A placa sensora externa não está modelada como peça separada.'],
};

export const IR_OBSTACLE: ComponentDef = {
  id: 'ir-obstacle',
  name: 'Sensor infravermelho de obstáculo',
  category: 'sensors',
  subcategory: 'Distância',
  manufacturer: 'Genérica',
  model: 'FC-51',
  description: 'Sensor reflexivo infravermelho com detecção ajustável de 2–30 cm e saída digital.',
  tags: ['infravermelho', 'obstáculo', 'fc-51'],
  dimensions: { width: 32, height: 8, depth: 14 },
  pins: modulePins(
    [
      ['VCC', 'VCC', 'power'],
      ['GND', 'GND', 'ground'],
      ['OUT', 'OUT', 'io'],
    ],
    32,
    7,
    8,
  ),
  properties: [toggle('obstacle', 'Obstáculo detectado', false)],
  simulationModel: 'none',
  support: supports(),
  electrical: { supplyVoltage: { min: 3.3, max: 5.5, nominal: 5 } },
  source: { geometry: 'procedural', license: 'VOLTIX original' },
  appearance: { bodyColor: '#1b4d8f', material: 'pcb' },
};

export const ROTARY_ENCODER: ComponentDef = {
  id: 'rotary-encoder',
  name: 'Encoder rotativo com botão',
  category: 'sensors',
  subcategory: 'Entrada',
  manufacturer: 'ALPS / Genérica',
  model: 'EC11',
  description: 'Encoder incremental de 20 passos com botão integrado, cinco terminais.',
  tags: ['encoder', 'rotativo', 'entrada'],
  dimensions: { width: 12, height: 20, depth: 12 },
  pins: [
    ...header(
      [
        ['CLK', 'CLK (A)', 'io'],
        ['DT', 'DT (B)', 'io'],
        ['SW', 'SW', 'io'],
        ['VCC', 'VCC', 'power'],
        ['GND', 'GND', 'ground'],
      ],
      -5.08,
      6,
      9,
    ),
  ],
  properties: [num('steps', 'Passos por volta', 20, { unit: 'passos', min: 12, max: 60 })],
  simulationModel: 'rotary-encoder',
  support: supports({ behavioral: true }),
  electrical: { supplyVoltage: { min: 3.3, max: 5.5, nominal: 5 } },
  source: { geometry: 'procedural', license: 'VOLTIX original' },
  appearance: { bodyColor: '#2a2a2a', accentColor: '#c9c9c9', material: 'metal' },
  engineeringNotes: [
    'O modelo inclui pull-ups de 10 kΩ em A, B e SW, como o módulo KY-040. Girar no inspetor gera a sequência de quadratura real em A/B.',
    'Firmware que faz polling rápido consegue ler o giro; o botão integrado liga SW a GND.',
  ],
};

function optionPin(id: string, label: string, role: 'power' | 'ground' | 'io', x: number) {
  return pin(id, label, role, { x, y: 0, z: 6 });
}

export const SENSOR_COMPONENTS: ComponentDef[] = [
  HC_SR04,
  DHT11,
  DHT22,
  BMP280,
  BME280,
  MPU6050,
  LDR,
  PIR,
  MQ2,
  DS18B20,
  RAIN_SENSOR,
  IR_OBSTACLE,
  ROTARY_ENCODER,
];

// Mantém o import de `select` usado caso novos sensores com seleção sejam adicionados.
void select;
