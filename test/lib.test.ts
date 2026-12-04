import { describe, expect, it } from 'vitest';
import {
  connectionPassword,
  detectDriver,
  quoteIdent,
  redact,
  sqliteFilePath,
  starterQuery,
  unresolvedVariables,
} from '../src/lib/connection';
import { splitStatements } from '../src/lib/sql';
import { toCell, toCsv, toJsonRows } from '../src/lib/cells';

describe('detectDriver', () => {
  it.each([
    ['postgres://u:p@h/db', 'postgres'],
    ['postgresql://h/db', 'postgres'],
    ['  POSTGRES://h/db', 'postgres'],
    ['mysql://h/db', 'mysql'],
    ['mariadb://h/db', 'mysql'],
    ['sqlite:./a.db', 'sqlite'],
    ['sqlite:///abs/a.db', 'sqlite'],
    [':memory:', 'sqlite'],
    ['./data/app.sqlite3', 'sqlite'],
    ['{{DATABASE_URL}}', null],
    ['redis://h', null],
    ['', null],
  ])('%s → %s', (input, expected) => {
    expect(detectDriver(input)).toBe(expected);
  });
});

describe('sqliteFilePath', () => {
  it('strips the scheme', () => {
    expect(sqliteFilePath('sqlite:./a.db')).toBe('./a.db');
    expect(sqliteFilePath('sqlite:///abs/a.db')).toBe('/abs/a.db');
    expect(sqliteFilePath('data.db')).toBe('data.db');
    expect(sqliteFilePath('sqlite:')).toBe(':memory:');
  });
});

describe('variables', () => {
  it('lists unresolved names once', () => {
    expect(unresolvedVariables('postgres://{{ USER }}:{{PASS}}@h/{{PASS}}')).toEqual(['USER', 'PASS']);
    expect(unresolvedVariables('postgres://u@h/db')).toEqual([]);
  });
});

describe('redact', () => {
  it('hides the password, plain and URL-encoded', () => {
    const conn = 'postgres://alice:p%40ss;w0rd@h/db';
    expect(connectionPassword(conn)).toBe('p@ss;w0rd');
    expect(redact('auth failed for p@ss;w0rd and p%40ss;w0rd', conn)).toBe('auth failed for **** and ****');
  });
  it('hides user:pass@ in any URL in the message', () => {
    expect(redact('cannot reach mysql://bob:secret@db:3306', 'sqlite:./x.db')).toBe('cannot reach mysql://bob:****@db:3306');
  });
});

describe('starterQuery / quoteIdent', () => {
  it('quotes per dialect and drops the default schema', () => {
    expect(starterQuery('postgres', 'public', 'users')).toBe('SELECT *\nFROM "users"\nLIMIT 100;');
    expect(starterQuery('postgres', 'shop', 'Orders')).toBe('SELECT *\nFROM "shop"."Orders"\nLIMIT 100;');
    expect(starterQuery('mysql', 'app', 'users')).toBe('SELECT *\nFROM `users`\nLIMIT 100;');
    expect(quoteIdent('postgres', 'we"ird')).toBe('"we""ird"');
    expect(quoteIdent('mysql', 'we`ird')).toBe('`we``ird`');
  });
});

describe('splitStatements', () => {
  it('splits on top-level semicolons only', () => {
    expect(splitStatements("select 'a;b'; select \"c;d\"; select `e;f`")).toEqual([
      "select 'a;b'",
      'select "c;d"',
      'select `e;f`',
    ]);
  });
  it('ignores semicolons in comments and drops comment-only statements', () => {
    expect(splitStatements('-- a; b\nselect 1; /* ; */ ; # c;\n select 2;')).toEqual(['-- a; b\nselect 1', '# c;\n select 2']);
  });
  it('handles doubled quotes', () => {
    expect(splitStatements("select 'it''s; fine'; select 2")).toEqual(["select 'it''s; fine'", 'select 2']);
  });
  it('treats backslash as a plain character unless asked (SQLite)', () => {
    expect(splitStatements("select 'C:\\'; select 2")).toEqual(["select 'C:\\'", 'select 2']);
  });
  it('honours backslash escapes for MySQL', () => {
    expect(splitStatements("select 'a\\';b'; select 2", { backslashEscapes: true })).toEqual(["select 'a\\';b'", 'select 2']);
  });
  it('returns nothing for blank input', () => {
    expect(splitStatements('  ;  ; -- x')).toEqual([]);
  });
});

describe('cells', () => {
  it('makes values JSON-safe', () => {
    expect(toCell(undefined)).toBe(null);
    expect(toCell(10n)).toBe('10');
    expect(toCell(Number.NaN)).toBe('NaN');
    expect(toCell(new Date('2026-01-02T03:04:05Z'))).toBe('2026-01-02T03:04:05.000Z');
    expect(toCell(new Uint8Array([0xde, 0xad]))).toBe('\\xdead');
    expect(toCell({ a: 1n })).toBe('{"a":"1"}');
  });
  it('CSV-escapes', () => {
    expect(toCsv(['a', 'b'], [['x,y', null], ['say "hi"', 2]])).toBe('a,b\n"x,y",\n"say ""hi""",2');
  });
  it('JSON rows keep duplicate column names apart', () => {
    expect(toJsonRows(['id', 'id', 'name'], [[1, 2, 'a']])).toEqual([{ id: 1, id_2: 2, name: 'a' }]);
  });
});

import { narrowBigInt } from '../src/lib/cells';
import { readSqlRequest } from '../src/ui/docUtils';
import { createRequire } from 'node:module';
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');

describe('SQLite big integers', () => {
  it('keeps safe integers as numbers and big ones exact as text', () => {
    expect(toCell(narrowBigInt(5n))).toBe(5);
    expect(toCell(narrowBigInt(-5n))).toBe(-5);
    expect(toCell(narrowBigInt(9007199254740993n))).toBe('9007199254740993');
    expect(toCell(narrowBigInt(1.5))).toBe(1.5);
  });
  it('a row with a huge value no longer fails the query', () => {
    const db = new DatabaseSync(':memory:');
    db.exec('CREATE TABLE t (v INTEGER); INSERT INTO t VALUES (1), (9007199254740993);');
    const stmt = db.prepare('SELECT v FROM t');
    stmt.setReturnArrays(true);
    stmt.setReadBigInts(true);
    const rows = (stmt.all() as unknown as unknown[][]).map((r) => r.map((v) => toCell(narrowBigInt(v))));
    expect(rows).toEqual([[1], ['9007199254740993']]);
    db.close();
  });
});

describe('readSqlRequest', () => {
  it('uses the request\'s own connection', () => {
    const section = { content: [
      { type: 'db-connection', attrs: { connection: ' sqlite://a.db ' } },
      { type: 'db-query', attrs: { sql: 'SELECT 1' } },
    ] };
    expect(readSqlRequest(section)).toEqual({ connection: 'sqlite://a.db', sql: 'SELECT 1' });
  });
  it('does not borrow a connection when the request has none', () => {
    expect(readSqlRequest({ content: [{ type: 'db-query', attrs: { sql: 'SELECT * FROM test' } }] })).toEqual({
      connection: undefined,
      sql: 'SELECT * FROM test',
    });
  });
  it('ignores sections without database blocks', () => {
    expect(readSqlRequest({ content: [{ type: 'paragraph' }] })).toBe(null);
  });
});

import { sectionHasNode } from '../src/ui/docUtils';

describe('sectionHasNode', () => {
  // Minimal ProseMirror-like doc: each child has a type name and size 2.
  const fakeEditor = (types: string[], cursorPos: number) => ({
    state: {
      selection: { $from: { pos: cursorPos } },
      doc: {
        forEach: (fn: (child: any, offset: number) => void) =>
          types.forEach((t, i) => fn({ type: { name: t }, nodeSize: 2 }, i * 2)),
      },
    },
  });
  const doc = ['db-connection', 'db-query', 'request-separator', 'paragraph'];
  it('sees the SQL block in the cursor\'s request', () => {
    expect(sectionHasNode(fakeEditor(doc, 1), 'db-query')).toBe(true);
  });
  it('does not see another request\'s SQL block', () => {
    expect(sectionHasNode(fakeEditor(doc, 7), 'db-query')).toBe(false);
    expect(sectionHasNode(fakeEditor(doc, 7), 'db-connection')).toBe(false);
  });
});

import { sqlTokens } from '../src/lib/sqlTokens';

describe('sqlTokens', () => {
  const kinds = (sql: string) => sqlTokens(sql).map((t) => [sql.slice(t.from, t.to), t.kind]);

  it('marks keywords, strings, identifiers, numbers and comments', () => {
    expect(kinds(`SELECT "id", name FROM users WHERE age > 21 -- adults`)).toEqual([
      ['SELECT', 'keyword'], ['"id"', 'ident'], ['FROM', 'keyword'], ['WHERE', 'keyword'], ['21', 'number'], ['-- adults', 'comment'],
    ]);
  });

  it('does not match keywords inside strings or comments', () => {
    expect(kinds(`'select it''s' /* from */`)).toEqual([[`'select it''s'`, 'string'], ['/* from */', 'comment']]);
  });

  it('runs unterminated strings and comments to the end', () => {
    expect(kinds(`'abc`)).toEqual([[`'abc`, 'string']]);
    expect(kinds(`/* abc\nselect`)).toEqual([[`/* abc\nselect`, 'comment']]);
  });
});

import { diffRows } from '../src/lib/compare';

describe('diffRows', () => {
  const r = (columns: string[], rows: any[][]) => ({ columns, rows, rowCount: rows.length, truncated: false });

  it('matches rows regardless of order and counts duplicates', () => {
    const d = diffRows(r(['id'], [[1], [2], [2]]), r(['id'], [[2], [3], [1]]));
    expect([...d.onlyA]).toEqual([2]);
    expect([...d.onlyB]).toEqual([1]);
  });

  it('matches on shared columns only, by name', () => {
    const d = diffRows(r(['id', 'name'], [[1, 'a']]), r(['name', 'id', 'extra'], [['a', 1, true]]));
    expect(d.shared).toEqual(['id', 'name']);
    expect(d.onlyA.size + d.onlyB.size).toBe(0);
  });

  it('marks everything different when no columns are shared', () => {
    const d = diffRows(r(['a'], [[1]]), r(['b'], [[1], [2]]));
    expect([...d.onlyA]).toEqual([0]);
    expect([...d.onlyB]).toEqual([0, 1]);
  });
});

describe('readSqlRequest name', () => {
  it('reads the SQL block name, trimmed, or leaves it out', () => {
    const named = { content: [{ type: 'db-query', attrs: { sql: 'SELECT 1', name: ' Active users ' } }] };
    expect(readSqlRequest(named)?.name).toBe('Active users');
    expect(readSqlRequest({ content: [{ type: 'db-query', attrs: { sql: 'x', name: '  ' } }] })?.name).toBeUndefined();
  });
});
