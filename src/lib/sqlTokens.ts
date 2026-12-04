export type SqlTokenKind = 'keyword' | 'string' | 'ident' | 'number' | 'comment';
export interface SqlToken { from: number; to: number; kind: SqlTokenKind }

const KEYWORDS = new Set(`
select from where and or not in is null as on join inner left right full outer cross natural using
group by order having limit offset fetch first next rows only distinct all any some exists between like ilike
insert into values update set delete returning merge upsert conflict do nothing
create alter drop truncate rename table view index sequence schema database extension trigger function procedure
primary key foreign references unique check default constraint cascade restrict if replace temporary temp
union intersect except case when then else end asc desc nulls with recursive over partition window
begin commit rollback transaction savepoint grant revoke explain analyze vacuum pragma show describe use
true false int integer bigint smallint serial bigserial text varchar char boolean bool date time timestamp
timestamptz interval numeric decimal real double precision float json jsonb uuid bytea blob
count sum avg min max coalesce cast now
`.trim().split(/\s+/));

// Order matters: comments and quoted text first, so keywords inside them aren't matched.
const TOKEN = /--[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|'(?:[^']|'')*'?|"(?:[^"]|"")*"?|`[^`]*`?|\b\d+(?:\.\d+)?\b|\b[A-Za-z_]\w*\b/g;

/** Splits SQL into highlightable tokens. Unterminated strings/comments run to the end. */
export function sqlTokens(text: string): SqlToken[] {
  const out: SqlToken[] = [];
  for (const m of text.matchAll(TOKEN)) {
    const s = m[0];
    const from = m.index!;
    const c = s[0];
    let kind: SqlTokenKind | undefined;
    if (c === '-' || c === '/') kind = 'comment';
    else if (c === "'") kind = 'string';
    else if (c === '"' || c === '`') kind = 'ident';
    else if (c >= '0' && c <= '9') kind = 'number';
    else if (KEYWORDS.has(s.toLowerCase())) kind = 'keyword';
    if (kind) out.push({ from, to: from + s.length, kind });
  }
  return out;
}
