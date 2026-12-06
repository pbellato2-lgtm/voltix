import type { BoardDef, Circuit, ComponentDef, Project, ProjectStatus, ProjectVisibility } from '@voltix/core';

export type { BoardDef, Circuit, ComponentDef, Project, ProjectStatus, ProjectVisibility };

export interface Profile {
  id: string;
  name: string;
  role: 'user' | 'admin';
  experience: 'beginner' | 'advanced' | null;
  theme: 'light' | 'dark' | 'system';
  editorTheme: 'voltix-light' | 'voltix-dark';
  locale: string;
  onboardingDone: boolean;
  createdAt: string;
}

export interface ProjectSummary {
  id: string;
  name: string;
  description: string;
  boardId: string;
  boardName: string;
  visibility: ProjectVisibility;
  status: ProjectStatus;
  favorite: boolean;
  folder: string | null;
  tags: string[];
  version: number;
  componentCount: number;
  wireCount: number;
  firmwareFiles: number;
  firmwareLines: number;
  ownerId: string;
  ownerName?: string;
  createdAt: string;
  updatedAt: string;
  lastCompile: { status: string; at: string } | null;
}

export interface CompileDiagnostic {
  severity: 'error' | 'warning' | 'note';
  message: string;
  file?: string;
  line?: number;
  column?: number;
  raw?: string;
}

export interface CompileResult {
  runId: string;
  status: 'success' | 'error' | 'timeout' | 'unavailable';
  durationMs: number;
  diagnostics: CompileDiagnostic[];
  log: string;
  stats: {
    programBytes: number | null;
    programMax: number | null;
    dataBytes: number | null;
    dataMax: number | null;
  };
  artifact: { available: boolean; url: string | null; sizeBytes: number; sha256: string | null };
  isolation: string;
  fqbn: string;
  message: string;
}

export interface ToolchainStatus {
  cli: { installed: boolean; path: string | null; version: string | null };
  core: { installed: boolean; version: string | null; path: string };
  libraries: { indexAvailable: boolean; note: string };
  sandbox: { bubblewrap: boolean; path: string | null; description: string };
  fqbn: string;
  ready: boolean;
}

export interface Capabilities {
  platform: { version: string; format: string; formatVersion: number; locale: string; solver: string; simulator: string };
  toolchain: ToolchainStatus;
  boards: {
    total: number;
    integrated: Array<{ id: string; name: string; fqbn?: string; pinout: string }>;
    compilable: string[];
    cataloged: number;
  };
  simulation: {
    available: boolean;
    engine: string;
    mcu: string;
    clockHz: number;
    peripherals: string[];
    notEmulated: string[];
  };
  compile: { available: boolean; timeoutMs: number; isolation: ToolchainStatus['sandbox'] };
  limits: { projectInstances: number; projectWires: number; firmwareFileBytes: number; compileTimeoutMs: number };
}

export interface CatalogCategory {
  id: string;
  label: string;
  count: number;
}

export interface ComponentSummary {
  id: string;
  name: string;
  shortName: string;
  category: string;
  subcategory: string;
  manufacturer: string;
  model: string;
  description: string;
  tags: string[];
  dimensions: { width: number; height: number; depth: number };
  pinCount: number;
  support: ComponentDef['support'];
  simulationModel: ComponentDef['simulationModel'];
  appearance?: ComponentDef['appearance'];
}

export interface BoardSummary {
  id: string;
  name: string;
  family: string;
  revision: string;
  description: string;
  manufacturer: string;
  supportTier: 'integrated' | 'compilable' | 'cataloged';
  pinoutStatus: 'verified' | 'pending';
  spec: BoardDef['spec'];
  toolchain: BoardDef['toolchain'] | null;
  support: ComponentDef['support'];
  pins: Array<{ id: string; label: string; role: string; functions?: string[]; group?: string }>;
  engineeringNotes: string[];
  source: ComponentDef['source'];
}

export interface FirmwareExample {
  id: string;
  title: string;
  description: string;
  boards: string[];
  level: 'iniciante' | 'intermediario' | 'avancado';
  code: string;
  notes: string | null;
}

export interface ProjectTemplateInfo {
  id: string;
  name: string;
  description: string;
  boardId: string;
  level: string;
  minutes: number;
  isCircuitTemplate: boolean;
}

export interface SimHello {
  type: 'hello';
  projectId: string;
  boardId: string;
  boardName: string;
  engine: string;
  mcu: string;
  clockHz: number;
  speed: number;
  serialBaud: number;
  limits: { maxSpeed: number; messageBytes: number; idleStopMs: number };
}

export type SimState = 'initializing' | 'preparing' | 'compiling' | 'compiled' | 'compile-failed' | 'running' | 'paused' | 'stopped' | 'failed';

export interface BoardPinRuntime {
  pin: string;
  label: string;
  mode: 'INPUT' | 'OUTPUT' | 'INPUT_PULLUP';
  value: boolean;
  voltage: number | null;
  netId: string | null;
  role: string;
}

export type ComponentRuntimeState =
  | { type: 'led'; instanceId: string; brightness: number; currentA: number | null; voltage: number | null; on: boolean; overcurrent: boolean }
  | { type: 'button'; instanceId: string; pressed: boolean }
  | { type: 'servo'; instanceId: string; angle: number; pulseUs: number | null }
  | { type: 'hcsr04'; instanceId: string; distanceCm: number; echoHigh: boolean }
  | { type: 'resistor'; instanceId: string; currentA: number | null; powerW: number | null; overpower: boolean }
  | { type: 'rgb-led'; instanceId: string; channels: { r: number; g: number; b: number }; on: boolean }
  | { type: 'seven-segment'; instanceId: string; segments: string[]; on: boolean }
  | { type: 'traffic-light'; instanceId: string; channels: { r: number; g: number; b: number }; on: boolean }
  | { type: 'buzzer'; instanceId: string; on: boolean; frequencyHz: number | null; kind: 'active' | 'passive' }
  | { type: 'relay'; instanceId: string; energized: boolean }
  | { type: 'pir'; instanceId: string; motion: boolean }
  | {
      type: 'analog-sensor';
      instanceId: string;
      kind: 'flame' | 'soil';
      value: number;
      voltage: number | null;
      digital: boolean;
    }
  | { type: 'joystick'; instanceId: string; x: number; y: number; pressed: boolean }
  | { type: 'keypad'; instanceId: string; key: string | null }
  | { type: 'rotary-encoder'; instanceId: string; position: number; phase: number; pressed: boolean }
  | { type: 'stepper'; instanceId: string; angle: number; steps: number }
  | {
      type: 'bluetooth';
      instanceId: string;
      kind: 'classic' | 'ble';
      mode: 'data' | 'at';
      connected: boolean;
      advertising: boolean;
      deviceName: string;
      address: string;
      pin: string;
      baud: number;
      baudOk: boolean;
      wiring: { tx: boolean; rx: boolean; power: boolean; txPin: string | null; rxPin: string | null };
      txBytes: number;
      rxBytes: number;
      droppedBytes: number;
      lastError: string | null;
    };

export interface BluetoothLogEntry {
  instanceId: string;
  direction: 'host' | 'from-host' | 'board' | 'at' | 'system';
  text: string;
  at: number;
  stamp: number;
}

export interface DigitalSample {
  t: number;
  pin: string;
  value: boolean;
}

export type SimEvent =
  | SimHello
  | { type: 'compiled'; runId: string; message: string }
  | { type: 'pong'; at: number }
  | { type: 'state'; state: SimState; reason?: string; at: number }
  | { type: 'serial'; direction: 'tx' | 'rx'; text: string; at: number }
  | { type: 'bluetooth'; instanceId: string; direction: 'host' | 'from-host' | 'board' | 'at' | 'system'; text: string; at: number }
  | { type: 'pins'; pins: BoardPinRuntime[]; at: number }
  | { type: 'components'; states: ComponentRuntimeState[]; at: number }
  | { type: 'digital'; samples: DigitalSample[]; dropped: number; at: number }
  | { type: 'voltages'; voltages: Record<string, number | null>; labels: Record<string, string[]>; at: number }
  | { type: 'metrics'; cycles: number; simTimeUs: number; realtimeRatio: number; at: number }
  | { type: 'console'; level: 'info' | 'warning' | 'error'; message: string; at: number }
  | { type: 'error'; message: string; at: number };

export type ClientSimMessage =
  | { type: 'start'; runId: string; speed?: number; serialBaud?: number }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'stop' }
  | { type: 'speed'; value: number }
  | { type: 'button'; instanceId: string; pressed: boolean }
  | { type: 'input'; instanceId: string; key: string; value: unknown }
  | { type: 'serial'; text: string }
  | { type: 'bluetooth'; instanceId: string; action: 'connect' | 'disconnect' | 'at-on' | 'at-off' | 'send'; text?: string }
  | { type: 'ping' };
