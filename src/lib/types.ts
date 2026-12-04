import type { ConnectionInfo, Driver } from './connection';

/** A cell value as it crosses IPC: JSON-safe. */
export type Cell = string | number | boolean | null;

export interface QueryResult {
  columns: string[];
  rows: Cell[][];
  /** Rows the query returned (may be more than `rows.length` when truncated). */
  rowCount: number;
  /** Set for INSERT/UPDATE/DELETE and other statements that return no rows. */
  affectedRows?: number;
  truncated: boolean;
  /** e.g. SELECT, INSERT — when the driver reports it. */
  command?: string;
}

export interface SchemaTable {
  schema: string;
  name: string;
  kind: 'table' | 'view';
  columns: { name: string; type: string }[];
}

/** JSON body of a successful `sql` response, rendered by the db-response node. */
export interface SqlResponseBody {
  ok: true;
  driver: Driver;
  serverVersion?: string;
  connection: ConnectionInfo;
  /** Time to get a working connection (includes the version check on first use). */
  connectedMs: number;
  /** True when an open connection was reused instead of connecting again. */
  reused?: boolean;
  /** Time the query took; absent when the request had no SQL. */
  queryMs?: number;
  /** Absent when the request had no SQL (connect only). */
  result?: QueryResult;
  /** The SQL the request ran (from the db-query block). */
  sql?: string;
  /** The SQL block's name, when the user gave it one. */
  name?: string;
  /** The connection URL as written, password masked. */
  label: string;
  /** Token for the query/schema IPC handlers. Expires when Voiden restarts. */
  session: string;
}

export type SchemaResponse =
  | { ok: true; driver: Driver; durationMs: number; tables: SchemaTable[] }
  | { ok: false; error: string };

export const PLUGIN_ID = 'voiden-db-connector';
export const PROTOCOL = 'sql';
export const SCHEMA_CHANNEL = `ext:${PLUGIN_ID}:schema`;

/** Rows sent back per query; the rest is counted but not sent. */
export const MAX_ROWS = 1000;
