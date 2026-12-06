/** Interpretador Intel HEX com validação de checksum e limites. */
export interface ParsedHex {
  /** Flash em palavras de 16 bits (formato do avr8js). */
  flash: Uint16Array;
  bytes: number;
  maxAddress: number;
}

export function parseIntelHex(text: string, flashBytes = 32 * 1024): ParsedHex {
  const flash = new Uint16Array(Math.ceil(flashBytes / 2));
  const seen = new Uint8Array(flashBytes);
  let upper = 0;
  let maxAddress = 0;
  let eof = false;

  const lines = text.split(/\r?\n/);
  for (let lineNo = 0; lineNo < lines.length; lineNo++) {
    const line = lines[lineNo]!.trim();
    if (!line) continue;
    if (!line.startsWith(':')) throw new Error(`HEX linha ${lineNo + 1}: registro não inicia com ':'.`);
    if (line.length < 11 || line.length % 2 === 0) throw new Error(`HEX linha ${lineNo + 1}: tamanho inválido.`);

    const bytes = new Uint8Array((line.length - 1) / 2);
    for (let i = 0; i < bytes.length; i++) {
      const b = Number.parseInt(line.slice(1 + i * 2, 3 + i * 2), 16);
      if (!Number.isFinite(b)) throw new Error(`HEX linha ${lineNo + 1}: byte hexadecimal inválido.`);
      bytes[i] = b;
    }
    const count = bytes[0]!;
    if (bytes.length !== count + 5) throw new Error(`HEX linha ${lineNo + 1}: contagem de bytes inconsistente.`);
    const address = (bytes[1]! << 8) | bytes[2]!;
    const type = bytes[3]!;
    const data = bytes.slice(4, 4 + count);
    const checksum = bytes[bytes.length - 1]!;
    let sum = 0;
    for (let i = 0; i < bytes.length - 1; i++) sum = (sum + bytes[i]!) & 0xff;
    if (((0x100 - sum) & 0xff) !== checksum) throw new Error(`HEX linha ${lineNo + 1}: checksum inválido.`);

    if (type === 0x01) {
      eof = true;
      break;
    }
    if (type === 0x02) {
      if (data.length !== 2) throw new Error(`HEX linha ${lineNo + 1}: endereço de segmento inválido.`);
      upper = ((data[0]! << 8) | data[1]!) * 16;
      continue;
    }
    if (type === 0x04) {
      if (data.length !== 2) throw new Error(`HEX linha ${lineNo + 1}: endereço linear inválido.`);
      upper = ((data[0]! << 8) | data[1]!) * 65536;
      continue;
    }
    if (type !== 0x00) continue;

    const base = upper + address;
    for (let i = 0; i < data.length; i++) {
      const abs = base + i;
      if (abs >= flashBytes) throw new Error(`HEX excede o tamanho da flash (${flashBytes} bytes).`);
      if (seen[abs]) throw new Error(`HEX escreve o mesmo endereço duas vezes: 0x${abs.toString(16)}.`);
      seen[abs] = 1;
      const word = abs >> 1;
      flash[word] = (flash[word] ?? 0) | (data[i]! << ((abs & 1) * 8));
      if (abs > maxAddress) maxAddress = abs;
    }
  }

  if (!eof) throw new Error('HEX sem registro de fim (:00000001FF).');
  let bytes = 0;
  for (let i = 0; i <= maxAddress; i++) bytes += seen[i] ?? 0;
  return { flash, bytes, maxAddress };
}
