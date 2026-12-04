// SQL highlighting for the SQL block. The host CodeEditor has no "sql" lang
// (unknown langs fall back to JavaScript), and plugin CodeMirror extensions
// apply to every editor, so this one only decorates editors inside .vdb-editor.
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { sqlTokens } from '../lib/sqlTokens';

const marks = {
  keyword: Decoration.mark({ class: 'vdb-sql-keyword' }),
  string: Decoration.mark({ class: 'vdb-sql-string' }),
  ident: Decoration.mark({ class: 'vdb-sql-ident' }),
  number: Decoration.mark({ class: 'vdb-sql-number' }),
  comment: Decoration.mark({ class: 'vdb-sql-comment' }),
};

const build = (view: EditorView): DecorationSet => {
  if (!view.dom.closest('.vdb-editor')) return Decoration.none;
  // shortcut: re-tokenizes the whole doc on each change; fine for hand-written SQL, switch to visibleRanges if huge scripts get slow.
  return Decoration.set(sqlTokens(view.state.doc.toString()).map((t) => marks[t.kind].range(t.from, t.to)));
};

export const sqlHighlight = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    attached: boolean;
    constructor(view: EditorView) {
      this.decorations = build(view);
      this.attached = view.dom.isConnected;
      // Plugins are built before view.dom joins the page; nudge one update once it has.
      if (!this.attached) requestAnimationFrame(() => view.dom.isConnected && view.dispatch({}));
    }
    update(u: ViewUpdate) {
      if (u.docChanged || !this.attached) {
        this.attached = u.view.dom.isConnected;
        this.decorations = build(u.view);
      }
    }
  },
  { decorations: (v) => v.decorations },
);
