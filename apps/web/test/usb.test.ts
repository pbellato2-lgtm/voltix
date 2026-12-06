import { describe, expect, it } from 'vitest';
import { compileDuckyScript, formatReport, charToHid } from '../src/usb/duckyscript';
import { createHost, hostKeyDown, hostTypeText, openRun, openTerminal, type HostState } from '../src/usb/host';

function exec(host: HostState, script: string): HostState {
  const compiled = compileDuckyScript(script);
  let next = host;
  for (const step of compiled.steps) {
    if (!step.report) continue;
    const usage = step.report.keys[0] ?? 0;
    next = hostKeyDown(next, {
      usage,
      modifier: step.report.modifier,
      char: step.char,
      label: step.label,
    });
  }
  return next;
}

describe('DuckyScript', () => {
  it('compila STRING em relatórios HID com shift correto e ENTER final', () => {
    const compiled = compileDuckyScript('STRING A!\nSTRINGLN b');
    expect(compiled.ok).toBe(true);
    expect(compiled.keystrokes).toBe(4);
    const a = compiled.steps.find((step) => step.char === 'A' && step.report?.keys.length);
    expect(a?.report?.modifier).toBe(0x02);
    expect(a?.report?.keys).toEqual([0x04]);
    const bang = compiled.steps.find((step) => step.char === '!' && step.report?.keys.length);
    expect(bang?.report?.modifier).toBe(0x02);
    expect(bang?.report?.keys).toEqual([0x1e]);
    expect(compiled.steps.at(-2)?.report?.keys).toEqual([0x28]);
  });

  it('respeita DEFAULT_DELAY, DELAY e REPEAT', () => {
    const compiled = compileDuckyScript('DEFAULT_DELAY 40\nDELAY 500\nSTRING aa\nREPEAT 3');
    expect(compiled.ok).toBe(true);
    // 3 execuções de "STRING aa" (original + 3 repetições) = 8 teclas.
    expect(compiled.keystrokes).toBe(8);
    expect(compiled.estimatedMs).toBeGreaterThanOrEqual(500);
    const first = compiled.steps.find((step) => step.report);
    expect(first?.waitMs).toBeGreaterThanOrEqual(500);
  });

  it('reconhece combos com modificadores e teclas especiais', () => {
    const compiled = compileDuckyScript('GUI r\nCTRL SHIFT ESC\nENTER');
    expect(compiled.ok).toBe(true);
    const guiR = compiled.steps.find((step) => step.label.startsWith('R') && step.report?.keys.length);
    expect(guiR?.report).toEqual({ modifier: 0x08, keys: [0x15] });
    const ctrlShiftEsc = compiled.steps.find((step) => step.report?.modifier === 0x03 && step.report?.keys[0] === 0x29);
    expect(ctrlShiftEsc).toBeTruthy();
  });

  it('rejeita comando desconhecido e tecla inválida', () => {
    const compiled = compileDuckyScript('FOO bar\nDELAY abc');
    expect(compiled.ok).toBe(false);
    expect(compiled.issues.some((issue) => issue.severity === 'error')).toBe(true);
  });

  it('mapeia caracteres US e formata relatório de 8 bytes', () => {
    expect(charToHid('1')).toEqual({ usage: 0x1e, shift: false });
    expect(charToHid('?')).toEqual({ usage: 0x38, shift: true });
    expect(charToHid('ç')).toBeNull();
    expect(formatReport({ modifier: 2, keys: [4] })).toBe('02 · 04 00 00 00 00 00');
  });
});

describe('host simulado', () => {
  it('abre Executar com GUI+R, roda cmd e responde whoami', () => {
    let host = createHost();
    host = exec(host, 'GUI r');
    expect(host.windows.some((window) => window.app === 'dialog')).toBe(true);

    host = exec(
      host,
      `DELAY 1
STRING cmd
ENTER`,
    );
    expect(host.windows.some((window) => window.title === 'Prompt de Comando')).toBe(true);

    host = exec(
      host,
      `DELAY 1
STRING whoami
ENTER`,
    );
    expect(host.history.some((line) => line.kind === 'out' && line.text.includes('voltix-lab'))).toBe(true);
  });

  it('bloqueia rede e comandos codificados no histórico', () => {
    let host = createHost();
    host = exec(host, 'GUI r\nSTRING cmd\nENTER');
    host = exec(host, 'STRING curl http://192.0.2.10/x\nENTER');
    expect(host.history.some((line) => line.kind === 'warn' && line.text.includes('Requisição de rede bloqueada'))).toBe(true);

    host = exec(host, 'STRING powershell -EncodedCommand AAAA\nENTER');
    expect(host.history.some((line) => line.kind === 'warn' && line.text.includes('codificado'))).toBe(true);
  });

  it('digita no editor, apaga e mantém Caps Lock', () => {
    let host = createHost();
    host = exec(host, 'GUI r\nSTRING notepad\nENTER');
    host = exec(host, 'STRING Ola mundo');
    expect(host.editor.join('')).toContain('Ola mundo');

    host = exec(host, 'BACKSPACE');
    expect(host.editor.join('')).toContain('Ola mund');

    host = exec(host, 'CAPSLOCK\nSTRING abc');
    expect(host.editor.join('')).toContain('ABC');
  });

  it('aceita digitação manual no terminal aberto', () => {
    let host = openTerminal(createHost());
    host = hostTypeText(host, 'hostname\n');
    expect(host.history.some((line) => line.kind === 'out' && line.text === 'VOLTIX-HOST')).toBe(true);
  });

  it('mostra o diálogo Executar e não trava com janela fechada', () => {
    let host = openRun(createHost());
    expect(host.windows).toHaveLength(1);
    host = hostTypeText(host, 'naoexiste\n');
    expect(host.history.some((line) => line.kind === 'warn' && line.text.includes('não conhece'))).toBe(true);
    expect(host.windows.some((window) => window.app === 'dialog')).toBe(false);
  });
});
