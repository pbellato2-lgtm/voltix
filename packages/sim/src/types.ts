export type SimulationState =
  | 'initializing'
  | 'preparing'
  | 'compiling'
  | 'compiled'
  | 'compile-failed'
  | 'running'
  | 'paused'
  | 'stopped'
  | 'failed';

export interface BoardPinRuntime {
  pin: string;
  label: string;
  mode: 'INPUT' | 'OUTPUT' | 'INPUT_PULLUP';
  value: boolean;
  voltage: number | null;
  netId: string | null;
  role: string;
}

export interface RgbChannels {
  r: number;
  g: number;
  b: number;
}

export type ComponentRuntimeState =
  | {
      type: 'led';
      instanceId: string;
      brightness: number;
      currentA: number | null;
      voltage: number | null;
      on: boolean;
      overcurrent: boolean;
    }
  | { type: 'button'; instanceId: string; pressed: boolean }
  | { type: 'servo'; instanceId: string; angle: number; pulseUs: number | null }
  | { type: 'hcsr04'; instanceId: string; distanceCm: number; echoHigh: boolean }
  | { type: 'resistor'; instanceId: string; currentA: number | null; powerW: number | null; overpower: boolean }
  | { type: 'rgb-led'; instanceId: string; channels: RgbChannels; on: boolean }
  | { type: 'seven-segment'; instanceId: string; segments: string[]; on: boolean }
  | { type: 'traffic-light'; instanceId: string; channels: RgbChannels; on: boolean }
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
      wiring: BluetoothWiringState;
      txBytes: number;
      rxBytes: number;
      droppedBytes: number;
      lastError: string | null;
    };

export interface BluetoothWiringState {
  tx: boolean;
  rx: boolean;
  power: boolean;
  txPin: string | null;
  rxPin: string | null;
}

export interface DigitalSample {
  t: number;
  pin: string;
  value: boolean;
}

export type SimulationEvent =
  | { type: 'state'; state: SimulationState; reason?: string; at: number }
  | { type: 'serial'; direction: 'tx' | 'rx'; text: string; at: number }
  | { type: 'bluetooth'; instanceId: string; direction: 'host' | 'from-host' | 'board' | 'at' | 'system'; text: string; at: number }
  | { type: 'pins'; pins: BoardPinRuntime[]; at: number }
  | { type: 'components'; states: ComponentRuntimeState[]; at: number }
  | { type: 'digital'; samples: DigitalSample[]; dropped: number; at: number }
  | { type: 'voltages'; voltages: Record<string, number | null>; labels: Record<string, string[]>; at: number }
  | { type: 'metrics'; cycles: number; simTimeUs: number; realtimeRatio: number; at: number }
  | { type: 'console'; level: 'info' | 'warning' | 'error'; message: string; at: number }
  | { type: 'error'; message: string; at: number };

export interface SimulationOptions {
  hex: string;
  circuit: import('@voltix/core').Circuit;
  speed: number;
  onEvent: (event: SimulationEvent) => void;
}
