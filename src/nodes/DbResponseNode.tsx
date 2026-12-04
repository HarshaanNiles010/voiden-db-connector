/**
 * db-response: the response panel view after running a database request.
 *
 *   header      Connected / Failed, the connection URL (password masked)
 *   Results     rows of the last statement (or rows affected)
 *   Tables      schemas, tables and columns; Query writes a SELECT into the
 *               request's db-query block in the .void file and runs it
 *   Connection  driver, server, host, database, user and timings, as a row
 *
 * Lives only in the response panel's read-only doc, never in a .void file.
 */

import React from 'react';
import { mergeAttributes, Node } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { Check, ChevronDown, ChevronRight, Copy, Loader2 } from 'lucide-react';
import { DRIVER_LABELS, starterQuery, type Driver } from '../lib/connection';
import type { SchemaTable, SqlResponseBody } from '../lib/types';
import { fetchSchema } from '../ui/api';
import { RESPONSE_NODE, writeQueryToFile } from '../ui/docUtils';
import { ResultsTable, plural } from './ResultsTable';
import { diffRows } from '../lib/compare';
import { resultKey, useStoredResults } from '../ui/resultStore';

type Tab = 'results' | 'tables' | 'connection' | 'compare';

const isMac = typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform);

function parseBody(raw: string): SqlResponseBody | null {
  try {
    const v = JSON.parse(raw);
    return v && v.ok === true ? v : null;
  } catch {
    return null;
  }
}

function TablesTab({ session, driver, onQuery }: { session: string; driver: Driver; onQuery: (t: SchemaTable) => void }) {
  const [state, setState] = React.useState<
    { kind: 'loading' } | { kind: 'error'; error: string } | { kind: 'ok'; tables: SchemaTable[]; ms: number }
  >({ kind: 'loading' });
  const [filter, setFilter] = React.useState('');
  const [open, setOpen] = React.useState<Set<string>>(() => new Set());

  const load = React.useCallback(async () => {
    setState({ kind: 'loading' });
    const res = await fetchSchema(session);
    setState(res.ok ? { kind: 'ok', tables: res.tables, ms: res.durationMs } : { kind: 'error', error: res.error });
  }, [session]);

  React.useEffect(() => {
    load();
  }, [load]);

  if (state.kind === 'loading') {
    return (
      <div className="vdb-hint vdb-muted">
        <Loader2 size={13} className="animate-spin" style={{ verticalAlign: '-2px' }} /> Loading tables…
      </div>
    );
  }
  if (state.kind === 'error') return <div className="vdb-hint vdb-err">{state.error}</div>;

  const f = filter.trim().toLowerCase();
  const visible = f
    ? state.tables.filter((t) => t.name.toLowerCase().includes(f) || t.columns.some((c) => c.name.toLowerCase().includes(f)))
    : state.tables;
  const groups = new Map<string, SchemaTable[]>();
  for (const t of visible) groups.set(t.schema, [...(groups.get(t.schema) ?? []), t]);

  const toggle = (key: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });

  return (
    <div>
      <div className="vdb-results-bar">
        <span className="vdb-muted">
          {plural(state.tables.length, 'table')} · {state.ms} ms
        </span>
        <span className="vdb-spacer" />
        <button type="button" className="vdb-btn" onClick={load} title="Reload tables">
          ↻ Reload
        </button>
      </div>
      {state.tables.length > 8 && (
        <input
          className="vdb-input vdb-schema-filter"
          placeholder="Filter tables and columns"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          onKeyDown={(e) => e.stopPropagation()}
        />
      )}
      {!visible.length && <div className="vdb-hint vdb-muted">No tables{f ? ' match' : ' found'}.</div>}
      <div className="vdb-schema">
        {[...groups.entries()].map(([schema, list]) => (
          <div key={schema}>
            {(groups.size > 1 || driver === 'postgres') && <div className="vdb-schema-group">{schema}</div>}
            {list.map((t) => {
              const key = `${t.schema}.${t.name}`;
              const isOpen = open.has(key) || (!!f && visible.length <= 5);
              return (
                <div key={key}>
                  <div className="vdb-tbl" onClick={() => toggle(key)} title={plural(t.columns.length, 'column')}>
                    <span className="vdb-chev">{isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}</span>
                    <span>{t.name}</span>
                    {t.kind === 'view' && <span className="vdb-muted vdb-small">view</span>}
                    <span
                      className="vdb-query-link"
                      title="Put a SELECT for this table in the request's SQL block and run it"
                      onClick={(e) => {
                        e.stopPropagation();
                        onQuery(t);
                      }}
                    >
                      Query
                    </span>
                  </div>
                  {isOpen &&
                    t.columns.map((c) => (
                      <div className="vdb-col" key={c.name}>
                        <span>{c.name}</span>
                        <span className="vdb-muted">{c.type}</span>
                      </div>
                    ))}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

/** This query's rows next to another query's, rows only one side has highlighted. */
function CompareTab({ selfKey, body }: { selfKey: string; body: SqlResponseBody }) {
  const others = useStoredResults().filter((r) => r.key !== selfKey);
  const [otherKey, setOtherKey] = React.useState<string>('');
  const other = others.find((r) => r.key === otherKey) ?? others[others.length - 1];

  if (!body.result) return <div className="vdb-hint vdb-muted">Run SQL in this request first.</div>;
  if (!other?.body.result) {
    return (
      <div className="vdb-hint vdb-muted">
        Nothing to compare yet. Run another SQL request (name it in its SQL block header), then pick it here.
      </div>
    );
  }

  const a = body.result;
  const b = other.body.result;
  const diff = diffRows(a, b);
  const sides: [string, SqlResponseBody, Set<number>, string][] = [
    [selfKey, body, diff.onlyA, 'vdb-row-only-a'],
    [other.key, other.body, diff.onlyB, 'vdb-row-only-b'],
  ];

  return (
    <div>
      <div className="vdb-results-bar">
        <span className="vdb-muted">Compare with</span>
        <select className="vdb-select" value={other.key} onChange={(e) => setOtherKey(e.target.value)}>
          {others.map((r) => (
            <option key={r.key} value={r.key}>
              {r.key}
            </option>
          ))}
        </select>
        <span className="vdb-spacer" />
        <span className="vdb-muted">
          {diff.onlyA.size || diff.onlyB.size
            ? `${plural(diff.onlyA.size, 'row')} only here · ${plural(diff.onlyB.size, 'row')} only in ${other.key}`
            : 'Same rows'}
          {diff.shared.length < Math.max(a.columns.length, b.columns.length) &&
            ` · matched on ${plural(diff.shared.length, 'shared column')}`}
        </span>
      </div>
      <div className="vdb-compare">
        {sides.map(([label, sideBody, only, cls]) => (
          <div className="vdb-compare-side" key={label}>
            <div className="vdb-compare-title vdb-mono" title={sideBody.sql}>
              {label}
            </div>
            <ResultsTable result={sideBody.result!} queryMs={sideBody.queryMs} rowClass={(r) => (only.has(r) ? cls : undefined)} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** One header row of labels, one row of values. */
function ConnectionTab({ body, queryMs }: { body: SqlResponseBody; queryMs?: number }) {
  const c = body.connection;
  const cols = (
    [
      ['Driver', DRIVER_LABELS[body.driver]],
      ['Server', body.serverVersion],
      ['File', c.file],
      ['Host', c.host],
      ['Port', c.port],
      ['Database', c.database],
      ['User', c.user],
      ['SSL', c.ssl],
      ['Connected in', body.reused ? 'already open' : `${body.connectedMs} ms`],
      ['Last query', queryMs !== undefined ? `${queryMs} ms` : undefined],
    ] as [string, string | undefined][]
  ).filter(([, v]) => v);

  return (
    <div className="vdb-table-wrap">
      <table className="vdb-table">
        <thead>
          <tr>
            {cols.map(([k]) => (
              <th key={k}>{k}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            {cols.map(([k, v]) => (
              <td key={k}>{v}</td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export const createDbResponseNode = (
  NodeViewWrapper: any,
  getFileEditor: () => any,
  showToast?: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void,
) => {
  const View = (props: any) => {
    const bodyRaw: string = props.node.attrs.bodyRaw || '';
    const error: string = props.node.attrs.error || '';
    const sectionIndex: number = props.node.attrs.sectionIndex ?? 0;
    const body = React.useMemo(() => (error ? null : parseBody(bodyRaw)), [bodyRaw, error]);

    const [tab, setTab] = React.useState<Tab>(body?.result ? 'results' : 'tables');
    const [rawCopied, setRawCopied] = React.useState(false);

    if (!body) {
      return (
        <NodeViewWrapper contentEditable={false}>
          <div className="vdb-block">
            <div className="vdb-tabs">
              <span className="vdb-pill vdb-pill-err">Failed</span>
            </div>
            <div className="vdb-hint vdb-err">{error || 'Could not read the response.'}</div>
          </div>
        </NodeViewWrapper>
      );
    }

    const queryFromTable = async (t: SchemaTable) => {
      const text = starterQuery(body.driver, t.schema, t.name);
      if (writeQueryToFile(getFileEditor(), sectionIndex, text)) return;
      await navigator.clipboard.writeText(text);
      showToast?.("Couldn't edit the SQL block, so the query was copied instead", 'info');
    };

    const tabs: [Tab, string][] = [
      ['results', 'Results'],
      ['tables', 'Tables'],
      ['connection', 'Connection'],
    ];
    if (body.result?.columns.length) tabs.push(['compare', 'Compare']);

    return (
      <NodeViewWrapper contentEditable={false}>
        <div className="vdb-block">
          <div className="vdb-tabs">
            <span className="vdb-pill">{body.result ? (body.result.command ?? 'OK') : 'Connected'}</span>
            {body.name && <span className="vdb-name">{body.name}</span>}
            <span className="vdb-label vdb-mono" title={body.label}>
              {body.label}
            </span>
          </div>

          <div className="vdb-tabs">
            {tabs.map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`vdb-tab${tab === id ? ' vdb-tab-active' : ''}`}
                onClick={() => setTab(id)}
              >
                {label}
              </button>
            ))}
            <span className="vdb-spacer" />
            <button
              type="button"
              className="vdb-btn"
              title="Copy the connection info and last result as JSON"
              onClick={async () => {
                const { session: _s, ...rest } = body;
                await navigator.clipboard.writeText(JSON.stringify(rest, null, 2));
                setRawCopied(true);
                setTimeout(() => setRawCopied(false), 1500);
              }}
            >
              {rawCopied ? <Check /> : <Copy />} Raw
            </button>
          </div>

          {tab === 'results' && (
            <>
              {!body.result && (
                <div className="vdb-hint vdb-muted">
                  Connected. Write SQL in the request's SQL block and press {isMac ? '⌘' : 'Ctrl'}+Enter, or pick a
                  table in Tables.
                </div>
              )}
              {body.result && (
                <ResultsTable
                  result={body.result}
                  queryMs={body.queryMs}
                  onCopied={(what) => showToast?.(`Copied rows as ${what}`, 'success')}
                />
              )}
            </>
          )}
          {tab === 'tables' && <TablesTab session={body.session} driver={body.driver} onQuery={queryFromTable} />}
          {tab === 'connection' && <ConnectionTab body={body} queryMs={body.queryMs} />}
          {tab === 'compare' && <CompareTab selfKey={resultKey(body.name, sectionIndex)} body={body} />}
        </div>
      </NodeViewWrapper>
    );
  };

  return Node.create({
    name: RESPONSE_NODE,
    group: 'block',
    atom: true,
    selectable: true,
    draggable: false,

    addAttributes() {
      return {
        bodyRaw: { default: '' },
        error: { default: '' },
        sectionIndex: { default: 0 },
      };
    },

    parseHTML() {
      return [{ tag: RESPONSE_NODE }];
    },

    renderHTML({ HTMLAttributes }: any) {
      return ['div', mergeAttributes(HTMLAttributes, { class: 'vdb-response-block' })];
    },

    addNodeView() {
      return ReactNodeViewRenderer(View);
    },
  });
};
