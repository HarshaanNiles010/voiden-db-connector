/**
 * Splits SQL text into statements on top-level semicolons, skipping
 * semicolons inside quotes, quoted identifiers and comments. Statements that
 * are only comments or whitespace are dropped.
 *
 * Used for SQLite (node:sqlite's prepare() silently runs only the first
 * statement) and MySQL (multipleStatements stays off). Postgres takes the
 * whole text as is.
 */
export function splitStatements(sql: string, opts: { backslashEscapes?: boolean } = {}): string[] {
  const backslashEscapes = opts.backslashEscapes ?? false;
  const out: string[] = [];
  let start = 0;
  let hasCode = false;
  let i = 0;
  const n = sql.length;

  const push = (end: number) => {
    if (hasCode) out.push(sql.slice(start, end).trim());
    start = end + 1;
    hasCode = false;
  };

  while (i < n) {
    const c = sql[i];
    const next = sql[i + 1];

    if (c === '-' && next === '-') {
      const nl = sql.indexOf('\n', i);
      i = nl === -1 ? n : nl + 1;
      continue;
    }
    if (c === '#') {
      // MySQL line comment; harmless to treat it as one for SQLite too, since
      // '#' isn't valid outside strings there.
      const nl = sql.indexOf('\n', i);
      i = nl === -1 ? n : nl + 1;
      continue;
    }
    if (c === '/' && next === '*') {
      const end = sql.indexOf('*/', i + 2);
      i = end === -1 ? n : end + 2;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      hasCode = true;
      i++;
      while (i < n) {
        if (backslashEscapes && sql[i] === '\\' && c !== '`' && i + 1 < n) {
          // MySQL: backslash escapes inside '...' and "..." strings
          i += 2;
          continue;
        }
        if (sql[i] === c) {
          if (sql[i + 1] === c) {
            i += 2; // doubled quote = escaped quote
            continue;
          }
          break;
        }
        i++;
      }
      i++;
      continue;
    }
    if (c === '[') {
      // SQLite/MSSQL-style [identifier]
      hasCode = true;
      const end = sql.indexOf(']', i + 1);
      i = end === -1 ? n : end + 1;
      continue;
    }
    if (c === ';') {
      push(i);
      i++;
      continue;
    }
    if (!/\s/.test(c)) hasCode = true;
    i++;
  }
  push(n);
  return out;
}
