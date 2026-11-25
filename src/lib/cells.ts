import type { Cell } from './types';

const MAX_BINARY_PREVIEW = 32;

/** Turns whatever a driver returns for a value into something JSON can carry. */
export function toCell(value: unknown): Cell {
  if (value === null || value === undefined) return null;
  switch (typeof value) {
    case 'string':
    case 'boolean':
      return value;
    case 'number':
      return Number.isFinite(value) ? value : String(value);
    case 'bigint':
      return value.toString();
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? String(value) : value.toISOString();
  }
  if (value instanceof Uint8Array) {
    const hex = Array.from(value.subarray(0, MAX_BINARY_PREVIEW), (b) => b.toString(16).padStart(2, '0')).join('');
    return value.length > MAX_BINARY_PREVIEW ? `\\x${hex}… (${value.length} bytes)` : `\\x${hex}`;
  }
  try {
    return JSON.stringify(value, (_k, v) => (typeof v === 'bigint' ? v.toString() : v));
  } catch {
    return String(value);
  }
}

/**
 * SQLite integers are read as bigints so values past 2^53 don't fail the
 * whole query. Ones that fit a JS number go back to being numbers.
 */
export function narrowBigInt(value: unknown): unknown {
  if (typeof value === 'bigint' && value >= BigInt(Number.MIN_SAFE_INTEGER) && value <= BigInt(Number.MAX_SAFE_INTEGER)) {
    return Number(value);
  }
  return value;
}

/** CSV with RFC 4180 quoting. */
export function toCsv(columns: string[], rows: Cell[][]): string {
  const esc = (v: Cell) => {
    if (v === null) return '';
    const s = String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [columns.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
}

/** Rows as an array of objects. A repeated column name gets a `_2`, `_3`… suffix. */
export function toJsonRows(columns: string[], rows: Cell[][]): Record<string, Cell>[] {
  const seen = new Map<string, number>();
  const keys = columns.map((c) => {
    const n = (seen.get(c) ?? 0) + 1;
    seen.set(c, n);
    return n === 1 ? c : `${c}_${n}`;
  });
  return rows.map((r) => Object.fromEntries(keys.map((k, i) => [k, r[i] ?? null])));
}
