// Scoped styles (vdb- prefix). Colours come from the host theme's CSS
// variables, so the blocks follow light/dark mode and installed themes.
// A community bundle's Tailwind classes aren't in the host stylesheet, hence
// plain CSS injected once.

const accent = 'rgb(var(--common-accent, 255 204 102))';
const primary = 'var(--button-primary-bg, #3fa3d9)';
const mix = (color: string, pct: number) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;
const success = 'var(--status-success, #87d96c)';
const error = 'var(--status-error, #f27983)';
const line = 'var(--ui-line, #2a2f3a)';
const muted = 'var(--syntax-comment, #8a9199)';
const mono = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

const STYLES = `
.vdb-block{border:1px solid ${line};border-radius:6px;margin:8px 0;background:var(--editor-bg);color:var(--editor-fg, var(--ui-fg));font-size:13px;overflow:hidden}
.vdb-block *{box-sizing:border-box}
.vdb-row{display:flex;align-items:center;gap:8px;padding:6px 10px}
.vdb-muted{color:${muted}}
.vdb-small{font-size:12px}
.vdb-mono{font-family:${mono}}
.vdb-input{flex:1;min-width:0;background:transparent;border:1px solid ${line};border-radius:4px;padding:5px 8px;color:inherit;font-family:${mono};font-size:12.5px;outline:none}
.vdb-input:focus{border-color:${primary}}
.vdb-input:disabled{opacity:.7}
.vdb-badge{flex:none;font-size:10.5px;font-weight:600;letter-spacing:.03em;padding:2px 6px;border-radius:4px;background:${mix(accent, 18)};color:${accent};font-family:${mono}}
.vdb-badge.vdb-unknown{background:${mix(muted, 18)};color:${muted}}
.vdb-btn{display:inline-flex;align-items:center;gap:5px;height:24px;padding:0 9px;border-radius:4px;border:1px solid ${line};background:var(--ui-surface, transparent);color:inherit;font-size:12px;cursor:pointer;white-space:nowrap}
.vdb-btn:hover:not(:disabled){background:var(--ui-hover, ${mix(muted, 15)})}
.vdb-btn:disabled{opacity:.5;cursor:default}
.vdb-btn-primary{background:${primary};border-color:${primary};color:var(--button-primary-fg, #fff)}
.vdb-btn-primary:hover:not(:disabled){background:var(--button-primary-hover, ${primary});filter:brightness(1.05)}
.vdb-btn svg{width:13px;height:13px}
.vdb-run{flex:none;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:6px;border:1px solid ${line};background:transparent;color:${success};cursor:pointer}
.vdb-run:hover{background:var(--ui-hover, ${mix(muted, 12)})}
.vdb-status{padding:6px 10px;font-size:12px;border-top:1px solid ${line};display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.vdb-ok{color:${success}}
.vdb-err{color:${error};white-space:pre-wrap;word-break:break-word;font-family:${mono}}
.vdb-editor{border-top:1px solid ${line}}
.vdb-name-input{font:inherit;letter-spacing:inherit;text-transform:none;color:inherit;background:transparent;border:1px solid transparent;border-radius:3px;padding:0 3px;margin-left:-4px;outline:none;max-width:40ch}
.vdb-name-input::placeholder{color:inherit;text-transform:uppercase}
.vdb-name-input:not([readonly]):hover{border-color:${line}}
.vdb-name-input:focus{border-color:${primary}}
.vdb-name{flex:none;font-size:12px;font-weight:600;margin-right:6px}
.vdb-select{background:var(--editor-bg);color:inherit;border:1px solid ${line};border-radius:4px;height:24px;font-size:12px;padding:0 6px}
.vdb-compare{display:flex;flex-wrap:wrap}
.vdb-compare-side{flex:1 1 320px;min-width:0;border-right:1px solid ${line}}
.vdb-compare-title{padding:5px 10px;font-size:12px;font-weight:600;border-bottom:1px solid ${line}}
.vdb-table tr.vdb-row-only-a td{background:${mix(error, 12)}}
.vdb-table tr.vdb-row-only-b td{background:${mix(success, 12)}}
.vdb-editor .vdb-sql-keyword{color:var(--syntax-keyword, #c586c0)}
.vdb-editor .vdb-sql-string{color:var(--syntax-string, #ce9178)}
.vdb-editor .vdb-sql-ident{color:var(--syntax-entity, #9cdcfe)}
.vdb-editor .vdb-sql-number{color:var(--syntax-constant, #b5cea8)}
.vdb-editor .vdb-sql-comment{color:${muted};font-style:italic}
.vdb-results{border-top:1px solid ${line}}
.vdb-results-bar{display:flex;align-items:center;gap:10px;padding:5px 10px;font-size:12px;border-bottom:1px solid ${line}}
.vdb-results-bar .vdb-spacer{flex:1}
.vdb-table-wrap{max-height:65vh;overflow:auto}
.vdb-table{border-collapse:collapse;font-family:${mono};font-size:12px;width:max-content;max-width:none}
.vdb-table th,.vdb-table td{border-bottom:1px solid ${line};border-right:1px solid ${line};padding:4px 10px;text-align:left;vertical-align:top;max-width:420px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.vdb-table th{position:sticky;top:0;background:var(--ui-panel-bg, var(--editor-bg));font-weight:600;z-index:1}
.vdb-table td.vdb-rownum,.vdb-table th.vdb-rownum{color:${muted};text-align:right;width:1%;user-select:none}
.vdb-table td.vdb-null{color:${muted};font-style:italic}
.vdb-table td.vdb-num{text-align:right}
.vdb-table tr:hover td{background:${mix(muted, 8)}}
.vdb-schema{max-height:65vh;overflow:auto;padding:4px 0}
.vdb-schema-filter{margin:4px 10px 6px;width:calc(100% - 20px)}
.vdb-schema-group{padding:4px 10px 2px;font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:${muted}}
.vdb-tbl{display:flex;align-items:center;gap:6px;padding:3px 10px;cursor:pointer;font-family:${mono};font-size:12.5px}
.vdb-tbl:hover{background:var(--ui-hover, ${mix(muted, 12)})}
.vdb-tbl .vdb-chev{width:12px;color:${muted};flex:none;text-align:center}
.vdb-tbl .vdb-query-link{margin-left:auto;font-family:inherit;font-size:11.5px;color:${primary};opacity:0}
.vdb-tbl:hover .vdb-query-link{opacity:1}
.vdb-col{display:flex;gap:10px;padding:2px 10px 2px 38px;font-family:${mono};font-size:12px}
.vdb-col .vdb-muted{margin-left:auto}
.vdb-tabs{display:flex;align-items:center;gap:4px;padding:6px 8px;border-bottom:1px solid ${line}}
.vdb-tabs .vdb-spacer{flex:1}
.vdb-tab{height:24px;padding:0 10px;border:0;border-radius:4px;background:transparent;color:${muted};font-size:12px;cursor:pointer}
.vdb-tab:hover{color:inherit;background:var(--ui-hover, ${mix(muted, 12)})}
.vdb-tab-active{color:inherit;background:${mix(primary, 18)}}
.vdb-pill{white-space:nowrap;flex:none;font-size:11px;font-weight:600;padding:2px 8px;border-radius:999px;margin-right:6px;background:${mix(success, 18)};color:${success}}
.vdb-pill-err{background:${mix(error, 18)};color:${error}}
.vdb-label{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;color:${muted}}
.vdb-run:disabled{opacity:.5;cursor:default}
.vdb-kv{border-collapse:collapse;margin:6px 0;font-size:12.5px}
.vdb-kv td{padding:4px 12px;vertical-align:top}
.vdb-kv td:first-child{width:120px}
.vdb-hint{padding:6px 10px;font-size:12px}
.vdb-hint code{font-family:${mono};font-size:11.5px;padding:1px 4px;border-radius:3px;background:${mix(muted, 15)}}
`;

const STYLE_ID = 'voiden-db-connector-styles';

export function ensureStyles() {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const el = document.createElement('style');
  el.id = STYLE_ID;
  el.textContent = STYLES;
  document.head.appendChild(el);
}

export function removeStyles() {
  document.getElementById(STYLE_ID)?.remove();
}
