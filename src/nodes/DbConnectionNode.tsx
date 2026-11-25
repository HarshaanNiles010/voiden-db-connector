/**
 * db-connection block: the connection URL, like a request's URL bar, with a
 * Run button. Running with no SQL block connects and shows the connection
 * details and tables in the response panel. Help (URL formats, variables)
 * is behind the header's "?" icon.
 *
 * Saved attrs: `connection` only.
 */

import React from 'react';
import { mergeAttributes, Node } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { DRIVER_LABELS, detectDriver, unresolvedVariables } from '../lib/connection';
import { CONNECTION_NODE } from '../ui/docUtils';
import { RunButton, useRunRequest, type UseSendRequest } from '../ui/runRequest';

const PLACEHOLDER = 'postgres://user:{{DB_PASSWORD}}@localhost:5432/app';

export function DriverBadge({ connection }: { connection: string }) {
  const driver = detectDriver(connection);
  if (driver) return <span className="vdb-badge">{DRIVER_LABELS[driver]}</span>;
  if (unresolvedVariables(connection).length) {
    return (
      <span className="vdb-badge vdb-unknown" title="Resolved from your environment when it runs">
        {'{{env}}'}
      </span>
    );
  }
  return <span className="vdb-badge vdb-unknown">SQL</span>;
}

export const createDbConnectionNode = (
  NodeViewWrapper: any,
  RequestBlockHeader: any,
  useSendRequest?: UseSendRequest,
) => {
  const View = (props: any) => {
    const { node, editor, updateAttributes } = props;
    const isImported = !!node.attrs.importedFrom;
    const editable = editor.isEditable && !isImported;
    const connection: string = node.attrs.connection ?? '';
    const { canRun, run, onKeyDown } = useRunRequest(useSendRequest, editor);

    return (
      <NodeViewWrapper contentEditable={false}>
        <div className="vdb-block">
          <RequestBlockHeader
            title="DATABASE"
            withBorder={false}
            editor={editor}
            importedDocumentId={node.attrs.importedFrom}
            blockType={CONNECTION_NODE}
          />
          <div className="vdb-row">
            <DriverBadge connection={connection} />
            <input
              className="vdb-input"
              value={connection}
              placeholder={PLACEHOLDER}
              spellCheck={false}
              disabled={!editable}
              onChange={(e) => updateAttributes({ connection: e.target.value })}
              onKeyDown={onKeyDown}
              onKeyUp={(e) => e.stopPropagation()}
              onPaste={(e) => e.stopPropagation()}
            />
            {canRun && <RunButton onRun={run} />}
          </div>
        </div>
      </NodeViewWrapper>
    );
  };

  return Node.create({
    name: CONNECTION_NODE,
    group: 'block',
    atom: true,
    selectable: true,
    draggable: false,

    addAttributes() {
      return {
        connection: { default: '' },
        importedFrom: { default: undefined },
      };
    },

    parseHTML() {
      return [{ tag: CONNECTION_NODE }];
    },

    renderHTML({ HTMLAttributes }) {
      return [CONNECTION_NODE, mergeAttributes(HTMLAttributes)];
    },

    addNodeView() {
      return ReactNodeViewRenderer(View);
    },
  });
};
