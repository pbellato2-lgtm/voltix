import * as THREE from 'three';

function makeCanvas(widthMm: number, depthMm: number, scale = 10) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(widthMm * scale);
  canvas.height = Math.round(depthMm * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);
  return { canvas, ctx, widthMm, depthMm, scale };
}

function finish(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 8;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

const PIN_LABEL_DARK = '#dfe9dd';
const SILK = '#e8f0e5';

export function createUnoTexture(variant: 'uno' | 'nano' = 'uno'): THREE.CanvasTexture {
  const width = variant === 'uno' ? 68.6 : 45;
  const depth = variant === 'uno' ? 53.4 : 18;
  const { canvas, ctx } = makeCanvas(width, depth, 12);
  const w = width;
  const d = depth;
  const pad = variant === 'uno' ? 2.2 : 1.4;

  ctx.fillStyle = variant === 'uno' ? '#0d6b45' : '#0f6f63';
  ctx.fillRect(0, 0, w, d);
  // Sombra de borda e verniz.
  const grad = ctx.createLinearGradient(0, 0, w, d);
  grad.addColorStop(0, 'rgba(255,255,255,0.08)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.015)');
  grad.addColorStop(1, 'rgba(0,0,0,0.16)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, d);

  // Trilhas determinísticas (mesmo desenho em toda carga).
  let seed = 1337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  ctx.lineWidth = 0.18;
  ctx.strokeStyle = 'rgba(6, 61, 38, 0.7)';
  for (let i = 0; i < 46; i++) {
    const x1 = pad + rand() * (w - pad * 2);
    const y1 = pad + rand() * (d - pad * 2);
    const x2 = x1 + (rand() - 0.5) * 18;
    const y2 = y1 + (rand() - 0.5) * 12;
    const midX = (x1 + x2) / 2;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(midX, y1);
    ctx.lineTo(midX, y2);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  // Padrões de cobre em relevo.
  for (let i = 0; i < 34; i++) {
    ctx.fillStyle = 'rgba(191, 153, 74, 0.45)';
    ctx.beginPath();
    ctx.arc(pad + rand() * (w - pad * 2), pad + rand() * (d - pad * 2), 0.34, 0, Math.PI * 2);
    ctx.fill();
  }

  // Silkscreen: contorno geral.
  ctx.strokeStyle = SILK;
  ctx.fillStyle = SILK;
  ctx.lineWidth = 0.16;
  if (variant === 'uno') {
    ctx.strokeRect(1.3, 1.3, w - 2.6, d - 2.6);

    // Conectores e componentes maiores.
    ctx.fillStyle = '#c9ced4';
    ctx.fillRect(2.2, d - 20.6, 12.2, 10.6); // USB
    ctx.fillStyle = '#20262e';
    ctx.fillRect(2.4, 13.2, 9.6, 12.6); // Jack
    ctx.fillStyle = '#151a20';
    ctx.fillRect(24.5, 17.4, 34.5, 7.4); // DIP
    ctx.fillStyle = '#0f2a3d';
    ctx.fillRect(53.5, 21.5, 8.8, 5.2); // Regulador
    ctx.fillStyle = '#b9c0c8';
    ctx.fillRect(50.4, 5.4, 4.2, 6.4); // Cristal
    ctx.fillStyle = '#1c232b';
    ctx.beginPath();
    ctx.arc(24.5, 7.5, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(30.4, 7.5, 2.4, 0, Math.PI * 2);
    ctx.fill();

    // LEDs de status.
    const leds: Array<[number, number, string]> = [
      [56.4, 9.6, '#64d98a'],
      [60.2, 9.6, '#e9b64a'],
      [63.8, 9.6, '#e9b64a'],
    ];
    for (const [x, y, color] of leds) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, 0.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#dfe9dd';
      ctx.font = '1.5px "JetBrains Mono", monospace';
    }

    ctx.fillStyle = SILK;
    ctx.font = '600 5.2px Inter, sans-serif';
    ctx.fillText('UNO', 29, 31.4);
    ctx.font = '500 1.7px "JetBrains Mono", monospace';
    ctx.fillText('R3', 36.6, 31.4);
    ctx.font = '400 1.45px "JetBrains Mono", monospace';
    ctx.fillText('VOLTIX LAB', 28.6, 33.6);
    ctx.fillText('ATmega328P · 16 MHz', 24.5, 26.4);
    ctx.fillText('DIGITAL (PWM ~)', 10.4, d - 25.6);
    ctx.fillText('ANALOG IN', 14.4, 24.7);
    ctx.fillText('POWER', 8.2, 24.7);
    ctx.fillText('ICSP', 33.6, 13.2);

    // Rótulos de pinos nas laterais.
    ctx.font = '400 1.35px "JetBrains Mono", monospace';
    ctx.fillStyle = PIN_LABEL_DARK;
    const digital = ['D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10', 'D11', 'D12', 'D13', 'GND', 'AREF', 'SDA', 'SCL'];
    digital.forEach((label, i) => {
      const x = 34.3 + i * 2.54 - 15.24;
      ctx.save();
      ctx.translate(x, d - 24.4);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText(label, -1.2, 0.55);
      ctx.restore();
    });
    const analog = ['A0', 'A1', 'A2', 'A3', 'A4', 'A5'];
    analog.forEach((label, i) => {
      const x = 34.3 + i * 2.54 - 8.89;
      ctx.save();
      ctx.translate(x, 25.3);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText(label, -1.2, 0.55);
      ctx.restore();
    });
  } else {
    ctx.strokeRect(1, 1, w - 2, d - 2);
    ctx.fillStyle = '#c9ced4';
    ctx.fillRect(w / 2 - 3.8, 0.8, 7.6, 4.4);
    ctx.fillStyle = '#151a20';
    ctx.fillRect(w / 2 - 9, d / 2 - 3.4, 18, 7);
    ctx.fillStyle = SILK;
    ctx.font = '600 2.9px Inter, sans-serif';
    ctx.fillText('NANO', 3, 6.5);
    ctx.font = '400 1.15px "JetBrains Mono", monospace';
    ctx.fillText('ATmega328P', 3, 9);
    ctx.fillText('VOLTIX LAB', 3, 11);
    ctx.font = '400 1px "JetBrains Mono", monospace';
    for (let i = 0; i < 15; i++) {
      const x = w / 2 - 17.78 + i * 2.54;
      ctx.fillText(i < 10 ? `D${i}` : ['A0', 'A1', 'A2', 'A3', 'A4'][i - 10] ?? '', x - 0.9, d - 2.4);
    }
  }

  // Furos de montagem.
  for (const [x, y] of variant === 'uno' ? [[3.4, 3.4], [w - 3.4, 3.4], [3.4, d - 3.4], [w - 3.4, d - 3.4]] : [[2.2, 2.2], [w - 2.2, 2.2], [2.2, d - 2.2], [w - 2.2, d - 2.2]]) {
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath();
    ctx.arc(x!, y!, 1.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#b6bcc4';
    ctx.lineWidth = 0.35;
    ctx.stroke();
  }

  return finish(canvas);
}

export function createBreadboardTexture(): THREE.CanvasTexture {
  const width = 165;
  const depth = 55;
  const { canvas, ctx } = makeCanvas(width, depth, 10);
  ctx.fillStyle = '#f1f0ea';
  ctx.fillRect(0, 0, width, depth);

  // Sombra/verniz.
  const grad = ctx.createLinearGradient(0, 0, 0, depth);
  grad.addColorStop(0, 'rgba(255,255,255,0.55)');
  grad.addColorStop(0.4, 'rgba(255,255,255,0)');
  grad.addColorStop(1, 'rgba(90,90,82,0.09)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, depth);

  const toX = (x: number) => x + width / 2;
  const toY = (z: number) => z + depth / 2;
  const hole = (x: number, z: number) => {
    const px = toX(x);
    const py = toY(z);
    ctx.fillStyle = '#d8d6cd';
    ctx.beginPath();
    ctx.arc(px, py, 0.92, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#8d8c84';
    ctx.beginPath();
    ctx.arc(px, py, 0.56, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3b3a36';
    ctx.beginPath();
    ctx.arc(px - 0.08, py + 0.08, 0.38, 0, Math.PI * 2);
    ctx.fill();
  };

  // Canal central.
  ctx.fillStyle = '#dddbd2';
  ctx.fillRect(2, toY(-1.55), width - 4, 3.1);
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(2, toY(-1.15), width - 4, 2.3);

  // Trilhos.
  const rails = [
    { z: -20.32, color: '#c8382f' },
    { z: -17.78, color: '#2d5bd1' },
    { z: 17.78, color: '#2d5bd1' },
    { z: 20.32, color: '#c8382f' },
  ];
  for (const rail of rails) {
    ctx.strokeStyle = rail.color;
    ctx.globalAlpha = 0.7;
    ctx.lineWidth = 0.42;
    ctx.beginPath();
    ctx.moveTo(5, toY(rail.z) - 0.7);
    ctx.lineTo(width - 5, toY(rail.z) - 0.7);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = rail.color;
    ctx.font = '600 2.6px "JetBrains Mono", monospace';
    ctx.fillText(rail.color === '#c8382f' ? '+' : '−', 2.2, toY(rail.z) + 0.9);
  }

  // Furos: colunas (63 × 10) + trilhos (50 × 4).
  for (let col = 1; col <= 63; col++) {
    const x = (col - 32) * 2.54;
    for (const z of [-12.7, -10.16, -7.62, -5.08, -2.54, 2.54, 5.08, 7.62, 10.16, 12.7]) hole(x, z);
  }
  for (let i = 1; i <= 50; i++) {
    const x = (i - 25.5) * 2.54;
    for (const z of [-20.32, -17.78, 17.78, 20.32]) hole(x, z);
  }

  // Numeração central e letras das fileiras.
  ctx.fillStyle = '#8f8d85';
  ctx.font = '500 2.1px "JetBrains Mono", monospace';
  for (let col = 1; col <= 63; col += 5) {
    const x = (col - 32) * 2.54;
    ctx.fillText(String(col).padStart(2, '0'), x - 1.2, 0.8);
  }
  ctx.font = '500 1.8px "JetBrains Mono", monospace';
  const rows: Array<[string, number]> = [['a', -12.7], ['b', -10.16], ['c', -7.62], ['d', -5.08], ['e', -2.54], ['f', 2.54], ['g', 5.08], ['h', 7.62], ['i', 10.16], ['j', 12.7]];
  for (const [label, z] of rows) {
    ctx.fillText(label, 1.4, toY(z) + 0.6);
    ctx.fillText(label, width - 3.2, toY(z) + 0.6);
  }

  // Bordas.
  ctx.strokeStyle = 'rgba(120,118,108,0.5)';
  ctx.lineWidth = 0.35;
  ctx.strokeRect(0.4, 0.4, width - 0.8, depth - 0.8);

  return finish(canvas);
}

export const LED_COLORS: Record<string, { base: string; emissive: string; glow: string }> = {
  red: { base: '#b8271f', emissive: '#ff3b2f', glow: '#ff5a4a' },
  green: { base: '#1c7a43', emissive: '#2bff86', glow: '#5cff9f' },
  blue: { base: '#1f3fa8', emissive: '#3d6bff', glow: '#7d9dff' },
  yellow: { base: '#b78f0f', emissive: '#ffe14a', glow: '#ffe87d' },
  white: { base: '#d9dde2', emissive: '#fff8e8', glow: '#fffdf5' },
  orange: { base: '#b85717', emissive: '#ff8a2b', glow: '#ffab63' },
};

const DIGIT_COLORS = ['#121212', '#5a3a22', '#c23b32', '#d97706', '#d9c227', '#2f8f4e', '#2457c5', '#7c3aed', '#7b7b7b', '#e8e8e8'];

export function resistorBandColors(ohms: number): string[] {
  const value = Math.max(0.1, ohms);
  let exponent = Math.floor(Math.log10(value)) - 1;
  let mantissa = Math.round(value / 10 ** exponent);
  if (mantissa >= 100) {
    mantissa = Math.round(mantissa / 10);
    exponent += 1;
  }
  if (mantissa < 10) {
    mantissa *= 10;
    exponent -= 1;
  }
  const d1 = Math.floor(mantissa / 10) % 10;
  const d2 = mantissa % 10;
  const multIndex = Math.max(0, Math.min(9, exponent + 2));
  return [DIGIT_COLORS[d1]!, DIGIT_COLORS[d2]!, DIGIT_COLORS[multIndex]!, '#c9a227'];
}
