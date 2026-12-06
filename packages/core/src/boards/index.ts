import type { BoardDef } from '../types.js';
import { ARDUINO_NANO, ARDUINO_UNO_R3 } from './arduino.js';
import { CATALOGED_BOARDS } from './cataloged.js';

export const BOARD_CATALOG: BoardDef[] = [ARDUINO_UNO_R3, ARDUINO_NANO, ...CATALOGED_BOARDS];

const boardMap = new Map(BOARD_CATALOG.map((b) => [b.id, b]));

export function getBoard(id: string): BoardDef | undefined {
  return boardMap.get(id);
}

export function requireBoard(id: string): BoardDef {
  const board = boardMap.get(id);
  if (!board) throw new Error(`Placa desconhecida: ${id}`);
  return board;
}

export const SIMULATABLE_BOARDS = BOARD_CATALOG.filter((b) => b.supportTier === 'integrated');

export { ARDUINO_NANO, ARDUINO_UNO_R3 };
