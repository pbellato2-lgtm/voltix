/**
 * Catálogo do Laboratório USB.
 *
 * Cada dispositivo é um modelo comportamental: VID/PID, modos expostos ao
 * host, limite de script, payload inicial e limitações declaradas. Nada aqui
 * interage com o hardware real — o host é simulado no navegador.
 */

export type UsbDeviceId = 'rubber-ducky' | 'omg-cable' | 'bash-bunny' | 'digispark' | 'usb-killer';

export type UsbDeviceKind = 'hid' | 'hid-wifi' | 'hid-storage' | 'power';

export interface UsbDeviceDef {
  id: UsbDeviceId;
  name: string;
  short: string;
  kind: UsbDeviceKind;
  vendorId: number;
  productId: number;
  manufacturer: string;
  product: string;
  serial: string;
  maxScriptBytes: number;
  keyDelayMs: number;
  defaultScript: string;
  capabilities: string[];
  limitations: string[];
}

const DUCKY_DEFAULT = `REM Hello world — USB Rubber Ducky
DELAY 900
STRINGLN Hello from VOLTIX USB Lab!
DELAY 500
GUI r
DELAY 700
STRINGLN notepad
ENTER
DELAY 900
STRINGLN Digitado por um payload DuckyScript.
`;

const OMG_DEFAULT = `REM O.MG Cable — payload HID + gatilho remoto
DEFAULT_DELAY 30
DELAY 600
GUI r
DELAY 800
STRINGLN powershell -NoProfile -Command "Write-Host 'O.MG connected'"
ENTER
DELAY 900
STRINGLN whoami
ENTER
`;

const BUNNY_DEFAULT = `REM Bash Bunny — modo HID
DELAY 700
GUI r
DELAY 700
STRINGLN cmd
ENTER
DELAY 900
STRINGLN hostname
ENTER
DELAY 400
STRINGLN whoami
ENTER
`;

const DIGISPARK_DEFAULT = `REM Digispark — payload curto
DELAY 1200
STRINGLN Hello from ATtiny85!
ENTER
`;

const KILLER_DEFAULT = `REM USB Killer — modelo de bancada
REM Não há DuckyScript: o dispositivo é modelado por estado elétrico.
`;

export const USB_DEVICES: UsbDeviceDef[] = [
  {
    id: 'rubber-ducky',
    name: 'USB Rubber Ducky',
    short: 'HID clássico da Hak5',
    kind: 'hid',
    vendorId: 0x03eb,
    productId: 0x2402,
    manufacturer: 'Hak5',
    product: 'USB Rubber Ducky',
    serial: 'DUCKY-0001',
    maxScriptBytes: 131_072,
    keyDelayMs: 0,
    defaultScript: DUCKY_DEFAULT,
    capabilities: [
      'HID keyboard: envia relatórios USB reais (modificador + até 6 keycodes).',
      'DuckyScript 1.0: STRING, DELAY, DEFAULT_DELAY, REPEAT, combos e teclas especiais.',
      'MicroSD: o script é lido antes da enumeração; o limite é aplicado ao buffer.',
    ],
    limitations: [
      'O host é simulado no navegador; nenhuma tecla chega ao seu sistema operacional.',
      'Layout US: caracteres fora do mapa ASCII são ignorados com aviso no compilador.',
      'Não há mouse, armazenamento ou Wi-Fi no modelo do Ducky original.',
    ],
  },
  {
    id: 'omg-cable',
    name: 'O.MG Cable',
    short: 'Cabo HID com Wi-Fi e keylogger',
    kind: 'hid-wifi',
    vendorId: 0x16d0,
    productId: 0x0f0f,
    manufacturer: 'MG',
    product: 'USB Cable',
    serial: 'OMG-0420',
    maxScriptBytes: 32_768,
    keyDelayMs: 10,
    defaultScript: OMG_DEFAULT,
    capabilities: [
      'HID keyboard com os mesmos relatórios do Ducky.',
      'Gatilho remoto Wi-Fi: execute o payload sem tocar no cabo.',
      'Keylogger: registra o que for digitado no host simulado enquanto ativo.',
      'Telemetria de exfiltração local: buffer com as teclas capturadas.',
    ],
    limitations: [
      'O ponto de acesso e o painel remoto são simulados por botões; não há rádio real.',
      'O keylogger captura apenas o campo "teclado do host" e os payloads desta página.',
      'Sem injeção de rede, DNS ou comandos remotos reais.',
    ],
  },
  {
    id: 'bash-bunny',
    name: 'Bash Bunny',
    short: 'HID + armazenamento com switch',
    kind: 'hid-storage',
    vendorId: 0x04d8,
    productId: 0x0f0f,
    manufacturer: 'Hak5',
    product: 'Bash Bunny',
    serial: 'BUNNY-0007',
    maxScriptBytes: 65_536,
    keyDelayMs: 5,
    defaultScript: BUNNY_DEFAULT,
    capabilities: [
      'Switch de dois modos: HID (payload) e armazenamento (volume BUNNY).',
      'No modo armazenamento o host monta um volume com payload.txt e loot/.',
      'Payload HID compartilha o mesmo parser e o mesmo log de relatórios.',
    ],
    limitations: [
      'O switch é um seletor da interface; não há posições físicas reais além de HID/armazenamento.',
      'O volume é uma listagem simulada; nada é gravado no seu disco.',
      'Sem Ethernet, sem shell Linux e sem loot real — apenas o modelo de apresentação USB.',
    ],
  },
  {
    id: 'digispark',
    name: 'Digispark ATtiny85',
    short: 'BadUSB de bolso',
    kind: 'hid',
    vendorId: 0x16d0,
    productId: 0x0753,
    manufacturer: 'Digistump',
    product: 'DigiUSB',
    serial: 'DIGI-85',
    maxScriptBytes: 6_000,
    keyDelayMs: 50,
    defaultScript: DIGISPARK_DEFAULT,
    capabilities: [
      'HID keyboard com limite realista de 6 KB de firmware/payload.',
      'Timing lento (50 ms entre teclas), como o ATtiny85 em V-USB.',
      'Ideal para payloads curtos e para ver o efeito do limite de buffer.',
    ],
    limitations: [
      'Sem armazenamento e sem Wi-Fi: apenas HID.',
      'O limite de 6 KB é aplicado ao script compilado; scripts maiores falham antes de plugar.',
    ],
  },
  {
    id: 'usb-killer',
    name: 'USB Killer (modelo)',
    short: 'Descarga capacitiva simulada',
    kind: 'power',
    vendorId: 0x1d6b,
    productId: 0x0104,
    manufacturer: 'Genérico',
    product: 'USB Power Device',
    serial: 'KILLER-SIM',
    maxScriptBytes: 0,
    keyDelayMs: 0,
    defaultScript: KILLER_DEFAULT,
    capabilities: [
      'Modelo de estado: carrega os capacitores em ~3 s e descarrega nas linhas de dados.',
      'O host simulado registra a falha de porta e exige religar a bancada.',
      'Serve para estudar detecção e proteção de portas USB.',
    ],
    limitations: [
      'É apenas um modelo de comportamento; não há instruções de construção nem tensão real.',
      'Nunca conecte um dispositivo desconhecido no seu computador — este laboratório existe para mostrar por quê.',
    ],
  },
];

export const USB_DEVICE_MAP = new Map(USB_DEVICES.map((device) => [device.id, device]));

export function hex16(value: number): string {
  return value.toString(16).padStart(4, '0').toUpperCase();
}

export function usbId(device: UsbDeviceDef): string {
  return `${hex16(device.vendorId)}:${hex16(device.productId)}`;
}

export function deviceKindLabel(kind: UsbDeviceKind): string {
  switch (kind) {
    case 'hid':
      return 'HID';
    case 'hid-wifi':
      return 'HID + Wi-Fi';
    case 'hid-storage':
      return 'HID + armazenamento';
    case 'power':
      return 'Potência';
  }
}
