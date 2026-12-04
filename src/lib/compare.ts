import type { QueryResult } from './types';

export interface RowDiff {
  /** Row indexes in `a` with no matching row in `b`. */
  onlyA: Set<number>;
  /** Row indexes in `b` with no matching row in `a`. */
  onlyB: Set<number>;
  /** Columns both results have; rows are matched on these only. */
  shared: string[];
}

/**
 * Matches rows of two results by their values in the columns both share,
 * ignoring order. Duplicates count: two equal rows in `a` need two in `b`.
 */
export function diffRows(a: QueryResult, b: QueryResult): RowDiff {
  const shared = a.columns.filter((c) => b.columns.includes(c));
  const keyOf = (r: QueryResult) => {
    const idx = shared.map((c) => r.columns.indexOf(c));
    return (row: QueryResult['rows'][number]) => JSON.stringify(idx.map((i) => row[i]));
  };
  const onlyA = new Set<number>();
  const onlyB = new Set<number>();
  if (!shared.length) {
    a.rows.forEach((_, i) => onlyA.add(i));
    b.rows.forEach((_, i) => onlyB.add(i));
    return { onlyA, onlyB, shared };
  }

  const unmatchedB = new Map<string, number[]>();
  const keyB = keyOf(b);
  b.rows.forEach((row, i) => {
    const k = keyB(row);
    unmatchedB.set(k, [...(unmatchedB.get(k) ?? []), i]);
  });
  const keyA = keyOf(a);
  a.rows.forEach((row, i) => {
    const list = unmatchedB.get(keyA(row));
    if (list?.length) list.shift();
    else onlyA.add(i);
  });
  for (const list of unmatchedB.values()) for (const i of list) onlyB.add(i);
  return { onlyA, onlyB, shared };
}
