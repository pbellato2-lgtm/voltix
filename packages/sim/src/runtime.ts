import {
  CPU,
  avrInstruction,
  AVRIOPort,
  portBConfig,
  portCConfig,
  portDConfig,
  AVRTimer,
  timer0Config,
  timer1Config,
  timer2Config,
  AVRUSART,
  usart0Config,
  AVRADC,
  adcConfig,
  AVRTWI,
  twiConfig,
  PinState,
} from 'avr8js';
import {
  computeNetlist,
  getPart,
  type BoardDef,
  type Circuit,
  type Netlist,
} from '@voltix/core';
import { parseIntelHex } from './hex.js';
import { solveDc, type DcResult, type LedResult, type ResistorResult } from './dc.js';
import type {
  BoardPinRuntime,
  ComponentRuntimeState,
  DigitalSample,
  SimulationEvent,
  SimulationOptions,
  SimulationState,
} from './types.js';

interface PendingEcho {
  triggeredAtCycle: number;
  highAtCycle: number;
  lowAtCycle: number;
  high: boolean;
  boardPinId: string | null;
  port: 'B' | 'C' | 'D' | null;
  bit: number | null;
  distanceCm: number;
}

interface ServoRuntime {
  instanceId: string;
  signalNet: string | null;
  pulseStartCycle: number | null;
  angle: number;
  pulseUs: number | null;
  lastPulseCycle: number;
}

interface EncoderRuntime {
  position: number;
  phase: number;
  pressed: boolean;
}

interface StepperRuntime {
  instanceId: string;
  inputs: [boolean, boolean, boolean, boolean];
  lastIndex: number;
  angle: number;
  steps: number;
  stepsPerRev: number;
}

interface BluetoothRuntime {
  instanceId: string;
  reference: string;
  model: 'hc-05' | 'hc-06' | 'hm-10';
  kind: 'classic' | 'ble';
  txWired: boolean;
  rxWired: boolean;
  power: boolean;
  txPin: string | null;
  rxPin: string | null;
  mode: 'data' | 'at';
  connected: boolean;
  hostName: string | null;
  atLine: string;
  name: string;
  pin: string;
  baud: number;
  address: string;
  txPending: number[];
  txBytes: number;
  rxBytes: number;
  droppedBytes: number;
  lastError: string | null;
  lastFault: string | null;
}

/** Endereço determinístico para o módulo, derivado do id da instância. */
function stableBluetoothAddress(seed: string, kind: 'classic' | 'ble'): string {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  const octets = [0, 1, 2].map((index) => (hash >>> (24 - index * 8)) & 0xff);
  const prefix = kind === 'ble' ? [0xc8, 0xfd, 0x19] : [0x98, 0xd3, 0x31];
  return [...prefix, ...octets].map((value) => value.toString(16).toUpperCase().padStart(2, '0')).join(':');
}

/** Divide texto em pedaços que não estouram o limite de bytes (notificação BLE). */
function splitUtf8(text: string, maxBytes: number): string[] {
  const encoder = new TextEncoder();
  const chunks: string[] = [];
  let current = '';
  let size = 0;
  for (const char of text) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > maxBytes && current) {
      chunks.push(current);
      current = '';
      size = 0;
    }
    current += char;
    size += bytes;
  }
  if (current) chunks.push(current);
  return chunks;
}

/** Sequência de meia-ponte do 28BYJ-48 (IN1..IN4 como bits 0..3). */
const STEPPER_SEQUENCE = [0b0001, 0b0011, 0b0010, 0b0110, 0b0100, 0b1100, 0b1000, 0b1001];

const LED_CHANNELS: Record<string, string[]> = {
  led: ['main'],
  'rgb-led': ['r', 'g', 'b'],
  'seven-segment': ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'dp'],
  'traffic-light': ['r', 'y', 'g'],
};

/**
 * Executa firmware AVR real (compilado por avr-gcc) com avr8js e liga os pinos
 * da placa ao modelo elétrico do circuito via solver DC.
 *
 * O avanço é controlado pelo servidor através de tick(realMs). O estado da
 * simulação e o relógio pertencem a esta instância, não a timers de UI.
 */
export class AvrSimulation {
  state: SimulationState = 'initializing';
  readonly board: BoardDef;
  readonly circuit: Circuit;
  readonly netlist: Netlist;

  private cpu: CPU;
  private ports: Record<'B' | 'C' | 'D', AVRIOPort>;
  private timers: AVRTimer[] = [];
  private usart: AVRUSART;
  private adc: AVRADC;
  private speed: number;
  private readonly onEvent: (event: SimulationEvent) => void;
  private readonly clockHz: number;
  private readonly vcc: number;

  private boardPinToNet = new Map<string, string>();
  private boardPinInfo = new Map<string, { label: string; role: string; port?: 'B' | 'C' | 'D'; bit?: number }>();
  private reversePin = new Map<string, string>();
  private analogPins: Array<{ pinId: string; channel: number; netId: string | null }> = [];

  private buttons = new Map<string, boolean>();
  private propertyOverrides = new Map<string, Record<string, unknown>>();
  private ledBrightness = new Map<string, number>();
  private lastLeds = new Map<string, LedResult>();
  private lastLedChannels = new Map<string, LedResult>();
  private lastResistors = new Map<string, ResistorResult>();
  private lastRelays = new Map<string, boolean>();
  private lastVoltages = new Map<string, number | null>();
  private servoStates = new Map<string, ServoRuntime>();
  private distanceStates = new Map<string, { distanceCm: number; echoHigh: boolean }>();
  private sensorEchoNets = new Set<string>();
  private pendingEcho: PendingEcho | null = null;
  private lastEchoTriggerCycle = -1_000_000;
  private pulseStart = new Map<string, number>();
  private netTransitions = new Map<string, number[]>();
  private motionUntil = new Map<string, number>();
  private keypadKeys = new Map<string, string | null>();
  private encoders = new Map<string, EncoderRuntime>();
  private steppers = new Map<string, StepperRuntime>();
  private stepperPinMap = new Map<string, { instanceId: string; index: number }>();
  private bluetooth = new Map<string, BluetoothRuntime>();

  private txBytes: number[] = [];
  private txDecoder = new TextDecoder('utf-8', { fatal: false });
  private btDecoder = new TextDecoder('utf-8', { fatal: false });
  private lastSerialFlushCycle = 0;
  private rxQueue: Uint8Array = new Uint8Array(0);
  private lastComponentEmitCycle = 0;
  private lastPinEmitCycle = 0;
  private lastDigitalFlushCycle = 0;
  private lastVoltageEmitCycle = 0;
  private lastMetricsCycle = 0;
  private digitalBuffer: DigitalSample[] = [];
  private digitalDropped = 0;
  private lastComponentJson = '';
  private lastPinJson = '';
  private lastDcErrors = '';
  private lastDcUnsupported = '';
  private lastPins: BoardPinRuntime[] = [];
  private metricsBase = { wall: Date.now(), simUs: 0 };
  private solveError = false;
  private guardCounter = 0;

  constructor(options: SimulationOptions) {
    this.circuit = options.circuit;
    this.speed = options.speed;
    this.onEvent = options.onEvent;

    const boardInstance = this.circuit.instances.find((i) => i.id === this.circuit.boardInstanceId);
    if (!boardInstance) throw new Error('Circuito sem instância de placa principal.');
    const part = getPart(boardInstance.componentId) as BoardDef | undefined;
    if (!part?.simulator) throw new Error('A placa selecionada não possui perfil de execução AVR.');
    this.board = part;
    const simulator = this.board.simulator!;
    this.clockHz = this.board.spec.clockHz;
    this.vcc = this.board.spec.logicVoltage;
    this.netlist = computeNetlist(this.circuit);

    for (const pin of this.board.pins) {
      const mapping = simulator.pinMap[pin.id];
      const netId = this.netlist.pinToNet.get(`${boardInstance.id}:${pin.id}`) ?? null;
      if (netId) this.boardPinToNet.set(pin.id, netId);
      this.boardPinInfo.set(pin.id, { label: pin.label, role: pin.role, port: mapping?.port, bit: mapping?.bit });
      if (mapping) this.reversePin.set(`${mapping.port}${mapping.bit}`, pin.id);
      if (pin.role === 'analog') {
        const match = /^A(\d)$/.exec(pin.id);
        if (match) this.analogPins.push({ pinId: pin.id, channel: Number(match[1]), netId });
      }
    }

    for (const instance of this.circuit.instances) {
      const p = getPart(instance.componentId);
      if (!p) continue;
      if (p.simulationModel === 'pushbutton') {
        this.buttons.set(instance.id, Boolean(instance.properties.pressed));
      }
      if (p.simulationModel === 'servo') {
        const signalNet = this.netId(instance.id, 'PWM');
        this.servoStates.set(instance.id, {
          instanceId: instance.id,
          signalNet,
          pulseStartCycle: null,
          angle: Number(instance.properties.angle ?? 0),
          pulseUs: null,
          lastPulseCycle: 0,
        });
      }
      if (p.simulationModel === 'hcsr04') {
        const echoNet = this.netId(instance.id, 'ECHO');
        if (echoNet) this.sensorEchoNets.add(echoNet);
      }
      if (p.simulationModel === 'keypad') {
        this.keypadKeys.set(instance.id, null);
      }
      if (p.simulationModel === 'rotary-encoder') {
        this.encoders.set(instance.id, { position: 0, phase: 0, pressed: false });
      }
      if (p.simulationModel === 'stepper') {
        const inputPins = ['IN1', 'IN2', 'IN3', 'IN4'].map((pin) => {
          const net = this.netId(instance.id, pin);
          return net ? this.findBoardPinOnNet(net) : null;
        });
        const runtime: StepperRuntime = {
          instanceId: instance.id,
          inputs: [false, false, false, false],
          lastIndex: -1,
          angle: Number(instance.properties.angle ?? 0),
          steps: 0,
          stepsPerRev: Math.max(512, Number(instance.properties.stepsPerRev ?? 4096)),
        };
        this.steppers.set(instance.id, runtime);
        inputPins.forEach((boardPin, index) => {
          if (boardPin) this.stepperPinMap.set(boardPin, { instanceId: instance.id, index });
        });
      }
      if (p.simulationModel === 'bluetooth-classic' || p.simulationModel === 'bluetooth-ble') {
        const txNet = this.netId(instance.id, 'TXD');
        const rxNet = this.netId(instance.id, 'RXD');
        const vccNet = this.netId(instance.id, 'VCC');
        const gndNet = this.netId(instance.id, 'GND');
        const supplyNets = [this.boardPinToNet.get('5V'), this.boardPinToNet.get('3V3')].filter(
          (net): net is string => Boolean(net),
        );
        const groundNet = this.findGroundNet();
        const power = Boolean(
          vccNet && gndNet && groundNet && gndNet === groundNet && supplyNets.includes(vccNet),
        );
        const kind = p.simulationModel === 'bluetooth-ble' ? 'ble' : 'classic';
        this.bluetooth.set(instance.id, {
          instanceId: instance.id,
          reference: instance.reference,
          model: p.id === 'hc-06' ? 'hc-06' : p.id === 'hm-10' ? 'hm-10' : 'hc-05',
          kind,
          txWired: false,
          rxWired: false,
          power,
          txPin: null,
          rxPin: null,
          mode: 'data',
          connected: false,
          hostName: null,
          atLine: '',
          name: String(instance.properties.deviceName ?? (kind === 'ble' ? 'VOLTIX-BLE' : 'HC-05')),
          pin: String(instance.properties.pin ?? '1234'),
          baud: Number(instance.properties.baud ?? 9600),
          address: stableBluetoothAddress(instance.id, kind),
          txPending: [],
          txBytes: 0,
          rxBytes: 0,
          droppedBytes: 0,
          lastError: null,
          lastFault: null,
        });
      }
    }

    // O bridge usa a UART de hardware: TXD do módulo em D0 (RX) e RXD em D1 (TX).
    for (const bt of this.bluetooth.values()) {
      const instance = this.circuit.instances.find((item) => item.id === bt.instanceId);
      if (!instance) continue;
      const txNet = this.netId(instance.id, 'TXD');
      const rxNet = this.netId(instance.id, 'RXD');
      bt.txPin = txNet ? this.findBoardPinOnNet(txNet) : null;
      bt.rxPin = rxNet ? this.findBoardPinOnNet(rxNet) : null;
      bt.txWired = bt.txPin === 'D0';
      bt.rxWired = bt.rxPin === 'D1';
    }

    const hex = parseIntelHex(options.hex, this.board.spec.flashBytes);
    if (hex.bytes < 16) throw new Error('Firmware vazio ou inválido.');

    this.cpu = new CPU(hex.flash, this.board.spec.sramBytes);
    this.ports = {
      B: new AVRIOPort(this.cpu, portBConfig),
      C: new AVRIOPort(this.cpu, portCConfig),
      D: new AVRIOPort(this.cpu, portDConfig),
    };
    for (const [name, port] of Object.entries(this.ports)) {
      port.addListener((value, oldValue) => this.onPortChange(name as 'B' | 'C' | 'D', value, oldValue));
    }

    this.timers.push(new AVRTimer(this.cpu, timer0Config));
    this.timers.push(new AVRTimer(this.cpu, timer1Config));
    this.timers.push(new AVRTimer(this.cpu, timer2Config));
    this.usart = new AVRUSART(this.cpu, usart0Config, this.clockHz);
    this.usart.onByteTransmit = (byte) => {
      this.txBytes.push(byte);
      this.routeBluetoothByte(byte);
      if (this.txBytes.length > 16_384) {
        this.emit({ type: 'console', level: 'warning', message: 'Buffer serial de transmissão truncado em 16 KB.', at: this.nowUs() });
        this.txBytes.splice(0, this.txBytes.length - 8192);
      }
    };
    this.adc = new AVRADC(this.cpu, adcConfig);
    this.adc.avcc = this.vcc;
    this.adc.aref = this.vcc;
    for (let i = 0; i < this.adc.channelValues.length; i++) this.adc.channelValues[i] = 0;
    // Handler NOP evita que Wire.begin() trave; dispositivos I²C não são emulados.
    new AVRTWI(this.cpu, twiConfig, this.clockHz);

    this.state = 'paused';
  }

  start(): void {
    if (this.state === 'running') return;
    if (this.state === 'stopped' || this.state === 'failed') {
      throw new Error('Sessão de simulação encerrada. Inicie uma nova compilação.');
    }
    this.state = 'running';
    this.metricsBase = { wall: Date.now(), simUs: this.nowUs() };
    this.electricalStep();
    this.emit({ type: 'state', state: 'running', at: this.nowUs() });
  }

  pause(): void {
    if (this.state !== 'running') return;
    this.state = 'paused';
    this.flushSerial();
    this.emitComponentStates(true);
    this.emitPins(true);
    this.emit({ type: 'state', state: 'paused', at: this.nowUs() });
  }

  resume(): void {
    if (this.state !== 'paused') return;
    this.state = 'running';
    this.metricsBase = { wall: Date.now(), simUs: this.nowUs() };
    this.emit({ type: 'state', state: 'running', at: this.nowUs() });
  }

  stop(reason = 'Simulação encerrada pelo usuário.'): void {
    if (this.state === 'stopped') return;
    this.flushSerial();
    for (const bt of this.bluetooth.values()) {
      if (bt.connected) {
        bt.connected = false;
        bt.hostName = null;
        this.setOverride(bt.instanceId, 'btConnected', false);
      }
      bt.txPending = [];
      bt.atLine = '';
    }
    this.state = 'stopped';
    this.emitComponentStates(true);
    this.emit({ type: 'state', state: 'stopped', reason, at: this.nowUs() });
  }

  setSpeed(speed: number): void {
    this.speed = Math.min(8, Math.max(0.1, speed));
    this.emit({ type: 'console', level: 'info', message: `Velocidade da simulação: ${this.speed}×`, at: this.nowUs() });
  }

  pressButton(instanceId: string, pressed: boolean): void {
    if (!this.buttons.has(instanceId)) return;
    this.buttons.set(instanceId, pressed);
    this.lastComponentEmitCycle = -1;
    this.electricalStep();
    this.emitComponentStates(true);
  }

  setComponentProperty(instanceId: string, key: string, value: unknown): void {
    const instance = this.circuit.instances.find((item) => item.id === instanceId);
    const part = instance ? getPart(instance.componentId) : undefined;

    if (part?.simulationModel === 'bluetooth-classic' || part?.simulationModel === 'bluetooth-ble') {
      const bt = this.bluetooth.get(instanceId);
      if (!bt) return;
      if (key === 'mode') {
        this.bluetoothCommand(instanceId, value === 'at' ? 'at-on' : 'at-off');
        return;
      }
      if (key === 'connected') {
        this.bluetoothCommand(instanceId, value ? 'connect' : 'disconnect', typeof value === 'string' ? value : undefined);
        return;
      }
      if (key === 'send') {
        this.bluetoothCommand(instanceId, 'send', typeof value === 'string' ? value : String(value ?? ''));
        return;
      }
      this.refreshBluetoothWiring(bt);
      if (key === 'deviceName') {
        bt.name = String(value).slice(0, 32);
      } else if (key === 'pin') {
        bt.pin = String(value);
      } else if (key === 'baud') {
        const baud = Number(value);
        if (Number.isFinite(baud) && baud >= 1200) bt.baud = Math.round(baud);
      }
      this.lastComponentEmitCycle = -1;
      this.emitComponentStates(true);
      return;
    }

    if (part?.simulationModel === 'pir' && key === 'motion') {
      if (value) this.triggerMotion(instanceId);
      else {
        this.motionUntil.delete(instanceId);
        this.setOverride(instanceId, 'motionActive', false);
      }
      this.electricalStep();
      this.emitComponentStates(true);
      return;
    }

    if (part?.simulationModel === 'keypad' && key === 'key') {
      const next = typeof value === 'string' && value ? value : null;
      this.keypadKeys.set(instanceId, next);
      this.setOverride(instanceId, 'key', next ?? '');
      this.electricalStep();
      this.emitComponentStates(true);
      return;
    }

    if (part?.simulationModel === 'rotary-encoder') {
      const state = this.encoders.get(instanceId) ?? { position: 0, phase: 0, pressed: false };
      if (key === 'rotate') {
        const delta = Number(value) >= 0 ? 1 : -1;
        state.position += delta;
        state.phase = ((state.phase + (delta > 0 ? 1 : 3)) % 4 + 4) % 4;
      } else if (key === 'pressed') {
        state.pressed = Boolean(value);
      } else {
        const bag = this.propertyOverrides.get(instanceId) ?? {};
        bag[key] = value;
        this.propertyOverrides.set(instanceId, bag);
        this.electricalStep();
        this.emitComponentStates(true);
        return;
      }
      this.encoders.set(instanceId, state);
      this.setOverride(instanceId, 'phase', state.phase);
      this.setOverride(instanceId, 'pressed', state.pressed);
      this.electricalStep();
      this.emitComponentStates(true);
      return;
    }

    const bag = this.propertyOverrides.get(instanceId) ?? {};
    bag[key] = value;
    this.propertyOverrides.set(instanceId, bag);
    this.electricalStep();
    this.emitComponentStates(true);
  }

  private setOverride(instanceId: string, key: string, value: unknown): void {
    const bag = this.propertyOverrides.get(instanceId) ?? {};
    bag[key] = value;
    this.propertyOverrides.set(instanceId, bag);
  }

  private triggerMotion(instanceId: string): void {
    const instance = this.circuit.instances.find((item) => item.id === instanceId);
    const retrigger = Number(
      this.propertyOverrides.get(instanceId)?.retriggerMs ?? instance?.properties.retriggerMs ?? 2000,
    );
    const clamped = Math.max(50, Math.min(200000, retrigger));
    this.motionUntil.set(instanceId, this.cpu.cycles + Math.round((clamped / 1000) * this.clockHz));
    this.setOverride(instanceId, 'motionActive', true);
    this.emit({
      type: 'console',
      level: 'info',
      message: `PIR: movimento detectado; saída alta por ${(clamped / 1000).toFixed(2)} s.`,
      at: this.nowUs(),
    });
  }

  private expireMotion(): void {
    let changed = false;
    for (const [instanceId, until] of this.motionUntil) {
      if (this.cpu.cycles < until) continue;
      this.motionUntil.delete(instanceId);
      this.setOverride(instanceId, 'motionActive', false);
      changed = true;
    }
    if (changed) this.electricalStep();
  }

  private updateStepper(runtime: StepperRuntime): void {
    const pattern =
      (runtime.inputs[0] ? 1 : 0) |
      (runtime.inputs[1] ? 2 : 0) |
      (runtime.inputs[2] ? 4 : 0) |
      (runtime.inputs[3] ? 8 : 0);
    if (pattern === 0) return;
    const index = STEPPER_SEQUENCE.indexOf(pattern);
    if (index < 0) return;
    if (runtime.lastIndex >= 0) {
      let delta = (index - runtime.lastIndex + 8) % 8;
      if (delta > 4) delta -= 8;
      if (delta !== 0) {
        runtime.steps += delta;
        runtime.angle = (runtime.angle + delta * (360 / Math.max(1, runtime.stepsPerRev))) % 360;
        if (runtime.angle < 0) runtime.angle += 360;
      }
    }
    runtime.lastIndex = index;
  }

  sendSerial(text: string): void {
    const encoded = new TextEncoder().encode(text);
    const merged = new Uint8Array(this.rxQueue.length + encoded.length);
    merged.set(this.rxQueue);
    merged.set(encoded, this.rxQueue.length);
    this.rxQueue = merged;
    this.emit({ type: 'serial', direction: 'rx', text, at: this.nowUs() });
  }

  /* ------------------------------ Bluetooth ------------------------------ */

  /**
   * Comandos do painel Bluetooth. Erros operacionais são reportados como
   * eventos `bluetooth`, nunca como falha da simulação: um PIN errado não
   * pode derrubar o firmware em execução.
   */
  bluetoothCommand(instanceId: string, action: string, text?: string): void {
    const bt = this.bluetooth.get(instanceId);
    if (!bt) throw new Error('Módulo Bluetooth não encontrado neste circuito.');
    this.refreshBluetoothWiring(bt);
    const value = typeof text === 'string' ? text : '';

    switch (action) {
      case 'connect': {
        if (!bt.power) {
          this.btFault(bt, 'Sem VCC/GND ligados à alimentação da placa; o módulo está desligado.');
          break;
        }
        if (bt.mode === 'at') {
          this.btFault(bt, 'Modo AT ativo. Desative o modo AT antes de conectar um host.');
          break;
        }
        if (!bt.txWired || !bt.rxWired) {
          this.btFault(
            bt,
            `Ligação incompleta: TXD→${bt.txPin ?? '—'} (precisa de D0) e RXD→${bt.rxPin ?? '—'} (precisa de D1).`,
          );
          break;
        }
        if (bt.model !== 'hm-10' && value && value !== bt.pin) {
          this.btFault(bt, `PIN incorreto. O módulo ${bt.name} espera o PIN de ${bt.pin.length} dígitos configurado.`);
          break;
        }
        if (!this.bluetoothBaudOk(bt)) {
          this.btFault(bt, this.bluetoothBaudMessage(bt));
          break;
        }
        bt.connected = true;
        bt.hostName = bt.kind === 'ble' ? 'Central BLE local' : 'Host SPP local';
        this.setOverride(instanceId, 'btConnected', true);
        this.btNotice(
          bt,
          bt.kind === 'ble'
            ? `Central conectada; assinatura ativa em FFE1 (notificações de até 20 bytes).`
            : `Host SPP pareado e conectado em ${bt.name}. Dados transparentes nos dois sentidos.`,
        );
        break;
      }
      case 'disconnect': {
        if (!bt.connected) {
          this.btFault(bt, 'Nenhum host conectado.');
          break;
        }
        bt.connected = false;
        bt.hostName = null;
        this.setOverride(instanceId, 'btConnected', false);
        this.btNotice(bt, 'Host desconectado. O módulo voltou a anunciar.');
        break;
      }
      case 'at-on': {
        if (!bt.power) {
          this.btFault(bt, 'Sem VCC/GND ligados à alimentação da placa; o módulo está desligado.');
          break;
        }
        bt.mode = 'at';
        bt.connected = false;
        bt.hostName = null;
        bt.atLine = '';
        this.setOverride(instanceId, 'btConnected', false);
        this.setOverride(instanceId, 'btMode', 'at');
        this.btNotice(
          bt,
          'Modo AT ativado (KEY/EN alto no boot). O módulo atende comandos AT escritos pelo firmware em D1→RXD e responde em TXD→D0.',
        );
        break;
      }
      case 'at-off': {
        bt.mode = 'data';
        bt.atLine = '';
        this.setOverride(instanceId, 'btMode', 'data');
        this.btNotice(bt, 'Modo AT desativado. O módulo está em modo de dados.');
        break;
      }
      case 'send': {
        if (bt.mode === 'at') {
          this.btFault(bt, 'Modo AT: o host não injeta dados. Envie comandos AT pelo firmware (Serial.print).');
          break;
        }
        if (!bt.connected) {
          this.btFault(bt, 'Nenhum host conectado; conecte antes de enviar dados.');
          break;
        }
        if (!bt.rxWired) {
          this.btFault(bt, `RXD do módulo está em ${bt.rxPin ?? 'nenhum pino'}; o bridge exige D1 (TX da placa).`);
          break;
        }
        if (!this.bluetoothBaudOk(bt)) {
          this.btFault(bt, this.bluetoothBaudMessage(bt));
          break;
        }
        if (!value) break;
        const encoder = new TextEncoder();
        const chunks = bt.kind === 'ble' ? splitUtf8(value, 20) : [value];
        for (const chunk of chunks) {
          const bytes = encoder.encode(chunk);
          this.queueRxBytes(bytes);
          bt.rxBytes += bytes.length;
          this.emit({
            type: 'bluetooth',
            instanceId,
            direction: 'from-host',
            text: chunk,
            at: this.nowUs(),
          });
        }
        bt.lastError = null;
        bt.lastFault = null;
        this.lastComponentEmitCycle = -1;
        break;
      }
      default:
        throw new Error(`Ação Bluetooth desconhecida: ${action}`);
    }

    this.lastComponentEmitCycle = -1;
    this.electricalStep();
    this.emitComponentStates(true);
  }

  private refreshBluetoothWiring(bt: BluetoothRuntime): void {
    const instance = this.circuit.instances.find((item) => item.id === bt.instanceId);
    if (!instance) return;
    const txNet = this.netId(instance.id, 'TXD');
    const rxNet = this.netId(instance.id, 'RXD');
    const vccNet = this.netId(instance.id, 'VCC');
    const gndNet = this.netId(instance.id, 'GND');
    const groundNet = this.findGroundNet();
    const supplyNets = [this.boardPinToNet.get('5V'), this.boardPinToNet.get('3V3')].filter(
      (net): net is string => Boolean(net),
    );
    bt.txPin = txNet ? this.findBoardPinOnNet(txNet) : null;
    bt.rxPin = rxNet ? this.findBoardPinOnNet(rxNet) : null;
    bt.txWired = bt.txPin === 'D0';
    bt.rxWired = bt.rxPin === 'D1';
    bt.power = Boolean(vccNet && gndNet && groundNet && gndNet === groundNet && supplyNets.includes(vccNet));
  }

  private bluetoothBaudOk(bt: BluetoothRuntime): boolean {
    const uart = this.usart.baudRate;
    if (!Number.isFinite(uart) || uart <= 0) return false;
    return Math.abs(bt.baud - uart) <= Math.max(2, uart * 0.02);
  }

  private bluetoothBaudMessage(bt: BluetoothRuntime): string {
    const uart = this.usart.baudRate;
    const actual = Number.isFinite(uart) && uart > 0 ? `${Math.round(uart)} baud` : 'UART ainda não inicializada (Serial.begin)';
    return `Baud incompatível: módulo em ${bt.baud} baud, UART em ${actual}. Ajuste o firmware ou use AT+UART/AT+BAUD.`;
  }

  private btNotice(bt: BluetoothRuntime, message: string): void {
    bt.lastError = null;
    bt.lastFault = null;
    this.emit({ type: 'console', level: 'info', message: `Bluetooth ${bt.reference}: ${message}`, at: this.nowUs() });
    this.emit({ type: 'bluetooth', instanceId: bt.instanceId, direction: 'system', text: message, at: this.nowUs() });
    this.lastComponentEmitCycle = -1;
  }

  private btFault(bt: BluetoothRuntime, message: string): void {
    bt.lastError = message;
    if (bt.lastFault !== message) {
      bt.lastFault = message;
      this.emit({ type: 'console', level: 'warning', message: `Bluetooth ${bt.reference}: ${message}`, at: this.nowUs() });
      this.emit({ type: 'bluetooth', instanceId: bt.instanceId, direction: 'system', text: message, at: this.nowUs() });
    }
    this.lastComponentEmitCycle = -1;
    this.emitComponentStates(true);
  }

  /** Enfileira bytes que chegam ao pino RX do ATmega (via módulo). */
  private queueRxBytes(bytes: Uint8Array): void {
    if (!bytes.length) return;
    const merged = new Uint8Array(this.rxQueue.length + bytes.length);
    merged.set(this.rxQueue);
    merged.set(bytes, this.rxQueue.length);
    this.rxQueue = merged;
  }

  /** Bytes que o firmware escreve na UART e o módulo entrega ao host. */
  private routeBluetoothByte(byte: number): void {
    for (const bt of this.bluetooth.values()) {
      bt.txBytes++;
      if (!bt.txWired || !bt.power) continue;
      if (bt.mode === 'at') {
        if (byte === 0x0a) {
          const line = bt.atLine.replace(/\r$/, '').trim();
          bt.atLine = '';
          if (line) this.handleAtCommand(bt, line);
        } else if (byte !== 0x0d) {
          bt.atLine = bt.atLine.length < 160 ? bt.atLine + String.fromCharCode(byte) : '';
        }
        continue;
      }
      if (bt.txPending.length < 4096) bt.txPending.push(byte);
    }
  }

  private flushBluetoothHost(): void {
    for (const bt of this.bluetooth.values()) {
      if (!bt.txPending.length) continue;
      const bytes = Uint8Array.from(bt.txPending);
      bt.txPending = [];
      if (!bt.connected) {
        bt.droppedBytes += bytes.length;
        continue;
      }
      if (!this.bluetoothBaudOk(bt)) {
        bt.droppedBytes += bytes.length;
        this.btFault(bt, this.bluetoothBaudMessage(bt));
        continue;
      }
      const text = this.btDecoder.decode(bytes);
      if (!text) continue;
      if (bt.kind === 'ble') {
        for (const chunk of splitUtf8(text, 20)) {
          this.emit({ type: 'bluetooth', instanceId: bt.instanceId, direction: 'host', text: chunk, at: this.nowUs() });
        }
      } else {
        this.emit({ type: 'bluetooth', instanceId: bt.instanceId, direction: 'host', text, at: this.nowUs() });
      }
    }
  }

  private btRespond(bt: BluetoothRuntime, payload: string): void {
    if (!bt.txWired) {
      this.btFault(bt, 'TXD do módulo não chega em D0; a resposta AT não alcança o firmware.');
      return;
    }
    this.queueRxBytes(new TextEncoder().encode(payload));
    this.emit({ type: 'bluetooth', instanceId: bt.instanceId, direction: 'board', text: payload, at: this.nowUs() });
  }

  private handleAtCommand(bt: BluetoothRuntime, line: string): void {
    this.emit({ type: 'bluetooth', instanceId: bt.instanceId, direction: 'at', text: line, at: this.nowUs() });
    const respond = (payload: string) => this.btRespond(bt, payload);
    const upper = line.toUpperCase();
    if (!upper.startsWith('AT')) {
      respond('ERROR\r\n');
      return;
    }
    if (bt.kind === 'ble') {
      this.handleBleAt(bt, line, respond);
      return;
    }

    const withOk = (payload: string) => {
      respond(`${payload}\r\n`);
      respond('OK\r\n');
    };
    const model = bt.model;

    if (upper === 'AT') {
      respond('OK\r\n');
      return;
    }
    if (upper.startsWith('AT+NAME')) {
      const rest = line.slice(7);
      if (rest === '?') {
        withOk(`+NAME:${bt.name}`);
        return;
      }
      const next = rest.replace(/^=/, '').trim();
      if (!next) {
        respond('ERROR\r\n');
        return;
      }
      bt.name = next.slice(0, 32);
      respond('OK\r\n');
      return;
    }
    if (upper.startsWith('AT+PSWD') || (model === 'hc-06' && upper.startsWith('AT+PIN'))) {
      const offset = upper.startsWith('AT+PSWD') ? 7 : 6;
      const rest = line.slice(offset);
      if (rest === '?') {
        withOk(`+PSWD:${bt.pin}`);
        return;
      }
      const next = rest.replace(/^=/, '').trim();
      if (!/^\d{4}$/.test(next)) {
        respond('ERROR\r\n');
        return;
      }
      bt.pin = next;
      respond('OK\r\n');
      return;
    }
    if (upper.startsWith('AT+UART')) {
      const rest = line.slice(7);
      if (rest === '?') {
        withOk(`+UART:${bt.baud},0,0`);
        return;
      }
      const next = rest.replace(/^=/, '').split(',');
      const baud = Number(next[0]);
      if (!Number.isFinite(baud) || baud < 1200 || baud > 230400) {
        respond('ERROR\r\n');
        return;
      }
      bt.baud = Math.round(baud);
      respond('OK\r\n');
      return;
    }
    if (model === 'hc-06' && upper.startsWith('AT+BAUD')) {
      const rest = line.slice(7);
      if (rest === '?') {
        withOk(`+BAUD:${bt.baud}`);
        return;
      }
      const code = rest.replace(/^=/, '').trim();
      const map: Record<string, number> = { '1': 1200, '2': 2400, '3': 4800, '4': 9600, '5': 19200, '6': 38400, '7': 57600, '8': 115200, '9': 230400 };
      const baud = map[code];
      if (!baud) {
        respond('ERROR\r\n');
        return;
      }
      bt.baud = baud;
      respond(`OK${baud}\r\n`);
      return;
    }
    if (upper.startsWith('AT+ROLE')) {
      if (model === 'hc-06') {
        respond('ERROR\r\n');
        return;
      }
      if (line.slice(7) === '?') {
        withOk('+ROLE:0');
        return;
      }
      const next = line.slice(7).replace(/^=/, '').trim();
      if (next !== '0' && next !== '1') {
        respond('ERROR\r\n');
        return;
      }
      respond('OK\r\n');
      return;
    }
    if (upper.startsWith('AT+ADDR')) {
      withOk(`+ADDR:${bt.address}`);
      return;
    }
    if (upper.startsWith('AT+VERSION')) {
      withOk(`+VERSION:${model === 'hc-06' ? 'linvorV1.8' : '2.0-20100601'}`);
      return;
    }
    if (upper.startsWith('AT+STATE')) {
      withOk(`+STATE:${bt.connected ? 'CONNECTED' : 'INITIALIZED'}`);
      return;
    }
    if (upper.startsWith('AT+CLASS')) {
      withOk('+CLASS:0');
      return;
    }
    if (upper.startsWith('AT+IAC')) {
      withOk('+IAC:9E8B33');
      return;
    }
    if (upper.startsWith('AT+ORGL')) {
      bt.name = model === 'hc-06' ? 'HC-06' : 'HC-05';
      bt.pin = '1234';
      bt.baud = 9600;
      respond('OK\r\n');
      return;
    }
    if (upper.startsWith('AT+RESET')) {
      bt.connected = false;
      bt.hostName = null;
      this.setOverride(bt.instanceId, 'btConnected', false);
      respond('OK\r\n');
      return;
    }
    respond('ERROR\r\n');
  }

  private handleBleAt(
    bt: BluetoothRuntime,
    line: string,
    respond: (payload: string) => void,
  ): void {
    const upper = line.toUpperCase();
    if (upper === 'AT') {
      respond('OK\r\n');
      return;
    }
    const withOk = (payload: string) => {
      respond(`${payload}\r\n`);
      respond('OK\r\n');
    };
    if (upper.startsWith('AT+NAME')) {
      const rest = line.slice(7);
      if (rest === '?') {
        withOk(`+NAME=${bt.name}`);
        return;
      }
      const next = rest.replace(/^=/, '').trim();
      if (!next) {
        respond('ERROR\r\n');
        return;
      }
      bt.name = next.slice(0, 32);
      respond(`OK+Set:${bt.name}\r\n`);
      return;
    }
    if (upper.startsWith('AT+ADDR')) {
      withOk(`+ADDR=${bt.address}`);
      return;
    }
    if (upper.startsWith('AT+BAUD')) {
      const codes: Record<number, number> = { 0: 9600, 1: 19200, 2: 38400, 3: 57600, 4: 115200, 5: 4800, 6: 2400, 7: 1200, 8: 230400 };
      const rest = line.slice(7);
      if (rest === '?') {
        const code = Object.entries(codes).find(([, baud]) => baud === bt.baud)?.[0] ?? '0';
        withOk(`+BAUD=${code}`);
        return;
      }
      const code = Number(rest.replace(/^=/, '').trim());
      const baud = codes[code];
      if (!baud) {
        respond('ERROR\r\n');
        return;
      }
      bt.baud = baud;
      respond(`OK+Set:${code}\r\n`);
      return;
    }
    if (upper.startsWith('AT+NOTI')) {
      withOk('+NOTI=1');
      return;
    }
    if (upper.startsWith('AT+CHAR')) {
      withOk('+CHAR=FFE1');
      return;
    }
    if (upper.startsWith('AT+SERV')) {
      withOk('+SERV=FFE0');
      return;
    }
    if (upper.startsWith('AT+RESET')) {
      bt.connected = false;
      bt.hostName = null;
      this.setOverride(bt.instanceId, 'btConnected', false);
      respond('OK+RESET\r\n');
      return;
    }
    if (upper.startsWith('AT+RENEW')) {
      bt.name = 'VOLTIX-BLE';
      bt.baud = 9600;
      respond('OK+RENEW\r\n');
      return;
    }
    respond('ERROR\r\n');
  }

  tick(realElapsedMs: number): void {
    if (this.state !== 'running') return;
    const safeElapsed = Math.max(0, Math.min(100, realElapsedMs));
    const simMs = Math.min(200, safeElapsed * this.speed);
    const totalCycles = Math.round((simMs / 1000) * this.clockHz);
    let remaining = totalCycles;
    const chunk = Math.max(1, Math.round(this.clockHz / 1000));
    let guard = 0;

    try {
      while (remaining > 0 && this.state === 'running') {
        const cycles = Math.min(chunk, remaining);
        this.runCycles(cycles);
        remaining -= cycles;
        this.electricalStep();
        this.expireMotion();
        this.maybeFlush(guard++);
      }
      this.maybeFlush(guard);
    } catch (error) {
      this.fail(error instanceof Error ? error.message : String(error));
    }
  }

  getSimTimeUs(): number {
    return this.nowUs();
  }

  private runCycles(cycles: number): void {
    const target = this.cpu.cycles + cycles;
    let instructions = 0;
    while (this.cpu.cycles < target && this.state === 'running') {
      avrInstruction(this.cpu);
      this.cpu.tick();
      instructions++;
      if ((this.guardCounter++ & 0xff) === 0) {
        this.processEcho();
        this.feedSerial();
      }
      if (instructions > cycles * 4 + 100_000) {
        throw new Error('O firmware não está consumindo ciclos de CPU (loop de instrução anômalo).');
      }
    }
  }

  private nowUs(): number {
    return Math.round((this.cpu.cycles / this.clockHz) * 1_000_000);
  }

  private netId(instanceId: string, pinId: string): string | null {
    return this.netlist.pinToNet.get(`${instanceId}:${pinId}`) ?? null;
  }

  private findBoardPinOnNet(netId: string): string | null {
    for (const pin of this.board.pins) {
      if (!this.board.simulator?.pinMap[pin.id]) continue;
      if (this.boardPinToNet.get(pin.id) === netId) return pin.id;
    }
    return null;
  }

  private onPortChange(port: 'B' | 'C' | 'D', value: number, oldValue: number): void {
    const changed = value ^ oldValue;
    if (!changed) return;
    for (let bit = 0; bit < 8; bit++) {
      if (!(changed & (1 << bit))) continue;
      const pinId = this.reversePin.get(`${port}${bit}`);
      if (!pinId) continue;
      const ps = this.ports[port].pinState(bit);
      const high = ps === PinState.High;
      const low = ps === PinState.Low;
      if (!high && !low) continue;
      this.recordTransition(pinId, high, this.cpu.cycles);
      const stepper = this.stepperPinMap.get(pinId);
      if (stepper) {
        const runtime = this.steppers.get(stepper.instanceId);
        if (runtime) {
          runtime.inputs[stepper.index] = high;
          this.updateStepper(runtime);
        }
      }
      if (high) {
        this.pulseStart.set(pinId, this.cpu.cycles);
        this.onTriggerPinHigh(pinId);
      } else {
        const start = this.pulseStart.get(pinId);
        this.pulseStart.delete(pinId);
        if (start !== undefined) this.onPulseComplete(pinId, start, this.cpu.cycles);
      }
    }
  }

  private recordTransition(pinId: string, value: boolean, cycle: number): void {
    this.digitalBuffer.push({ t: Math.round((cycle / this.clockHz) * 1_000_000), pin: pinId, value });
    if (this.digitalBuffer.length > 6000) {
      this.digitalBuffer.shift();
      this.digitalDropped++;
    }
    const net = this.boardPinToNet.get(pinId);
    if (net) {
      const list = this.netTransitions.get(net) ?? [];
      list.push(cycle);
      if (list.length > 48) list.shift();
      this.netTransitions.set(net, list);
    }
  }

  private onPulseComplete(pinId: string, startCycle: number, endCycle: number): void {
    const widthUs = ((endCycle - startCycle) / this.clockHz) * 1_000_000;
    const net = this.boardPinToNet.get(pinId);
    if (!net) return;
    for (const servo of this.servoStates.values()) {
      if (servo.signalNet !== net) continue;
      if (widthUs < 200 || widthUs > 3500) continue;
      const instance = this.circuit.instances.find((i) => i.id === servo.instanceId);
      const props = instance?.properties ?? {};
      const pulseMin = Number(props.pulseMin ?? 500);
      const pulseMax = Number(props.pulseMax ?? 2400);
      const maxAngle = Number(props.maxAngle ?? 180);
      const span = Math.max(1, pulseMax - pulseMin);
      const angle = Math.max(0, Math.min(maxAngle, ((widthUs - pulseMin) / span) * maxAngle));
      servo.angle = Math.round(angle);
      servo.pulseUs = Math.round(widthUs);
      servo.lastPulseCycle = endCycle;
    }
  }

  private onTriggerPinHigh(pinId: string): void {
    const net = this.boardPinToNet.get(pinId);
    if (!net) return;
    if (this.cpu.cycles - this.lastEchoTriggerCycle < this.clockHz * 0.05) return;

    for (const instance of this.circuit.instances) {
      const part = getPart(instance.componentId);
      if (part?.simulationModel !== 'hcsr04') continue;
      const trigNet = this.netId(instance.id, 'TRIG');
      if (trigNet !== net) continue;
      const echoNet = this.netId(instance.id, 'ECHO');
      if (!echoNet) continue;
      const echoPinId = this.findBoardPinOnNet(echoNet);
      const mapping = echoPinId ? this.board.simulator?.pinMap[echoPinId] : null;
      const rawDistance = Number(this.propertyOverrides.get(instance.id)?.distanceCm ?? instance.properties.distanceCm ?? 35);
      const min = Number(instance.properties.rangeMinCm ?? 2);
      const max = Number(instance.properties.rangeMaxCm ?? 400);
      const distanceCm = Math.max(min, Math.min(max, rawDistance));
      const latencyUs = 300;
      const widthUs = (2 * (distanceCm / 100)) / 343 * 1_000_000;
      this.pendingEcho = {
        triggeredAtCycle: this.cpu.cycles,
        highAtCycle: this.cpu.cycles + Math.round((latencyUs / 1_000_000) * this.clockHz),
        lowAtCycle: this.cpu.cycles + Math.round(((latencyUs + widthUs) / 1_000_000) * this.clockHz),
        high: false,
        boardPinId: echoPinId,
        port: mapping?.port ?? null,
        bit: mapping?.bit ?? null,
        distanceCm,
      };
      this.distanceStates.set(instance.id, { distanceCm, echoHigh: false });
      this.lastEchoTriggerCycle = this.cpu.cycles;
      this.emit({
        type: 'console',
        level: 'info',
        message: `HC-SR04: disparo recebido; eco calculado para ${distanceCm.toFixed(1)} cm.`,
        at: this.nowUs(),
      });
      break;
    }
  }

  private processEcho(): void {
    const echo = this.pendingEcho;
    if (!echo || echo.port === null || echo.bit === null) return;
    const port = this.ports[echo.port];
    if (!echo.high && this.cpu.cycles >= echo.highAtCycle) {
      echo.high = true;
      port.setPin(echo.bit, true);
      for (const [id, state] of this.distanceStates) this.distanceStates.set(id, { ...state, echoHigh: true });
    }
    if (echo.high && this.cpu.cycles >= echo.lowAtCycle) {
      port.setPin(echo.bit, false);
      for (const [id, state] of this.distanceStates) this.distanceStates.set(id, { ...state, echoHigh: false });
      this.pendingEcho = null;
    }
  }

  private feedSerial(): void {
    if (!this.rxQueue.length || !this.usart.rxEnable) return;
    while (this.rxQueue.length && this.usart.writeByte(this.rxQueue[0]!)) {
      this.rxQueue = this.rxQueue.slice(1);
    }
  }

  private flushSerial(): void {
    this.lastSerialFlushCycle = this.cpu.cycles;
    if (this.txBytes.length) {
      const bytes = Uint8Array.from(this.txBytes);
      this.txBytes = [];
      const text = this.txDecoder.decode(bytes, { stream: true });
      if (text) this.emit({ type: 'serial', direction: 'tx', text, at: this.nowUs() });
    }
    this.flushBluetoothHost();
  }

  private electricalStep(): void {
    const groundNet = this.findGroundNet();
    const drives = new Map<string, number>();
    const pullups = new Set<string>();
    const pins: BoardPinRuntime[] = [];

    for (const [pinId, info] of this.boardPinInfo) {
      const net = this.boardPinToNet.get(pinId) ?? null;
      if (!info.port || info.bit === undefined) continue;
      const ps = this.ports[info.port].pinState(info.bit);
      const isOutput = ps === PinState.High || ps === PinState.Low;
      if (isOutput && net) drives.set(net, ps === PinState.High ? this.vcc : 0);
      if (ps === PinState.InputPullUp && net) pullups.add(net);
      pins.push({
        pin: pinId,
        label: info.label,
        mode: isOutput ? 'OUTPUT' : ps === PinState.InputPullUp ? 'INPUT_PULLUP' : 'INPUT',
        value: isOutput ? ps === PinState.High : ps === PinState.InputPullUp,
        voltage: null,
        netId: net,
        role: info.role,
      });
    }

    for (const pin of this.board.pins) {
      if (pin.role !== 'power') continue;
      const net = this.boardPinToNet.get(pin.id);
      if (!net) continue;
      const label = pin.label.toUpperCase();
      if (label === '5V' || label === 'IOREF') drives.set(net, 5);
      if (label === '3V3') drives.set(net, 3.3);
    }

    const result = solveDc({
      circuit: this.circuit,
      netlist: this.netlist,
      groundNetId: groundNet,
      drives,
      pullupNets: pullups,
      vccVoltage: this.vcc,
      buttonStates: this.buttons,
      propertyOverrides: this.propertyOverrides,
    });

    this.applySolverResult(result, pins);
  }

  private applySolverResult(result: DcResult, pins: BoardPinRuntime[]): void {
    if (!result.ok) {
      const message = result.errors.join(' ');
      if (message !== this.lastDcErrors) {
        this.lastDcErrors = message;
        this.emit({ type: 'console', level: 'error', message: `Solver elétrico: ${message}`, at: this.nowUs() });
      }
      this.solveError = true;
    } else if (this.solveError) {
      this.solveError = false;
      this.emit({ type: 'console', level: 'info', message: 'Solver elétrico voltou a convergir.', at: this.nowUs() });
    }
    const unsupported = result.unsupported.join(' ');
    if (unsupported && unsupported !== this.lastDcUnsupported) {
      this.lastDcUnsupported = unsupported;
      this.emit({ type: 'console', level: 'warning', message: unsupported, at: this.nowUs() });
    }

    for (const pin of pins) {
      if (pin.mode === 'OUTPUT') continue;
      const info = this.boardPinInfo.get(pin.pin);
      if (!info?.port || info.bit === undefined) continue;
      if (pin.netId && this.sensorEchoNets.has(pin.netId)) {
        // O HC-SR04 dirige este nó digitalmente; o solver DC não deve sobrescrever o eco.
        const high = this.pendingEcho?.high === true;
        pin.value = high;
        this.ports[info.port].setPin(info.bit, high);
        continue;
      }
      let high = pin.mode === 'INPUT_PULLUP';
      if (pin.netId) {
        const v = result.voltages.get(pin.netId);
        if (v !== null && v !== undefined) high = v >= this.vcc * 0.5;
      }
      this.ports[info.port].setPin(info.bit, high);
      pin.value = high;
      pin.voltage = pin.netId ? result.voltages.get(pin.netId) ?? null : null;
    }

    for (const pin of this.analogPins) {
      const v = pin.netId ? result.voltages.get(pin.netId) : null;
      this.adc.channelValues[pin.channel] = v === null || v === undefined ? 0 : Math.max(0, Math.min(this.vcc, v));
    }

    this.lastLeds = result.leds;
    this.lastLedChannels = result.ledChannels;
    this.lastResistors = result.resistors;
    this.lastRelays = result.relays;
    this.lastVoltages = result.voltages;

    for (const instance of this.circuit.instances) {
      const part = getPart(instance.componentId);
      if (!part) continue;
      const channels = LED_CHANNELS[part.simulationModel];
      if (!channels) continue;
      const intensity = Number(this.propertyOverrides.get(instance.id)?.intensity ?? instance.properties.intensity ?? 1);
      const nominal = Math.max(0.001, Number(instance.properties.nominalCurrent ?? 20) / 1000);
      for (const channel of channels) {
        const led = result.ledChannels.get(`${instance.id}:${channel}`);
        const raw = led?.currentA != null ? Math.min(1.6, led.currentA / nominal) * intensity : 0;
        const key = `${instance.id}:${channel}`;
        const prev = this.ledBrightness.get(key) ?? 0;
        this.ledBrightness.set(key, prev + (raw - prev) * 0.25);
      }
    }

    this.lastPins = pins;
    if (this.cpu.cycles - this.lastPinEmitCycle > this.clockHz * 0.1) {
      this.lastPinEmitCycle = this.cpu.cycles;
      this.emitPins(false);
    }
    if (this.cpu.cycles - this.lastComponentEmitCycle > this.clockHz * 0.05) {
      this.lastComponentEmitCycle = this.cpu.cycles;
      this.emitComponentStates(false);
    }
    if (this.cpu.cycles - this.lastVoltageEmitCycle > this.clockHz * 0.2) {
      this.lastVoltageEmitCycle = this.cpu.cycles;
      this.emitVoltages(result);
    }
    if (this.cpu.cycles - this.lastDigitalFlushCycle > this.clockHz * 0.05) {
      this.lastDigitalFlushCycle = this.cpu.cycles;
      this.emitDigital();
    }
    if (this.cpu.cycles - this.lastMetricsCycle > this.clockHz * 0.25) {
      this.lastMetricsCycle = this.cpu.cycles;
      this.emit({
        type: 'metrics',
        cycles: this.cpu.cycles,
        simTimeUs: this.nowUs(),
        realtimeRatio: this.realtimeRatio(),
        at: this.nowUs(),
      });
    }
  }

  private findGroundNet(): string | null {
    for (const pin of this.board.pins) {
      if (pin.role !== 'ground') continue;
      const net = this.boardPinToNet.get(pin.id);
      if (net) return net;
    }
    return null;
  }

  private emitPins(force: boolean): void {
    const pins = this.lastPins;
    const json = JSON.stringify(pins);
    if (!force && json === this.lastPinJson) return;
    this.lastPinJson = json;
    this.emit({ type: 'pins', pins, at: this.nowUs() });
  }

  private channelBrightness(instanceId: string, channel: string): number {
    return Math.max(0, Math.min(1.6, this.ledBrightness.get(`${instanceId}:${channel}`) ?? 0));
  }

  private emitComponentStates(force: boolean): void {
    const states: ComponentRuntimeState[] = [];
    for (const instance of this.circuit.instances) {
      const part = getPart(instance.componentId);
      if (!part) continue;
      if (part.simulationModel === 'led') {
        const brightness = this.channelBrightness(instance.id, 'main');
        const led = this.lastLeds.get(instance.id);
        states.push({
          type: 'led',
          instanceId: instance.id,
          brightness,
          currentA: led?.currentA ?? null,
          voltage: led?.voltage ?? null,
          on: brightness > 0.04,
          overcurrent: led?.overcurrent ?? false,
        });
      } else if (part.simulationModel === 'rgb-led') {
        const channels = {
          r: this.channelBrightness(instance.id, 'r'),
          g: this.channelBrightness(instance.id, 'g'),
          b: this.channelBrightness(instance.id, 'b'),
        };
        states.push({
          type: 'rgb-led',
          instanceId: instance.id,
          channels,
          on: Math.max(channels.r, channels.g, channels.b) > 0.04,
        });
      } else if (part.simulationModel === 'seven-segment') {
        const segments = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'dp'].filter(
          (channel) => this.channelBrightness(instance.id, channel) > 0.04,
        );
        states.push({
          type: 'seven-segment',
          instanceId: instance.id,
          segments,
          on: segments.length > 0,
        });
      } else if (part.simulationModel === 'traffic-light') {
        const channels = {
          r: this.channelBrightness(instance.id, 'r'),
          g: this.channelBrightness(instance.id, 'g'),
          b: this.channelBrightness(instance.id, 'y'),
        };
        states.push({
          type: 'traffic-light',
          instanceId: instance.id,
          channels,
          on: Math.max(channels.r, channels.g, channels.b) > 0.04,
        });
      } else if (part.simulationModel === 'buzzer') {
        const plusNet = this.netId(instance.id, '1');
        const minusNet = this.netId(instance.id, '2');
        const plus = plusNet ? this.lastVoltages.get(plusNet) ?? null : null;
        const minus = minusNet ? this.lastVoltages.get(minusNet) ?? null : null;
        const isActive = part.id === 'buzzer-active';
        let on = false;
        let frequencyHz: number | null = null;
        if (isActive) {
          on = plus !== null && minus !== null && plus - minus >= 2.5;
          frequencyHz = on ? Number(instance.properties.toneHz ?? 2300) : null;
        } else {
          const transitions = plusNet ? this.netTransitions.get(plusNet) ?? [] : [];
          const recent = transitions.filter((cycle) => this.cpu.cycles - cycle < this.clockHz * 0.1);
          if (recent.length >= 4) {
            const span = recent[recent.length - 1]! - recent[0]!;
            const periods = (recent.length - 1) / 2;
            if (span > 0 && periods > 0) frequencyHz = this.clockHz / (span / periods);
            on = frequencyHz !== null && frequencyHz > 20;
          }
        }
        states.push({ type: 'buzzer', instanceId: instance.id, on, frequencyHz, kind: isActive ? 'active' : 'passive' });
      } else if (part.simulationModel === 'relay') {
        states.push({ type: 'relay', instanceId: instance.id, energized: this.lastRelays.get(instance.id) ?? false });
      } else if (part.simulationModel === 'pir') {
        const motion = Boolean(
          this.propertyOverrides.get(instance.id)?.motionActive ??
            instance.properties.motion ??
            false,
        );
        states.push({ type: 'pir', instanceId: instance.id, motion });
      } else if (part.simulationModel === 'flame' || part.simulationModel === 'soil') {
        const aoNet = this.netId(instance.id, 'AO');
        const doNet = this.netId(instance.id, 'DO');
        const voltage = aoNet ? this.lastVoltages.get(aoNet) ?? null : null;
        const digitalVoltage = doNet ? this.lastVoltages.get(doNet) ?? null : null;
        const value = Number(
          this.propertyOverrides.get(instance.id)?.[part.simulationModel === 'flame' ? 'flameLevel' : 'moisture'] ??
            instance.properties[part.simulationModel === 'flame' ? 'flameLevel' : 'moisture'] ??
            0,
        );
        states.push({
          type: 'analog-sensor',
          instanceId: instance.id,
          kind: part.simulationModel,
          value,
          voltage,
          digital: (digitalVoltage ?? 0) >= this.vcc * 0.5,
        });
      } else if (part.simulationModel === 'joystick') {
        states.push({
          type: 'joystick',
          instanceId: instance.id,
          x: Number(this.propertyOverrides.get(instance.id)?.x ?? instance.properties.x ?? 50),
          y: Number(this.propertyOverrides.get(instance.id)?.y ?? instance.properties.y ?? 50),
          pressed: Boolean(this.propertyOverrides.get(instance.id)?.pressed ?? instance.properties.pressed ?? false),
        });
      } else if (part.simulationModel === 'keypad') {
        states.push({ type: 'keypad', instanceId: instance.id, key: this.keypadKeys.get(instance.id) ?? null });
      } else if (part.simulationModel === 'rotary-encoder') {
        const encoder = this.encoders.get(instance.id);
        states.push({
          type: 'rotary-encoder',
          instanceId: instance.id,
          position: encoder?.position ?? 0,
          phase: encoder?.phase ?? 0,
          pressed: encoder?.pressed ?? false,
        });
      } else if (part.simulationModel === 'stepper') {
        const stepper = this.steppers.get(instance.id);
        states.push({
          type: 'stepper',
          instanceId: instance.id,
          angle: stepper?.angle ?? 0,
          steps: stepper?.steps ?? 0,
        });
      } else if (part.simulationModel === 'bluetooth-classic' || part.simulationModel === 'bluetooth-ble') {
        const bt = this.bluetooth.get(instance.id);
        if (!bt) continue;
        this.refreshBluetoothWiring(bt);
        states.push({
          type: 'bluetooth',
          instanceId: instance.id,
          kind: bt.kind,
          mode: bt.mode,
          connected: bt.connected,
          advertising: bt.mode === 'data' && !bt.connected,
          deviceName: bt.name,
          address: bt.address,
          pin: bt.pin,
          baud: bt.baud,
          baudOk: this.bluetoothBaudOk(bt),
          wiring: {
            tx: bt.txWired,
            rx: bt.rxWired,
            power: bt.power,
            txPin: bt.txPin,
            rxPin: bt.rxPin,
          },
          txBytes: bt.txBytes,
          rxBytes: bt.rxBytes,
          droppedBytes: bt.droppedBytes,
          lastError: bt.lastError,
        });
      } else if (part.simulationModel === 'pushbutton') {
        states.push({
          type: 'button',
          instanceId: instance.id,
          pressed: this.buttons.get(instance.id) ?? Boolean(instance.properties.pressed),
        });
      } else if (part.simulationModel === 'servo') {
        const servo = this.servoStates.get(instance.id);
        states.push({
          type: 'servo',
          instanceId: instance.id,
          angle: servo?.angle ?? 0,
          pulseUs: servo?.pulseUs ?? null,
        });
      } else if (part.simulationModel === 'hcsr04') {
        const d = this.distanceStates.get(instance.id);
        states.push({
          type: 'hcsr04',
          instanceId: instance.id,
          distanceCm: d?.distanceCm ?? Number(instance.properties.distanceCm ?? 35),
          echoHigh: d?.echoHigh ?? false,
        });
      } else if (part.simulationModel === 'resistor') {
        const r = this.lastResistors.get(instance.id);
        states.push({
          type: 'resistor',
          instanceId: instance.id,
          currentA: r?.currentA ?? null,
          powerW: r?.powerW ?? null,
          overpower: r?.overpower ?? false,
        });
      }
    }
    const json = JSON.stringify(states);
    if (!force && json === this.lastComponentJson) return;
    this.lastComponentJson = json;
    this.emit({ type: 'components', states, at: this.nowUs() });
  }

  private emitVoltages(result: DcResult): void {
    const labels: Record<string, string[]> = {};
    const voltages: Record<string, number | null> = {};
    let count = 0;
    for (const net of this.netlist.nets) {
      const meaningful = net.pins.some((p) => {
        const part = getPart(p.componentId);
        return part?.category === 'boards' || (part && part.id !== 'breadboard-830');
      });
      if (!meaningful) continue;
      voltages[net.id] = result.voltages.get(net.id) ?? null;
      labels[net.id] = net.labels.length ? net.labels : [net.name];
      if (++count >= 80) break;
    }
    this.emit({ type: 'voltages', voltages, labels, at: this.nowUs() });
  }

  private emitDigital(): void {
    if (!this.digitalBuffer.length) return;
    const samples = this.digitalBuffer;
    this.digitalBuffer = [];
    const dropped = this.digitalDropped;
    this.digitalDropped = 0;
    this.emit({ type: 'digital', samples, dropped, at: this.nowUs() });
  }

  private maybeFlush(guard: number): void {
    void guard;
    if (this.cpu.cycles - this.lastSerialFlushCycle > this.clockHz * 0.02) this.flushSerial();
    if (this.cpu.cycles - this.lastPinEmitCycle > this.clockHz * 0.1) {
      this.lastPinEmitCycle = this.cpu.cycles;
      this.emitPins(false);
    }
    if (this.cpu.cycles - this.lastComponentEmitCycle > this.clockHz * 0.05) {
      this.lastComponentEmitCycle = this.cpu.cycles;
      this.emitComponentStates(false);
    }
    if (this.cpu.cycles - this.lastDigitalFlushCycle > this.clockHz * 0.05) {
      this.lastDigitalFlushCycle = this.cpu.cycles;
      this.emitDigital();
    }
  }

  private realtimeRatio(): number {
    const wall = Date.now() - this.metricsBase.wall;
    const sim = (this.cpu.cycles / this.clockHz) * 1000 - this.metricsBase.simUs / 1000;
    if (wall <= 0) return 1;
    return sim / wall;
  }

  private fail(message: string): void {
    this.state = 'failed';
    this.flushSerial();
    this.emit({ type: 'error', message, at: this.nowUs() });
    this.emit({ type: 'state', state: 'failed', reason: message, at: this.nowUs() });
  }

  private emit(event: SimulationEvent): void {
    try {
      this.onEvent(event);
    } catch {
      // Consumidor desconectado não derruba o runtime.
    }
  }
}
