// Last result of each SQL request run this session, so the response panel can
// compare one query with another. Memory only: nothing is written to disk.
import React from 'react';
import type { SqlResponseBody } from '../lib/types';

export interface StoredResult {
  key: string;
  body: SqlResponseBody;
}

// shortcut: keyed by block name or request number, so unnamed requests in different files share "Request 1"; key by file path if the host starts passing one.
export const resultKey = (name: string | undefined, sectionIndex: number) => name?.trim() || `Request ${sectionIndex + 1}`;

let results: StoredResult[] = [];
const listeners = new Set<() => void>();

export function rememberResult(name: string | undefined, sectionIndex: number, body: SqlResponseBody) {
  const key = resultKey(name, sectionIndex);
  results = [...results.filter((r) => r.key !== key), { key, body }];
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const useStoredResults = () => React.useSyncExternalStore(subscribe, () => results);
