/**
 * Parser e compilador de DuckyScript 1.0 para relatórios USB HID.
 *
 * A saída não é texto solto: cada tecla vira um relatório de 8 bytes no
 * formato do boot keyboard HID (modificador + 6 keycodes), com keydown e
 * keyup separados. O host simulado consome esses relatórios.
 */

export interface HidReport {
  modifier: number;
  keys: number[];
}

export interface CompiledStep {
  /** Espera antes de enviar o relatório (ou antes do próximo passo, se null). */
  waitMs: number;
  report: HidReport | null;
  label: string;
  line: number;
  char?: string;
}

export interface CompileIssue {
  line: number;
  message: string;
  severity: 'error' | 'warning';
}

export interface CompiledPayload {
  steps: CompiledStep[];
  issues: CompileIssue[];
  keystrokes: number;
  estimatedMs: number;
  bytes: number;
  ok: boolean;
}

export const MODIFIERS = {
  LEFT_CTRL: 0x01,
  LEFT_SHIFT: 0x02,
  LEFT_ALT: 0x04,
  LEFT_GUI: 0x08,
  RIGHT_CTRL: 0x10,
  RIGHT_SHIFT: 0x20,
  RIGHT_ALT: 0x40,
  RIGHT_GUI: 0x80,
} as const;

const MODIFIER_NAMES: Record<string, number> = {
  CTRL: MODIFIERS.LEFT_CTRL,
  CONTROL: MODIFIERS.LEFT_CTRL,
  SHIFT: MODIFIERS.LEFT_SHIFT,
  ALT: MODIFIERS.LEFT_ALT,
  GUI: MODIFIERS.LEFT_GUI,
  WINDOWS: MODIFIERS.LEFT_GUI,
  WIN: MODIFIERS.LEFT_GUI,
  COMMAND: MODIFIERS.LEFT_GUI,
  META: MODIFIERS.LEFT_GUI,
};

const SPECIAL_KEYS: Record<string, { usage: number; char?: string }> = {
  ENTER: { usage: 0x28, char: '\n' },
  RETURN: { usage: 0x28, char: '\n' },
  ESC: { usage: 0x29 },
  ESCAPE: { usage: 0x29 },
  BACKSPACE: { usage: 0x2a },
  TAB: { usage: 0x2b, char: '\t' },
  SPACE: { usage: 0x2c, char: ' ' },
  DELETE: { usage: 0x4c },
  DEL: { usage: 0x4c },
  INSERT: { usage: 0x49 },
  HOME: { usage: 0x4a },
  END: { usage: 0x4d },
  PAGEUP: { usage: 0x4b },
  PAGEDOWN: { usage: 0x4e },
  UP: { usage: 0x52 },
  DOWN: { usage: 0x51 },
  LEFT: { usage: 0x50 },
  RIGHT: { usage: 0x4f },
  CAPSLOCK: { usage: 0x39 },
  NUMLOCK: { usage: 0x53 },
  SCROLLLOCK: { usage: 0x47 },
  PRINTSCREEN: { usage: 0x46 },
  PAUSE: { usage: 0x48 },
  MENU: { usage: 0x65 },
  APP: { usage: 0x65 },
  F1: { usage: 0x3a },
  F2: { usage: 0x3b },
  F3: { usage: 0x3c },
  F4: { usage: 0x3d },
  F5: { usage: 0x3e },
  F6: { usage: 0x3f },
  F7: { usage: 0x40 },
  F8: { usage: 0x41 },
  F9: { usage: 0x42 },
  F10: { usage: 0x43 },
  F11: { usage: 0x44 },
  F12: { usage: 0x45 },
};

const PUNCTUATION: Record<string, [number, boolean]> = {
  '-': [0x2d, false],
  '_': [0x2d, true],
  '=': [0x2e, false],
  '+': [0x2e, true],
  '[': [0x2f, false],
  '{': [0x2f, true],
  ']': [0x30, false],
  '}': [0x30, true],
  '\\': [0x31, false],
  '|': [0x31, true],
  ';': [0x33, false],
  ':': [0x33, true],
  "'": [0x34, false],
  '"': [0x34, true],
  '`': [0x35, false],
  '~': [0x35, true],
  ',': [0x36, false],
  '<': [0x36, true],
  '.': [0x37, false],
  '>': [0x37, true],
  '/': [0x38, false],
  '?': [0x38, true],
  '!': [0x1e, true],
  '@': [0x1f, true],
  '#': [0x20, true],
  '$': [0x21, true],
  '%': [0x22, true],
  '^': [0x23, true],
  '&': [0x24, true],
  '*': [0x25, true],
  '(': [0x26, true],
  ')': [0x27, true],
};

/** Converte um caractere US-layout em usage HID + shift. */
export function charToHid(char: string): { usage: number; shift: boolean } | null {
  if (char.length !== 1) return null;
  if (char >= 'a' && char <= 'z') return { usage: 0x04 + char.charCodeAt(0) - 97, shift: false };
  if (char >= 'A' && char <= 'Z') return { usage: 0x04 + char.charCodeAt(0) - 65, shift: true };
  if (char >= '1' && char <= '9') return { usage: 0x1e + char.charCodeAt(0) - 49, shift: false };
  if (char === '0') return { usage: 0x27, shift: false };
  const punct = PUNCTUATION[char];
  if (punct) return { usage: punct[0], shift: punct[1] };
  if (char === ' ') return { usage: 0x2c, shift: false };
  if (char === '\n') return { usage: 0x28, shift: false };
  if (char === '\t') return { usage: 0x2b, shift: false };
  return null;
}

export function formatReport(report: HidReport): string {
  const modifier = report.modifier.toString(16).padStart(2, '0').toUpperCase();
  const keys = [...report.keys, 0, 0, 0, 0, 0, 0]
    .slice(0, 6)
    .map((key) => key.toString(16).padStart(2, '0').toUpperCase())
    .join(' ');
  return `${modifier} · ${keys}`;
}

interface CompileState {
  steps: CompiledStep[];
  issues: CompileIssue[];
  defaultDelayMs: number;
  keyDelayMs: number;
  lastCommand: string | null;
  pendingWaitMs: number;
  keystrokes: number;
  commands: number;
}

const MAX_STEPS = 20_000;
const REPORT_INTERVAL_MS = 6;

function pushWait(state: CompileState, ms: number, line: number, label: string) {
  const wait = Math.max(0, Math.round(ms));
  if (wait <= 0) return;
  state.steps.push({ waitMs: wait, report: null, label, line });
}

function pushKey(
  state: CompileState,
  line: number,
  usage: number,
  modifier: number,
  char: string | undefined,
  label: string,
  perKeyDelay: number,
) {
  if (state.steps.length >= MAX_STEPS) {
    state.issues.push({ line, message: 'Payload excede o limite de 20.000 passos do compilador.', severity: 'error' });
    return;
  }
  const wait = state.pendingWaitMs + perKeyDelay;
  state.pendingWaitMs = 0;
  const down: HidReport = { modifier, keys: usage ? [usage] : [] };
  state.steps.push({ waitMs: wait, report: down, label: `${label} ↓`, line, char });
  state.steps.push({ waitMs: REPORT_INTERVAL_MS, report: { modifier: 0, keys: [] }, label: `${label} ↑`, line });
  state.keystrokes += 1;
}

function typeChar(state: CompileState, line: number, char: string, perKeyDelay: number) {
  const hid = charToHid(char);
  if (!hid) {
    state.issues.push({
      line,
      message: `Caractere "${char}" fora do layout US não pode ser digitado via HID; ignorado.`,
      severity: 'warning',
    });
    return;
  }
  const display = char === ' ' ? '␠' : char === '\t' ? '⇥' : char;
  pushKey(state, line, hid.usage, hid.shift ? MODIFIERS.LEFT_SHIFT : 0, char, `STRING "${display}"`, perKeyDelay);
}

function parseNumber(raw: string | undefined): number | null {
  if (!raw) return null;
  const value = Number.parseInt(raw, 10);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

function compileLine(raw: string, line: number, state: CompileState): void {
  const text = raw.replace(/\r$/, '').trim();
  if (!text) return;
  if (/^(REM\b|\/\/)/i.test(text)) return;

  const spaceIndex = text.indexOf(' ');
  const command = (spaceIndex === -1 ? text : text.slice(0, spaceIndex)).toUpperCase();
  const rest = spaceIndex === -1 ? '' : text.slice(spaceIndex + 1);

  if (command === 'DELAY') {
    const ms = parseNumber(rest.trim());
    if (ms === null) {
      state.issues.push({ line, message: 'DELAY precisa de um número em milissegundos.', severity: 'error' });
      return;
    }
    state.pendingWaitMs += ms;
    return;
  }

  if (command === 'DEFAULT_DELAY' || command === 'DEFAULTDELAY') {
    const ms = parseNumber(rest.trim());
    if (ms === null) {
      state.issues.push({ line, message: 'DEFAULT_DELAY precisa de um número em milissegundos.', severity: 'error' });
      return;
    }
    state.defaultDelayMs = Math.min(60_000, Math.max(0, Math.round(ms)));
    return;
  }

  if (command === 'STRING' || command === 'STRINGLN') {
    if (spaceIndex === -1) {
      state.issues.push({ line, message: `${command} precisa de um texto após o comando.`, severity: 'error' });
      return;
    }
    state.lastCommand = text;
    for (const char of rest) {
      typeChar(state, line, char, state.defaultDelayMs);
    }
    if (command === 'STRINGLN') {
      pushKey(state, line, SPECIAL_KEYS.ENTER!.usage, 0, '\n', 'ENTER (STRINGLN)', state.defaultDelayMs);
    }
    return;
  }

  if (command === 'REPEAT') {
    const count = parseNumber(rest.trim());
    if (count === null || count < 1) {
      state.issues.push({ line, message: 'REPEAT precisa de um número maior que zero.', severity: 'error' });
      return;
    }
    if (!state.lastCommand) {
      state.issues.push({ line, message: 'REPEAT sem comando anterior para repetir.', severity: 'error' });
      return;
    }
    if (count > 500) {
      state.issues.push({ line, message: 'REPEAT limitado a 500 execuções por segurança.', severity: 'warning' });
    }
    const times = Math.min(500, count);
    const repeatable = state.lastCommand;
    for (let i = 0; i < times; i++) {
      if (state.commands > 5_000) {
        state.issues.push({ line, message: 'Limite de 5.000 comandos expandidos atingido.', severity: 'error' });
        return;
      }
      state.commands += 1;
      compileLine(repeatable, line, state);
    }
    return;
  }

  // Comandos compostos: GUI r, CTRL SHIFT ESC, CTRL-ALT DEL.
  const tokens = text.toUpperCase().replace(/-/g, ' ').split(/\s+/).filter(Boolean);
  let modifiers = 0;
  let index = 0;
  while (index < tokens.length && MODIFIER_NAMES[tokens[index]!] !== undefined) {
    modifiers |= MODIFIER_NAMES[tokens[index]!]!;
    index += 1;
  }

  if (index >= tokens.length) {
    // Modificador sozinho (ex.: GUI). Zera no keyup logo em seguida.
    state.lastCommand = text;
    pushKey(state, line, 0, modifiers, undefined, `${tokens.join('+')} (modificador)`, state.defaultDelayMs);
    return;
  }

  if (tokens.length - index > 1) {
    state.issues.push({
      line,
      message: `Comando não reconhecido: "${text}". Use STRING para texto ou um modificador + uma tecla.`,
      severity: 'error',
    });
    return;
  }

  const keyName = tokens[index]!;
  const special = SPECIAL_KEYS[keyName];
  if (special) {
    state.lastCommand = text;
    pushKey(state, line, special.usage, modifiers, special.char, keyName, state.defaultDelayMs);
    return;
  }

  if (keyName.length === 1) {
    const hid = charToHid(keyName.toLowerCase());
    if (hid) {
      state.lastCommand = text;
      pushKey(state, line, hid.usage, modifiers, keyName.toLowerCase(), keyName, state.defaultDelayMs);
      return;
    }
  }

  state.issues.push({ line, message: `Tecla desconhecida: "${keyName}".`, severity: 'error' });
}

export function compileDuckyScript(source: string, options: { keyDelayMs?: number } = {}): CompiledPayload {
  const state: CompileState = {
    steps: [],
    issues: [],
    defaultDelayMs: Math.max(0, Math.min(60_000, Math.round(options.keyDelayMs ?? 0))),
    keyDelayMs: options.keyDelayMs ?? 0,
    lastCommand: null,
    pendingWaitMs: 0,
    keystrokes: 0,
    commands: 0,
  };

  const lines = source.split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (state.steps.length >= MAX_STEPS) {
      state.issues.push({ line: i + 1, message: 'Payload excede o limite de 20.000 passos do compilador.', severity: 'error' });
      break;
    }
    state.commands += 1;
    compileLine(lines[i]!, i + 1, state);
  }

  if (state.pendingWaitMs > 0) {
    pushWait(state, state.pendingWaitMs, lines.length, 'DELAY final');
    state.pendingWaitMs = 0;
  }

  const estimatedMs = state.steps.reduce((sum, step) => sum + step.waitMs, 0);
  const bytes = new TextEncoder().encode(source).length;
  const errors = state.issues.filter((issue) => issue.severity === 'error');

  return {
    steps: state.steps,
    issues: state.issues,
    keystrokes: state.keystrokes,
    estimatedMs,
    bytes,
    ok: errors.length === 0,
  };
}
