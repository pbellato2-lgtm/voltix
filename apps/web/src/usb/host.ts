/**
 * Host USB simulado.
 *
 * Recebe relatórios HID (keydown) e mantém uma sessão de desktop em memória:
 * diálogo Executar, terminal, bloco de notas, Caps Lock e histórico. Nenhum
 * comando é executado no navegador ou no sistema operacional — comandos de
 * rede e shells apenas registram a intenção no histórico.
 */

export interface HostLine {
  kind: 'cmd' | 'out' | 'system' | 'warn';
  text: string;
}

export interface HostWindow {
  id: 'run' | 'terminal' | 'editor';
  title: string;
  app: 'dialog' | 'terminal' | 'editor';
}

export interface HostState {
  windows: HostWindow[];
  active: HostWindow['id'] | null;
  runValue: string;
  input: string;
  editor: string[];
  history: HostLine[];
  startMenu: boolean;
  capsLock: boolean;
  locked: boolean;
  portFault: string | null;
}

export interface HostKey {
  usage: number;
  modifier: number;
  char?: string;
  label: string;
}

const KEY_ENTER = 0x28;
const KEY_ESC = 0x29;
const KEY_BACKSPACE = 0x2a;
const KEY_CAPS = 0x39;
const KEY_R = 0x15;
const KEY_L = 0x0f;

const GUI = 0x08;
const CTRL = 0x01;
const ALT = 0x04;

export function createHost(): HostState {
  return {
    windows: [],
    active: null,
    runValue: '',
    input: '',
    editor: [],
    history: [
      { kind: 'system', text: 'Bancada USB pronta. Nenhum dispositivo conectado.' },
      { kind: 'system', text: 'Dica: plugue um dispositivo e execute um payload. Use o teclado do host para digitar manualmente.' },
    ],
    startMenu: false,
    capsLock: false,
    locked: false,
    portFault: null,
  };
}

export function openTerminal(host: HostState): HostState {
  return withWindow(host, { id: 'terminal', title: 'Prompt de Comando', app: 'terminal' });
}

export function openEditor(host: HostState): HostState {
  return withWindow(host, { id: 'editor', title: 'Bloco de Notas', app: 'editor' });
}

function withWindow(host: HostState, window: HostWindow): HostState {
  const exists = host.windows.some((item) => item.id === window.id);
  const windows = exists ? host.windows : [...host.windows, window];
  return {
    ...host,
    windows,
    active: window.id,
    startMenu: false,
    input: '',
    runValue: '',
  };
}

function pushLine(host: HostState, kind: HostLine['kind'], text: string): HostState {
  return { ...host, history: [...host.history.slice(-299), { kind, text }] };
}

function applyCaps(host: HostState, char: string): string {
  if (!host.capsLock) return char;
  if (/^[a-z]$/.test(char)) return char.toUpperCase();
  if (/^[A-Z]$/.test(char)) return char.toLowerCase();
  return char;
}

function appendChar(value: string, char: string): string {
  return value.length >= 4000 ? value : value + char;
}

function executeRun(host: HostState, raw: string): HostState {
  const value = raw.trim();
  const closeRun: HostState = {
    ...host,
    windows: host.windows.filter((item) => item.id !== 'run'),
    active: host.windows.some((item) => item.id === 'terminal') ? 'terminal' : null,
    runValue: '',
  };
  if (!value) return closeRun;

  const lower = value.toLowerCase();
  if (/^https?:\/\//.test(lower)) {
    return pushLine(
      pushLine(closeRun, 'warn', `Navegador simulado: ${value}`),
      'system',
      'A URL foi registrada; o host de bancada não faz requisições de rede.',
    );
  }
  if (lower.startsWith('cmd') || lower.startsWith('powershell') || lower.startsWith('pwsh')) {
    const title = lower.startsWith('cmd') ? 'Prompt de Comando' : 'PowerShell';
    return pushLine(withWindow(closeRun, { id: 'terminal', title, app: 'terminal' }), 'system', `${title} aberto pelo diálogo Executar.`);
  }
  if (lower.startsWith('notepad')) {
    return pushLine(withWindow(closeRun, { id: 'editor', title: 'Bloco de Notas', app: 'editor' }), 'system', 'Bloco de Notas aberto.');
  }

  return pushLine(closeRun, 'warn', `O host simulado não conhece o programa "${value}".`);
}

function executeCommand(host: HostState, raw: string): HostState {
  const command = raw.trim();
  let next = pushLine(host, 'cmd', command);
  next = { ...next, input: '' };
  if (!command) return next;

  const lower = command.toLowerCase();
  if (lower === 'cls' || lower === 'clear') {
    return { ...next, history: [] };
  }
  if (lower === 'exit') {
    return {
      ...next,
      windows: next.windows.filter((item) => item.id !== 'terminal'),
      active: next.windows.some((item) => item.id === 'editor') ? 'editor' : null,
    };
  }
  if (lower === 'whoami') return pushLine(next, 'out', 'voltix-lab\\local');
  if (lower === 'hostname') return pushLine(next, 'out', 'VOLTIX-HOST');
  if (lower === 'dir' || lower === 'ls') {
    return pushLine(
      next,
      'out',
      ' Pasta atual: C:\\Users\\local\n  Documentos\n  Downloads\n  payload.txt\n  3 arquivo(s)',
    );
  }
  if (lower === 'ipconfig' || lower === 'ifconfig') {
    return pushLine(
      next,
      'out',
      'Adaptador Ethernet:\n  IPv4: 192.168.1.42\n  Máscara: 255.255.255.0\n  Gateway: 192.168.1.1',
    );
  }
  if (lower === 'date' || lower === 'time') {
    return pushLine(next, 'out', new Date().toLocaleString('pt-BR'));
  }
  if (lower.startsWith('echo ')) return pushLine(next, 'out', command.slice(5));
  if (lower.startsWith('cd ')) return pushLine(next, 'out', `Diretório alterado para ${command.slice(3)} (simulado).`);
  if (/^(curl|wget|iwr|invoke-webrequest)\b/.test(lower)) {
    return pushLine(
      pushLine(next, 'warn', `Requisição de rede bloqueada: ${command}`),
      'system',
      'O host de bancada registra o comando, mas não executa rede real.',
    );
  }
  if (/^powershell\b/.test(lower) && /-(enc|encodedcommand)\b/.test(lower)) {
    return pushLine(
      pushLine(next, 'warn', 'Comando PowerShell codificado detectado.'),
      'system',
      'Registrado apenas — nada foi decodificado nem executado.',
    );
  }
  return pushLine(next, 'out', `"${command}" não é reconhecido neste host simulado.`);
}

function activeWindow(host: HostState): HostWindow | null {
  return host.windows.find((item) => item.id === host.active) ?? null;
}

export function hostKeyDown(host: HostState, key: HostKey): HostState {
  if (host.locked) return host;
  const gui = (key.modifier & GUI) !== 0;
  const ctrl = (key.modifier & CTRL) !== 0;
  const alt = (key.modifier & ALT) !== 0;

  if (gui && !ctrl && !alt && key.usage === KEY_R) {
    return withWindow(
      { ...host, startMenu: false },
      { id: 'run', title: 'Executar', app: 'dialog' },
    );
  }
  if (gui && !ctrl && !alt && key.usage === KEY_L) {
    return pushLine({ ...host, locked: true, startMenu: false }, 'warn', 'Sessão bloqueada pelo atalho GUI+L.');
  }
  if (gui && !ctrl && !alt && key.usage === 0) {
    return { ...host, startMenu: !host.startMenu };
  }
  if (key.usage === KEY_CAPS) {
    return { ...host, capsLock: !host.capsLock };
  }

  let next = host;
  if (host.startMenu) next = { ...host, startMenu: false };

  if (key.usage === KEY_ESC) {
    return {
      ...next,
      windows: next.windows.filter((item) => item.id !== 'run'),
      runValue: '',
      input: '',
    };
  }

  const window = activeWindow(next);
  if (!window) return next;

  if (window.app === 'dialog') {
    if (key.usage === KEY_BACKSPACE) return { ...next, runValue: next.runValue.slice(0, -1) };
    if (key.usage === KEY_ENTER) return executeRun(next, next.runValue);
    if (key.char) return { ...next, runValue: appendChar(next.runValue, applyCaps(next, key.char)) };
    return next;
  }

  if (window.app === 'editor') {
    if (key.usage === KEY_BACKSPACE) {
      const lines = next.editor.length ? [...next.editor] : [''];
      lines[lines.length - 1] = lines[lines.length - 1]!.slice(0, -1);
      return { ...next, editor: lines };
    }
    if (key.usage === KEY_ENTER) return { ...next, editor: [...(next.editor.length ? next.editor : ['']), ''] };
    if (key.char) {
      const lines = next.editor.length ? [...next.editor] : [''];
      lines[lines.length - 1] = appendChar(lines[lines.length - 1]!, applyCaps(next, key.char));
      return { ...next, editor: lines };
    }
    return next;
  }

  if (key.usage === KEY_BACKSPACE) return { ...next, input: next.input.slice(0, -1) };
  if (key.usage === KEY_ENTER) return executeCommand(next, next.input);
  if (key.char) return { ...next, input: appendChar(next.input, applyCaps(next, key.char)) };
  return next;
}

/** Digitação manual no host (campo de teclado físico da página). */
export function hostTypeText(host: HostState, text: string): HostState {
  let next = host;
  for (const char of text) {
    if (char === '\n') {
      next = hostKeyDown(next, { usage: KEY_ENTER, modifier: 0, label: 'ENTER', char: '\n' });
    } else if (char === '\b') {
      next = hostKeyDown(next, { usage: KEY_BACKSPACE, modifier: 0, label: 'BACKSPACE' });
    } else {
      next = hostKeyDown(next, { usage: 0, modifier: 0, label: char, char });
    }
  }
  return next;
}

/** Abre o diálogo Executar pelo botão da interface. */
export function openRun(host: HostState): HostState {
  return withWindow({ ...host, startMenu: false }, { id: 'run', title: 'Executar', app: 'dialog' });
}

/** Marca a porta como falha após uma descarga do modelo USB Killer. */
export function faultPort(host: HostState, reason: string): HostState {
  return pushLine(
    { ...host, portFault: reason, windows: [], active: null, input: '', runValue: '', startMenu: false },
    'warn',
    reason,
  );
}

/** Religa a porta após a falha simulada. */
export function resetPort(host: HostState): HostState {
  return pushLine(
    {
      ...host,
      portFault: null,
      windows: [],
      active: null,
      input: '',
      runValue: '',
      startMenu: false,
      locked: false,
    },
    'system',
    'Porta USB religada. Host reiniciado no modo seguro da bancada.',
  );
}
