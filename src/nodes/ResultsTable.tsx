import React from 'react';
import { Copy } from 'lucide-react';
import { toCsv, toJsonRows } from '../lib/cells';
import type { Cell, QueryResult } from '../lib/types';

export const plural = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;

export function resultSummary(result: QueryResult): string {
  if (result.columns.length) {
    return result.truncated
      ? `Showing ${result.rows.length.toLocaleString()} of ${plural(result.rowCount, 'row')}`
      : plural(result.rowCount, 'row');
  }
  return result.affectedRows !== undefined ? `${plural(result.affectedRows, 'row')} affected` : 'Done';
}

function CellView({ value }: { value: Cell }) {
  if (value === null) return <td className="vdb-null">NULL</td>;
  const text = String(value);
  return (
    <td className={typeof value === 'number' ? 'vdb-num' : undefined} title={text.length > 60 ? text : undefined}>
      {text}
    </td>
  );
}

export function ResultsTable({
  result,
  queryMs,
  onCopied,
  rowClass,
}: {
  result: QueryResult;
  queryMs?: number;
  onCopied?: (what: string) => void;
  rowClass?: (row: number) => string | undefined;
}) {
  const timing = queryMs !== undefined ? ` · ${queryMs} ms` : '';
  const copy = async (kind: 'csv' | 'json') => {
    const text =
      kind === 'csv'
        ? toCsv(result.columns, result.rows)
        : JSON.stringify(toJsonRows(result.columns, result.rows), null, 2);
    await navigator.clipboard.writeText(text);
    onCopied?.(kind.toUpperCase());
  };

  if (!result.columns.length) {
    return (
      <div className="vdb-hint">
        <span className="vdb-ok">{resultSummary(result)}</span>
        <span className="vdb-muted">
          {result.command ? ` · ${result.command}` : ''}
          {timing}
        </span>
      </div>
    );
  }

  return (
    <div>
      <div className="vdb-results-bar">
        <span className="vdb-muted">
          {resultSummary(result)}
          {timing}
        </span>
        <span className="vdb-spacer" />
        {result.rows.length > 0 && (
          <>
            <button type="button" className="vdb-btn" onClick={() => copy('csv')} title="Copy the rows shown as CSV">
              <Copy /> CSV
            </button>
            <button type="button" className="vdb-btn" onClick={() => copy('json')} title="Copy the rows shown as JSON">
              <Copy /> JSON
            </button>
          </>
        )}
      </div>
      <div className="vdb-table-wrap">
        <table className="vdb-table">
          <thead>
            <tr>
              <th className="vdb-rownum">#</th>
              {result.columns.map((c, i) => (
                <th key={i}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {result.rows.map((row, r) => (
              <tr key={r} className={rowClass?.(r)}>
                <td className="vdb-rownum">{r + 1}</td>
                {row.map((v, i) => (
                  <CellView key={i} value={v} />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
