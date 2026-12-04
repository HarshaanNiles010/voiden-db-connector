/**
 * Reading a request's database blocks from editor JSON.
 *
 * Voiden builds one request per section (blocks between request
 * separators), with linked blocks already expanded. A section is a SQL
 * request when it has a db-connection or a db-query block:
 *   - db-connection + db-query → run the SQL
 *   - db-connection only       → connect (shows connection info and tables)
 *   - db-query only            → error: add a database block (or link one)
 */

export const CONNECTION_NODE = 'db-connection';
export const QUERY_NODE = 'db-query';
export const RESPONSE_NODE = 'db-response';

function findFirst(nodes: any[] | undefined, type: string): any | undefined {
  if (!Array.isArray(nodes)) return undefined;
  for (const node of nodes) {
    if (node?.type === type) return node;
    const inner = findFirst(node?.content, type);
    if (inner) return inner;
  }
  return undefined;
}

export interface SqlRequestParts {
  connection: string | undefined;
  sql: string;
  name?: string;
}

/**
 * The connection and SQL for a section, or null when the section has no
 * database blocks (so it's some other kind of request). A request only uses
 * its own db-connection; without one, `connection` is undefined and the run
 * asks for a database block instead of borrowing another request's.
 */
export function readSqlRequest(sectionJson: any): SqlRequestParts | null {
  const content = sectionJson?.content;
  const connectionNode = findFirst(content, CONNECTION_NODE);
  const queryNode = findFirst(content, QUERY_NODE);
  if (!connectionNode && !queryNode) return null;

  const connection = connectionNode?.attrs?.connection;
  return {
    connection: typeof connection === 'string' && connection.trim() ? connection.trim() : undefined,
    sql: String(queryNode?.attrs?.sql ?? ''),
    name: String(queryNode?.attrs?.name ?? '').trim() || undefined,
  };
}

/**
 * Whether the request (section) at the cursor already has a top-level block
 * of `type`. Sections are split at request separators, like core's slash
 * menu does for its singleton check.
 */
export function sectionHasNode(editor: any, type: string): boolean {
  const doc = editor?.state?.doc;
  if (!doc) return false;
  const cursorPos = editor.state.selection.$from.pos;
  let section = 0;
  let cursorSection = 0;
  const found = new Set<number>();
  doc.forEach((child: any, offset: number) => {
    if (child.type.name === 'request-separator') {
      if (cursorPos >= offset + 1 + child.nodeSize) cursorSection = section + 1;
      section++;
    } else if (child.type.name === type) {
      found.add(section);
    }
  });
  return found.has(cursorSection);
}

/**
 * Puts SQL into the db-query block of a request in the open .void file and
 * runs it, so the query lives in the file, not the response panel. The
 * request is found by its section index (top-level request separators
 * before it). With no db-query block, one is added after the section's
 * db-connection (or at the end of the section).
 *
 * Returns false when it can't (no editor, read-only, or a linked block).
 */
export function writeQueryToFile(editor: any, sectionIndex: number, sql: string): boolean {
  if (!editor?.state || !editor.isEditable) return false;
  const doc = editor.state.doc;
  const schemaNode = editor.schema?.nodes?.[QUERY_NODE];
  if (!schemaNode) return false;

  let section = 0;
  let queryPos: number | undefined;
  let queryNode: any;
  let connectionEnd: number | undefined;
  let sectionEnd: number | undefined;
  doc.forEach((child: any, offset: number) => {
    if (child.type.name === 'request-separator') {
      if (section === sectionIndex) sectionEnd ??= offset;
      section++;
      return;
    }
    if (section !== sectionIndex) return;
    if (child.type.name === QUERY_NODE && queryPos === undefined) {
      queryPos = offset;
      queryNode = child;
    }
    if (child.type.name === CONNECTION_NODE && connectionEnd === undefined) connectionEnd = offset + child.nodeSize;
  });
  if (section < sectionIndex) return false;
  sectionEnd ??= doc.content.size;

  let pos: number;
  const tr = editor.state.tr;
  if (queryPos !== undefined) {
    if (queryNode.attrs.importedFrom) return false;
    tr.setNodeMarkup(queryPos, undefined, { ...queryNode.attrs, sql });
    pos = queryPos;
  } else {
    pos = connectionEnd ?? sectionEnd ?? doc.content.size;
    tr.insert(pos, schemaNode.create({ sql }));
  }
  editor.view.dispatch(tr);

  // Run it with the block's own Run button once its view has rendered.
  setTimeout(() => {
    const dom = editor.view.nodeDOM(pos) as HTMLElement | null;
    dom?.scrollIntoView?.({ block: 'nearest' });
    (dom?.querySelector?.('.vdb-run') as HTMLElement | null)?.click();
  }, 50);
  return true;
}
