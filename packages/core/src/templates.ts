import type { Circuit, FirmwareProject } from './types.js';
import { addInstance, addWire, createCircuit, starterFirmware } from './circuit/factory.js';
import { BREADBOARD_830 } from './components/breadboard.js';

export interface FirmwareExample {
  id: string;
  title: string;
  description: string;
  boards: string[];
  level: 'iniciante' | 'intermediario' | 'avancado';
  code: string;
  notes?: string;
}

export const FIRMWARE_EXAMPLES: FirmwareExample[] = [
  {
    id: 'blink',
    title: 'Blink — LED integrado',
    description: 'Pisca o LED da placa no pino 13 e publica o estado no monitor serial.',
    boards: ['arduino-uno-r3', 'arduino-nano'],
    level: 'iniciante',
    code: `// Blink — LED integrado (D13)
void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
  Serial.begin(9600);
  Serial.println("Blink iniciado");
}

void loop() {
  digitalWrite(LED_BUILTIN, HIGH);
  Serial.println("LED ON");
  delay(500);
  digitalWrite(LED_BUILTIN, LOW);
  Serial.println("LED OFF");
  delay(500);
}
`,
  },
  {
    id: 'button',
    title: 'Botão com pull-up',
    description: 'Lê um botão no pino 2 com pull-up interno e aciona o LED do pino 9.',
    boards: ['arduino-uno-r3', 'arduino-nano'],
    level: 'iniciante',
    code: `// Botão (D2, pull-up interno) aciona LED (D9)
constexpr uint8_t BUTTON_PIN = 2;
constexpr uint8_t LED_PIN = 9;
bool lastPressed = false;

void setup() {
  pinMode(BUTTON_PIN, INPUT_PULLUP);
  pinMode(LED_PIN, OUTPUT);
  Serial.begin(9600);
  Serial.println("Aguardando botão...");
}

void loop() {
  bool pressed = digitalRead(BUTTON_PIN) == LOW;
  digitalWrite(LED_PIN, pressed ? HIGH : LOW);
  if (pressed != lastPressed) {
    Serial.println(pressed ? "pressionado" : "solto");
    lastPressed = pressed;
  }
  delay(20);
}
`,
    notes: 'Ligue o botão entre D2 e GND. Não use resistor externo quando INPUT_PULLUP estiver ativo.',
  },
  {
    id: 'pwm-fade',
    title: 'PWM — fade no LED',
    description: 'Usa analogWrite no pino 9 para variar a intensidade do LED.',
    boards: ['arduino-uno-r3', 'arduino-nano'],
    level: 'iniciante',
    code: `// Fade PWM no pino 9 (OC1A)
constexpr uint8_t LED_PIN = 9;

void setup() {
  pinMode(LED_PIN, OUTPUT);
}

void loop() {
  for (int duty = 0; duty <= 255; duty += 5) {
    analogWrite(LED_PIN, duty);
    delay(15);
  }
  for (int duty = 255; duty >= 0; duty -= 5) {
    analogWrite(LED_PIN, duty);
    delay(15);
  }
}
`,
  },
  {
    id: 'serial-echo',
    title: 'Echo serial',
    description: 'Devolve pela serial cada caractere recebido — teste do monitor serial.',
    boards: ['arduino-uno-r3', 'arduino-nano'],
    level: 'iniciante',
    code: `void setup() {
  Serial.begin(9600);
  Serial.println("Echo pronto. Digite algo.");
}

void loop() {
  if (Serial.available() > 0) {
    char c = Serial.read();
    Serial.print("recebido: ");
    Serial.println(c);
  }
}
`,
  },
  {
    id: 'ultrasonic',
    title: 'HC-SR04 — distância',
    description: 'Mede a distância e publica em centímetros a cada 250 ms.',
    boards: ['arduino-uno-r3', 'arduino-nano'],
    level: 'intermediario',
    code: `constexpr uint8_t TRIG = 9;
constexpr uint8_t ECHO = 10;

void setup() {
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
  Serial.begin(9600);
}

void loop() {
  digitalWrite(TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG, LOW);
  unsigned long duration = pulseIn(ECHO, HIGH, 30000);
  float cm = duration * 0.0343f / 2.0f;
  Serial.print("distancia_cm=");
  Serial.println(cm, 1);
  delay(250);
}
`,
    notes: 'O HC-SR04 precisa de 5 V. O ECHO é 5 V; em placas de 3,3 V use divisor de tensão.',
  },
];

export interface ProjectTemplate {
  id: string;
  name: string;
  description: string;
  boardId: string;
  level: 'iniciante' | 'intermediario';
  minutes: number;
  isCircuitTemplate: boolean;
  build: () => { circuit: Circuit; firmware: FirmwareProject };
}

const LED_FIRMWARE = `// LED externo no pino 9 com resistor em série
constexpr uint8_t LED_PIN = 9;

void setup() {
  pinMode(LED_PIN, OUTPUT);
  Serial.begin(9600);
  Serial.println("VOLTIX LED externo");
}

void loop() {
  digitalWrite(LED_PIN, HIGH);
  Serial.println("LED ligado");
  delay(700);
  digitalWrite(LED_PIN, LOW);
  Serial.println("LED desligado");
  delay(700);
}
`;

const BUTTON_FIRMWARE = `// Botão no pino 2 (pull-up) aciona o LED externo no pino 9
constexpr uint8_t BUTTON_PIN = 2;
constexpr uint8_t LED_PIN = 9;
bool lastPressed = false;

void setup() {
  pinMode(BUTTON_PIN, INPUT_PULLUP);
  pinMode(LED_PIN, OUTPUT);
  Serial.begin(9600);
  Serial.println("Pressione o botão");
}

void loop() {
  bool pressed = digitalRead(BUTTON_PIN) == LOW;
  digitalWrite(LED_PIN, pressed ? HIGH : LOW);
  if (pressed != lastPressed) {
    Serial.println(pressed ? "botão pressionado" : "botão solto");
    lastPressed = pressed;
  }
  delay(20);
}
`;

function firmware(entry: string, code: string): FirmwareProject {
  return { entryFile: entry, files: [{ path: entry, content: code }], libraries: [] };
}

function baseUnoCircuit(): Circuit {
  return createCircuit('arduino-uno-r3');
}

function addBreadboard(circuit: Circuit) {
  return addInstance(circuit, BREADBOARD_830.id, {
    position: { x: 0, y: 0, z: 75 },
    reference: 'BB1',
  }).instance;
}

function addLedCircuit(circuit: Circuit, options: { ledColumn?: number; y?: number } = {}) {
  const board = circuit.instances.find((i) => i.id === circuit.boardInstanceId)!;
  const bb = addBreadboard(circuit);
  const y = options.y ?? 8.25;
  const colA = options.ledColumn ?? 21;
  const bbZ = bb.position.z;
  const rowZ = -2.54;

  const resistor = addInstance(circuit, 'resistor', {
    position: { x: -40.64, y, z: bbZ + rowZ },
    properties: { resistance: 220 },
    reference: 'R1',
  }).instance;
  const led = addInstance(circuit, 'led-5mm', {
    position: { x: (colA - 32) * 2.54 + 1.27, y, z: bbZ + rowZ },
    properties: { color: 'red', forwardVoltage: 2.0, nominalCurrent: 20 },
    reference: 'LED1',
  }).instance;

  addWire(circuit, { instanceId: board.id, pinId: 'D9' }, { instanceId: resistor.id, pinId: '1' }, '#1f5eff');
  addWire(circuit, { instanceId: resistor.id, pinId: '2' }, { instanceId: led.id, pinId: 'A' }, '#e08a2e');
  addWire(circuit, { instanceId: led.id, pinId: 'K' }, { instanceId: bb.id, pinId: 'BN25' }, '#20242c');
  addWire(circuit, { instanceId: board.id, pinId: 'GND_D' }, { instanceId: bb.id, pinId: 'BN25' }, '#20242c');
  return { bb, resistor, led };
}

export const PROJECT_TEMPLATES: ProjectTemplate[] = [
  {
    id: 'blink-board',
    name: 'Primeiro blink',
    description: 'Só a placa e o LED integrado. O caminho mais curto entre abrir o projeto e ver firmware real executando.',
    boardId: 'arduino-uno-r3',
    level: 'iniciante',
    minutes: 5,
    isCircuitTemplate: false,
    build: () => ({ circuit: baseUnoCircuit(), firmware: starterFirmware('arduino-uno-r3') }),
  },
  {
    id: 'led-externo',
    name: 'LED externo com resistor',
    description: 'Protoboard, resistor de 220 Ω e LED no pino 9. Montagem pronta para compilar e simular.',
    boardId: 'arduino-uno-r3',
    level: 'iniciante',
    minutes: 10,
    isCircuitTemplate: true,
    build: () => {
      const circuit = baseUnoCircuit();
      addLedCircuit(circuit);
      return { circuit, firmware: firmware('sketch.ino', LED_FIRMWARE) };
    },
  },
  {
    id: 'botao-led',
    name: 'Botão controla LED',
    description: 'Botão com pull-up no pino 2 e LED no pino 9. Use o modo interativo para pressionar e observar a resposta.',
    boardId: 'arduino-uno-r3',
    level: 'iniciante',
    minutes: 15,
    isCircuitTemplate: true,
    build: () => {
      const circuit = baseUnoCircuit();
      const { bb } = addLedCircuit(circuit);
      const board = circuit.instances.find((i) => i.id === circuit.boardInstanceId)!;
      const button = addInstance(circuit, 'pushbutton-6mm', {
        position: { x: 25, y: 8.25, z: bb.position.z },
        reference: 'SW1',
      }).instance;
      addWire(circuit, { instanceId: board.id, pinId: 'D2' }, { instanceId: button.id, pinId: '1' }, '#2f9e6b');
      addWire(circuit, { instanceId: button.id, pinId: '3' }, { instanceId: bb.id, pinId: 'BN25' }, '#20242c');
      return { circuit, firmware: firmware('sketch.ino', BUTTON_FIRMWARE) };
    },
  },
];

export function templateForBoard(templateId: string, boardId: 'arduino-uno-r3' | 'arduino-nano'): ProjectTemplate | undefined {
  const template = PROJECT_TEMPLATES.find((t) => t.id === templateId);
  if (!template) return undefined;
  if (boardId === 'arduino-nano' && template.id === 'blink-board') {
    return {
      ...template,
      boardId,
      build: () => ({ circuit: createCircuit('arduino-nano'), firmware: starterFirmware('arduino-nano') }),
    };
  }
  return template;
}
