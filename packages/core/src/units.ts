export const mm = (value: number) => value;

/** Converte polegadas para milímetros (usado em cotas de conectores). */
export const inch = (value: number) => value * 25.4;

/** Passo padrão de protoboard / headers. */
export const PITCH_254 = 2.54;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function round(value: number, digits = 3): number {
  const p = 10 ** digits;
  return Math.round(value * p) / p;
}

/** Formata milímetros para exibição (ex.: 68,6 mm). */
export function formatMm(value: number): string {
  return `${value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mm`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} KB`;
  return `${(bytes / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;
}

export function formatHz(hz: number): string {
  if (hz >= 1e6) return `${(hz / 1e6).toLocaleString('pt-BR')} MHz`;
  if (hz >= 1e3) return `${(hz / 1e3).toLocaleString('pt-BR')} kHz`;
  return `${hz} Hz`;
}

export function formatNumber(value: number, digits = 0): string {
  return value.toLocaleString('pt-BR', { maximumFractionDigits: digits });
}
