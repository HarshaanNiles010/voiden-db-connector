/**
 * Database drivers. Main process only: imports pg, mysql2 and node:sqlite.
 *
 * Every driver returns rows as arrays (not objects) so a query with two
 * columns of the same name, e.g. `SELECT a.id, b.id`, keeps both.
 */

import { existsSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import pg from 'pg';
import mysql from 'mysql2/promise';
import { sqliteFilePath, type Driver } from '../lib/connection';
import { splitStatements } from '../lib/sql';
import { narrowBigInt, toCell } from '../lib/cells';
import type { QueryResult, SchemaTable } from '../lib/types';

export interface DriverClient {
  query(sql: string, maxRows: number): Promise<QueryResult>;
  schema(): Promise<SchemaTable[]>;
  serverVersion(): Promise<string | undefined>;
  close(): Promise<void>;
}

const CONNECT_TIMEOUT_MS = 10_000;
const QUERY_TIMEOUT_MS = 120_000;

function truncate(rows: unknown[][], maxRows: number) {
  const kept = rows.length > maxRows ? rows.slice(0, maxRows) : rows;
  return { rows: kept.map((r) => r.map(toCell)), rowCount: rows.length, truncated: rows.length > maxRows };
}

function groupColumns(
  rows: { schema: string; table: string; kind: string; column: string | null; type: string | null }[],
): SchemaTable[] {
  const byKey = new Map<string, SchemaTable>();
  for (const r of rows) {
    const key = `${r.schema}\u0000${r.table}`;
    let t = byKey.get(key);
    if (!t) {
      t = { schema: r.schema, name: r.table, kind: /view/i.test(r.kind) ? 'view' : 'table', columns: [] };
      byKey.set(key, t);
    }
    if (r.column) t.columns.push({ name: r.column, type: r.type ?? '' });
  }
  return [...byKey.values()];
}

// ─── Postgres ────────────────────────────────────────────────────────────────

// Keep date/time values as the text Postgres sends. pg's default turns them
// into JS Dates in the machine's local time zone, which shifts DATE values.
const PG_RAW_TEXT_TYPES = new Set([1082 /* date */, 1083 /* time */, 1114 /* timestamp */, 1184 /* timestamptz */, 1266 /* timetz */]);
const pgTypes = {
  getTypeParser: (oid: number, format?: any) =>
    PG_RAW_TEXT_TYPES.has(oid) ? (v: string) => v : (pg.types.getTypeParser as any)(oid, format),
};

function createPostgres(connectionString: string): DriverClient {
  const pool = new pg.Pool({
    connectionString,
    max: 3,
    idleTimeoutMillis: 60_000,
    connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
    query_timeout: QUERY_TIMEOUT_MS,
    types: pgTypes as any,
  });
  // An idle client losing its connection emits on the pool; without a
  // listener that would crash the main process.
  pool.on('error', (err) => console.warn('[voiden-db-connector] postgres pool error:', err.message));

  return {
    async query(sql, maxRows) {
      // No values → simple query protocol, so several statements are allowed;
      // pg then returns one result per statement. Show the last one with rows,
      // or else the last one.
      const res: any = await pool.query({ text: sql, rowMode: 'array' } as any);
      const results: any[] = Array.isArray(res) ? res : [res];
      const shown = [...results].reverse().find((r) => r.fields?.length) ?? results[results.length - 1];
      const columns: string[] = (shown.fields ?? []).map((f: any) => f.name);
      if (!columns.length) {
        return { columns: [], rows: [], rowCount: 0, truncated: false, affectedRows: shown.rowCount ?? 0, command: shown.command };
      }
      return { columns, ...truncate(shown.rows ?? [], maxRows), command: shown.command };
    },
    async schema() {
      const { rows } = await pool.query(`
        SELECT t.table_schema AS schema, t.table_name AS table, t.table_type AS kind,
               c.column_name AS column, c.data_type AS type
        FROM information_schema.tables t
        LEFT JOIN information_schema.columns c
          ON c.table_schema = t.table_schema AND c.table_name = t.table_name
        WHERE t.table_schema NOT IN ('pg_catalog', 'information_schema')
          AND t.table_schema NOT LIKE 'pg_toast%'
        ORDER BY t.table_schema, t.table_name, c.ordinal_position`);
      return groupColumns(rows);
    },
    async serverVersion() {
      const { rows } = await pool.query('SHOW server_version');
      return rows[0]?.server_version ? `PostgreSQL ${rows[0].server_version}` : undefined;
    },
    close: () => pool.end(),
  };
}

// ─── MySQL / MariaDB ─────────────────────────────────────────────────────────

function createMysql(connectionString: string): DriverClient {
  const uri = connectionString.trim().replace(/^mariadb:\/\//i, 'mysql://');
  const pool = mysql.createPool({
    uri,
    connectionLimit: 3,
    connectTimeout: CONNECT_TIMEOUT_MS,
    // Text, not JS Dates (time zone shifts) or lossy numbers.
    dateStrings: true,
    supportBigNumbers: true,
    bigNumberStrings: true,
    multipleStatements: false,
  });

  return {
    async query(sql, maxRows) {
      const statements = splitStatements(sql, { backslashEscapes: true });
      if (!statements.length) return { columns: [], rows: [], rowCount: 0, truncated: false };
      // One connection for the whole block, so SET / temp tables / BEGIN carry over.
      const conn = await pool.getConnection();
      try {
        let last: QueryResult = { columns: [], rows: [], rowCount: 0, truncated: false };
        for (const statement of statements) {
          const [rows, fields] = await conn.query({ sql: statement, rowsAsArray: true, timeout: QUERY_TIMEOUT_MS });
          if (Array.isArray(rows) && Array.isArray(fields)) {
            // A CALL returns several result sets; show the first one.
            const isMulti = Array.isArray(rows[0]) && Array.isArray(fields[0]);
            const set = (isMulti ? rows[0] : rows) as unknown[][];
            const cols = (isMulti ? fields[0] : fields) as any[];
            last = { columns: cols.map((f) => f.name), ...truncate(set, maxRows) };
          } else {
            last = { columns: [], rows: [], rowCount: 0, truncated: false, affectedRows: (rows as any)?.affectedRows ?? 0 };
          }
        }
        return last;
      } finally {
        conn.release();
      }
    },
    async schema() {
      const [rows] = await pool.query(`
        SELECT t.TABLE_SCHEMA AS \`schema\`, t.TABLE_NAME AS \`table\`, t.TABLE_TYPE AS kind,
               c.COLUMN_NAME AS \`column\`, c.COLUMN_TYPE AS type
        FROM information_schema.TABLES t
        LEFT JOIN information_schema.COLUMNS c
          ON c.TABLE_SCHEMA = t.TABLE_SCHEMA AND c.TABLE_NAME = t.TABLE_NAME
        WHERE t.TABLE_SCHEMA = DATABASE()
           OR (DATABASE() IS NULL AND t.TABLE_SCHEMA NOT IN ('mysql', 'information_schema', 'performance_schema', 'sys'))
        ORDER BY t.TABLE_SCHEMA, t.TABLE_NAME, c.ORDINAL_POSITION`);
      return groupColumns(rows as any[]);
    },
    async serverVersion() {
      const [rows] = await pool.query('SELECT VERSION() AS v');
      const v = (rows as any[])[0]?.v;
      return v ? (/mariadb/i.test(v) ? `MariaDB ${v}` : `MySQL ${v}`) : undefined;
    },
    close: () => pool.end(),
  };
}

// ─── SQLite ──────────────────────────────────────────────────────────────────

/** Absolute path of a SQLite file; relative paths are taken from the project folder. */
export function resolveSqlitePath(connection: string, projectPath: string | undefined): string {
  const file = sqliteFilePath(connection);
  if (file === ':memory:') return file;
  const expanded = file.startsWith('~/') ? path.join(process.env.HOME || '', file.slice(2)) : file;
  return path.isAbsolute(expanded) ? expanded : path.resolve(projectPath || process.cwd(), expanded);
}

function createSqlite(filePath: string): DriverClient {
  // Opened per call and closed right after, so the file isn't held open (and
  // locked on Windows) between queries.
  const withDb = <T>(fn: (db: DatabaseSync) => T): T => {
    if (filePath !== ':memory:' && !existsSync(filePath)) {
      throw new Error(`SQLite file not found: ${filePath}`);
    }
    const db = new DatabaseSync(filePath);
    try {
      return fn(db);
    } finally {
      db.close();
    }
  };

  return {
    async query(sql, maxRows) {
      return withDb((db) => {
        const statements = splitStatements(sql);
        let last: QueryResult = { columns: [], rows: [], rowCount: 0, truncated: false };
        for (const statement of statements) {
          const stmt = db.prepare(statement);
          const columns = stmt.columns().map((c) => c.name);
          if (columns.length) {
            stmt.setReturnArrays(true);
            // Without this, one integer past 2^53 throws and no rows come back.
            stmt.setReadBigInts(true);
            const rows: unknown[][] = [];
            let count = 0;
            for (const row of stmt.iterate() as Iterable<unknown[]>) {
              if (rows.length < maxRows) rows.push(row);
              count++;
            }
            last = {
              columns,
              rows: rows.map((r) => r.map((v) => toCell(narrowBigInt(v)))),
              rowCount: count,
              truncated: count > maxRows,
            };
          } else {
            stmt.setReadBigInts(true); // RETURNING-less writes can still report a big last-insert rowid
            const info = stmt.run();
            last = { columns: [], rows: [], rowCount: 0, truncated: false, affectedRows: Number(info.changes) };
          }
        }
        return last;
      });
    },
    async schema() {
      return withDb((db) => {
        const rows = db
          .prepare(
            `SELECT 'main' AS schema, m.name AS "table", m.type AS kind, p.name AS "column", p.type AS type
             FROM sqlite_master m
             LEFT JOIN pragma_table_info(m.name) p
             WHERE m.type IN ('table', 'view') AND m.name NOT LIKE 'sqlite_%'
             ORDER BY m.name, p.cid`,
          )
          .all() as any[];
        return groupColumns(rows);
      });
    },
    async serverVersion() {
      return withDb((db) => {
        const row = db.prepare('SELECT sqlite_version() AS v').get() as any;
        return row?.v ? `SQLite ${row.v}` : undefined;
      });
    },
    async close() {},
  };
}

export function createClient(driver: Driver, connection: string, projectPath: string | undefined): DriverClient {
  switch (driver) {
    case 'postgres':
      return createPostgres(connection);
    case 'mysql':
      return createMysql(connection);
    case 'sqlite':
      return createSqlite(resolveSqlitePath(connection, projectPath));
  }
}
