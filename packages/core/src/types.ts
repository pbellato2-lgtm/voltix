/**
 * VOLTIX — modelo de domínio do circuito.
 * Unidades: milímetros (3D), volts, ohms, hertz.
 * O modelo lógico NÃO depende de Three.js: a cena 3D é uma projeção dele.
 */

export type Vec3 = { x: number; y: number; z: number };

export type Rotation3 = { x: number; y: number; z: number };

export type PinRole =
  | 'power'
  | 'ground'
  | 'io'
  | 'analog'
  | 'pwm'
  | 'passive'
  | 'nc';

export interface PinDef {
  /** Identificador estável dentro do componente (ex.: "D13", "A", "COL:12:C"). */
  id: string;
  /** Rótulo impresso na peça. */
  label: string;
  /** Número do pino físico, quando o fabricante usa numeração. */
  number?: number | string;
  role: PinRole;
  /** Posição local em mm, na base do modelo (origem = centro da peça). */
  anchor: Vec3;
  /** Funções alternativas no chip (ex.: PB5, OC0B, SCK). */
  functions?: string[];
  /** Grupo de pinagem para desenho do pinout. */
  group?: string;
  /** Grupo com conexão elétrica interna permanente (ex.: furos da protoboard). */
  netGroup?: string;
  description?: string;
  voltageMax?: number;
}

export interface ComponentSupport {
  /** Modelo 3D carregável. */
  visual: boolean;
  /** Participa do modelo lógico/netlist. */
  logical: boolean;
  /** Regras elétricas implementadas. */
  rules: boolean;
  /** Modelo comportamental no runtime. */
  behavioral: boolean;
  /** Compilação real integrada. */
  compile: boolean;
  /** Execução real de firmware integrada. */
  execute: boolean;
}

export type ComponentCategory =
  | 'boards'
  | 'basic'
  | 'sensors'
  | 'sound'
  | 'displays'
  | 'lighting'
  | 'motors'
  | 'communication'
  | 'power'
  | 'prototyping';

export interface PropertyDef {
  id: string;
  label: string;
  type: 'number' | 'select' | 'boolean' | 'color' | 'text';
  unit?: string;
  default: string | number | boolean;
  min?: number;
  max?: number;
  options?: { value: string; label: string }[];
  help?: string;
}

export type SimulationModelId =
  | 'none'
  | 'led'
  | 'resistor'
  | 'pushbutton'
  | 'servo'
  | 'hcsr04'
  | 'lcd-16x2'
  | 'buzzer'
  | 'potentiometer'
  | 'ldr'
  | 'dht22'
  | 'pcf8574-lcd'
  | 'rgb-led'
  | 'seven-segment'
  | 'traffic-light'
  | 'buzzer'
  | 'relay'
  | 'pir'
  | 'flame'
  | 'soil'
  | 'joystick'
  | 'keypad'
  | 'rotary-encoder'
  | 'stepper'
  | 'bluetooth-classic'
  | 'bluetooth-ble';

export interface ComponentDef {
  id: string;
  name: string;
  shortName?: string;
  category: ComponentCategory;
  subcategory: string;
  manufacturer: string;
  model: string;
  description: string;
  tags: string[];
  dimensions: { width: number; height: number; depth: number };
  pins: PinDef[];
  properties: PropertyDef[];
  simulationModel: SimulationModelId;
  support: ComponentSupport;
  /** Ligações internas permanentes entre pinos (ex.: pares do botão tátil). */
  internalConnections?: [string, string][];
  electrical?: {
    supplyVoltage?: { min: number; max: number; nominal?: number };
    forwardVoltage?: number;
    nominalCurrentA?: number;
    polarity?: { positive: string; negative: string };
    maxVoltage?: number;
  };
  source: {
    /** "procedural" = geometria própria do VOLTIX, cotas documentadas. */
    geometry: 'procedural' | 'external';
    license: string;
    attribution?: string;
    reference?: string;
  };
  docsUrl?: string;
  /** Cor de silkscreen/plástico usada pelo renderizador. */
  appearance?: {
    bodyColor?: string;
    accentColor?: string;
    material?: 'plastic' | 'pcb' | 'metal' | 'glass' | 'ceramic';
  };
  /** Observações técnicas exibidas no inspetor, sem maquiar limitações. */
  engineeringNotes?: string[];
}

export interface BoardSpec {
  mcu: string;
  architecture: string;
  clockHz: number;
  flashBytes: number;
  sramBytes: number;
  eepromBytes?: number;
  logicVoltage: number;
  inputVoltageMin: number;
  inputVoltageMax: number;
  gpioCount: number;
  adcPins: number;
  pwmPins: number;
  uart: number;
  i2c: number;
  spi: number;
  usb: string | null;
  wifi: string | null;
  bluetooth: string | null;
  dimensions: { width: number; height: number; depth: number };
}

export interface BoardDef extends ComponentDef {
  family: string;
  revision: string;
  spec: BoardSpec;
  /** Plataforma de compilação real, quando existir. */
  toolchain?: {
    platform: 'arduino-cli' | 'platformio' | 'esp-idf' | 'pico-sdk' | 'micropython';
    fqbn?: string;
    core?: string;
    verified: boolean;
  };
  /** Mapeamento de pinos físicos → portas/periféricos do simulador. */
  simulator?: {
    engine: 'avr8js';
    mcu: 'atmega328p';
    pinMap: Record<string, { port: 'B' | 'C' | 'D'; bit: number }>;
  };
  /** Nível do suporte, resumido para a UI. */
  supportTier: 'integrated' | 'compilable' | 'cataloged';
  pinoutStatus: 'verified' | 'pending';
}

export interface ComponentInstance {
  id: string;
  componentId: string;
  reference: string;
  position: Vec3;
  rotation: Rotation3;
  properties: Record<string, string | number | boolean>;
  groupId?: string | null;
  hidden?: boolean;
}

export interface PinRef {
  instanceId: string;
  pinId: string;
}

export interface Wire {
  id: string;
  from: PinRef;
  to: PinRef;
  color: string;
  /** Pontos intermediários locais ao mundo (mm), opcional. */
  waypoints?: Vec3[];
  label?: string;
}

export interface Circuit {
  schemaVersion: 1;
  boardInstanceId: string | null;
  instances: ComponentInstance[];
  wires: Wire[];
}

export interface FirmwareFile {
  path: string;
  content: string;
}

export interface FirmwareProject {
  /** Entrada principal (deve conter o setup/loop do esboço). */
  entryFile: string;
  files: FirmwareFile[];
  libraries: { name: string; version?: string }[];
}

export type ProjectVisibility = 'private' | 'unlisted' | 'public';
export type ProjectStatus = 'draft' | 'active' | 'archived';

export interface SimulationSettings {
  speed: number;
  serialBaud: number;
  captureDigital: boolean;
  maxStepsPerTick: number;
}

export interface LabLayout {
  leftWidth: number;
  rightWidth: number;
  bottomHeight: number;
  leftCollapsed: boolean;
  rightCollapsed: boolean;
  bottomCollapsed: boolean;
  view: '3d' | 'code' | 'netlist';
  bottomTab: 'console' | 'serial' | 'bluetooth' | 'scope' | 'logic' | 'problems';
}

export interface Project {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  boardId: string;
  visibility: ProjectVisibility;
  status: ProjectStatus;
  favorite: boolean;
  circuit: Circuit;
  firmware: FirmwareProject;
  simulation: SimulationSettings;
  layout: LabLayout;
  tags: string[];
  folder: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface User {
  id: string;
  email: string;
  name: string;
  role: 'user' | 'admin';
  experience: 'beginner' | 'advanced' | null;
  theme: 'light' | 'dark' | 'system';
  editorTheme: 'voltix-light' | 'voltix-dark';
  locale: string;
  createdAt: string;
}

export interface CatalogEntry {
  id: string;
  title: string;
  description: string;
  level: 'iniciante' | 'intermediario' | 'avancado';
  minutes: number;
  tags: string[];
  projectTemplateId?: string;
  content?: string;
}

export const PROJECT_FORMAT = 'voltix-project';
export const PROJECT_FORMAT_VERSION = 1;
