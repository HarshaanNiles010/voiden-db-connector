/**
 * Connection-string helpers shared by the UI and the main process.
 * Pure functions, no Node or DOM APIs, so they're easy to unit test.
 */

export type Driver = 'postgres' | 'mysql' | 'sqlite';

export const DRIVER_LABELS: Record<Driver, string> = {
  postgres: 'Postgres',
  mysql: 'MySQL',
  sqlite: 'SQLite',
};

const VARIABLE_RE = /\{\{\s*([^}]+?)\s*\}\}/g;

/** Which driver a connection string is for, or null if it can't be told. */
export function detectDriver(connection: string): Driver | null {
  const s = connection.trim().toLowerCase();
  if (!s) return null;
  if (/^postgres(ql)?:\/\//.test(s)) return 'postgres';
  if (/^(mysql|mariadb):\/\//.test(s)) return 'mysql';
  if (/^sqlite:/.test(s) || s === ':memory:') return 'sqlite';
  if (/\.(db|sqlite|sqlite3|db3)$/.test(s)) return 'sqlite';
  return null;
}

/** `{{NAME}}` references left in a string, without braces. */
export function unresolvedVariables(text: string): string[] {
  const names = new Set<string>();
  for (const m of text.matchAll(VARIABLE_RE)) names.add(m[1]);
  return [...names];
}

/**
 * The file path a SQLite connection string points to, with `sqlite:` /
 * `sqlite://` stripped. Relative paths are returned as-is; the caller
 * resolves them against the project folder.
 */
export function sqliteFilePath(connection: string): string {
  let s = connection.trim();
  s = s.replace(/^sqlite:(\/\/)?/i, '');
  return s || ':memory:';
}

/** The password in a postgres:// or mysql:// URL, if there is one. */
export function connectionPassword(connection: string): string | null {
  try {
    const url = new URL(connection.trim());
    return url.password ? decodeURIComponent(url.password) : null;
  } catch {
    return null;
  }
}

/** Removes a connection's password from a message (driver errors can echo it). */
export function redact(message: string, connection: string): string {
  const forms = new Set<string>();
  const decoded = connectionPassword(connection);
  if (decoded) {
    forms.add(decoded);
    forms.add(encodeURIComponent(decoded));
  }
  // The password exactly as written in the string (its own %-encoding).
  const raw = /^[a-z][a-z0-9+.-]*:\/\/[^:/@\s]*:([^@\s]+)@/i.exec(connection.trim())?.[1];
  if (raw) forms.add(raw);

  let out = message;
  // Longest first, so a form that contains another is masked whole.
  for (const form of [...forms].sort((a, b) => b.length - a.length)) {
    if (form.length >= 2) out = out.split(form).join('****');
  }
  // Also catch any user:pass@ in a URL the driver may have printed.
  return out.replace(/(\b[a-z][a-z0-9+.-]*:\/\/[^:/\s@]+:)[^@\s]+@/gi, '$1****@');
}

export interface ConnectionInfo {
  host?: string;
  port?: string;
  database?: string;
  user?: string;
  file?: string;
  ssl?: string;
}

/** What the Connection tab shows. Never includes the password. */
export function describeConnection(driver: Driver, connection: string): ConnectionInfo {
  if (driver === 'sqlite') return { file: sqliteFilePath(connection) };
  try {
    const url = new URL(connection.trim());
    const params = url.searchParams;
    const socketHost = params.get('host') || params.get('socketPath') || undefined;
    return {
      host: url.hostname || socketHost,
      port: url.port || (driver === 'postgres' ? '5432' : '3306'),
      database: decodeURIComponent(url.pathname.replace(/^\//, '')) || undefined,
      user: url.username ? decodeURIComponent(url.username) : undefined,
      ssl: params.get('sslmode') ?? (params.get('ssl') ? 'on' : undefined),
    };
  } catch {
    return {};
  }
}

/** Quotes a table name for a starter query, per dialect. */
export function quoteIdent(driver: Driver, ...parts: string[]): string {
  const q = driver === 'mysql' ? '`' : '"';
  return parts
    .filter(Boolean)
    .map((p) => q + p.split(q).join(q + q) + q)
    .join('.');
}

/** A `SELECT * … LIMIT 100` for a table, with the schema left out when it's the default one. */
export function starterQuery(driver: Driver, schema: string, table: string): string {
  const skipSchema =
    !schema || (driver === 'postgres' && schema === 'public') || driver === 'sqlite' || driver === 'mysql';
  const name = skipSchema ? quoteIdent(driver, table) : quoteIdent(driver, schema, table);
  return `SELECT *\nFROM ${name}\nLIMIT 100;`;
}
