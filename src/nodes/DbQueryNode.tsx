/**
 * db-query block: the SQL for a request, like a request body. Run with the
 * Run button or Cmd/Ctrl+Enter; results show in the response panel.
 *
 * Saved attrs: `sql` only.
 */

import React from 'react';
import { mergeAttributes, Node } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { QUERY_NODE } from '../ui/docUtils';
import { RunButton, useRunRequest, type UseSendRequest } from '../ui/runRequest';

export const createDbQueryNode = (
  NodeViewWrapper: any,
  RequestBlockHeader: any,
  CodeEditor: any,
  useSendRequest?: UseSendRequest,
) => {
  const View = (props: any) => {
    const { node, editor, updateAttributes } = props;
    const isImported = !!node.attrs.importedFrom;
    const editable = editor.isEditable && !isImported;
    const sql: string = node.attrs.sql ?? '';
    const { canRun, run, onKeyDown } = useRunRequest(useSendRequest, editor);

    return (
      <NodeViewWrapper contentEditable={false}>
        <div className="vdb-block">
          <RequestBlockHeader
            title="SQL"
            withBorder={false}
            editor={editor}
            importedDocumentId={node.attrs.importedFrom}
            blockType={QUERY_NODE}
            actions={canRun ? <RunButton onRun={run} /> : undefined}
          />
          <div className="vdb-editor" onKeyDown={onKeyDown} onKeyUp={(e) => e.stopPropagation()}>
            <CodeEditor
              tiptapProps={{
                ...props,
                node: { ...node, attrs: { ...node.attrs, body: sql } },
                updateAttributes: (attrs: any) => {
                  if (attrs.body !== undefined) updateAttributes({ sql: attrs.body });
                },
              }}
              lang="plaintext"
              readOnly={!editable}
            />
          </div>
        </div>
      </NodeViewWrapper>
    );
  };

  return Node.create({
    name: QUERY_NODE,
    group: 'block',
    atom: true,
    selectable: true,
    draggable: false,

    addAttributes() {
      return {
        sql: { default: '' },
        importedFrom: { default: undefined },
      };
    },

    parseHTML() {
      return [{ tag: QUERY_NODE }];
    },

    renderHTML({ HTMLAttributes }) {
      return [QUERY_NODE, mergeAttributes(HTMLAttributes)];
    },

    addNodeView() {
      return ReactNodeViewRenderer(View);
    },
  });
};
