/**
 * Database Connector — UI part.
 *
 * A SQL request is a section with a db-connection block (the URL) and a
 * db-query block (the SQL). It runs through Voiden's normal request
 * pipeline, like REST, gRPC or WebSocket requests:
 *
 *   onBuildRequest     section → { protocolType: "sql", url, sql }
 *   (main process)     the plugin's executor for "sql" runs it (main-process.ts)
 *   onProcessResponse  JSON body → db-response view in the response panel
 */

import type React from 'react';
import type { CorePluginContext } from '@voiden/sdk/ui';
import manifest from '../manifest.json';
import { createDbConnectionNode } from './nodes/DbConnectionNode';
import { createDbQueryNode } from './nodes/DbQueryNode';
import { createDbResponseNode } from './nodes/DbResponseNode';
import { PROTOCOL } from './lib/types';
import { CONNECTION_NODE, QUERY_NODE, RESPONSE_NODE, readSqlRequest, sectionHasNode } from './ui/docUtils';
import { ensureStyles, removeStyles } from './ui/styles';
import { sqlHighlight } from './ui/sqlHighlight';
import { rememberResult } from './ui/resultStore';
import { DbConnectionHelp, DbQueryHelp } from './help';

type PluginContext = CorePluginContext & {
  registerBlockHelp?: (help: Record<string, React.ComponentType>) => void;
  registerBlockOutlineMeta?: (meta: Record<string, { label: string; icon?: string; docsUrl?: string }>) => void;
};

// Gives the pipeline a URL when the file has no connection yet, so the
// executor can answer with "add a database block" instead of the app's
// generic "nothing to run".
const MISSING_CONNECTION = 'sql://missing-connection';

export default function createDbConnectorPlugin(context: PluginContext) {
  const ctx = context as any;

  return {
    onload: async () => {
      ensureStyles();

      const { NodeViewWrapper, RequestBlockHeader, CodeEditor } = ctx.ui.components;
      const showToast = ctx.ui.showToast?.bind(ctx.ui);

      const useSendRequest = ctx.ui.hooks?.useSendRestRequest;
      context.registerVoidenExtension(createDbConnectionNode(NodeViewWrapper, RequestBlockHeader, useSendRequest));
      context.registerVoidenExtension(createDbQueryNode(NodeViewWrapper, RequestBlockHeader, CodeEditor, useSendRequest));
      ctx.registerCodemirrorExtension?.(sqlHighlight);
      const getFileEditor = () => context.project.getActiveEditor('voiden');
      context.registerVoidenExtension(createDbResponseNode(NodeViewWrapper, getFileEditor, showToast));

      // Lets a connection block be linked into other files.
      context.registerLinkableNodeTypes([CONNECTION_NODE, QUERY_NODE]);

      // Registered block owners get scoped Cmd+A / paste behaviour.
      for (const blockType of manifest.capabilities.blocks.owns) {
        context.paste.registerBlockOwner({ blockType, allowExtensions: false } as any);
      }

      // The "?" icon in each block's header.
      context.registerBlockHelp?.({ [CONNECTION_NODE]: DbConnectionHelp, [QUERY_NODE]: DbQueryHelp });

      context.registerBlockOutlineMeta?.({
        [CONNECTION_NODE]: { label: 'Database', icon: 'Database' },
        [QUERY_NODE]: { label: 'SQL', icon: 'Table2' },
      });

      context.onBuildRequest(async (request: any, editor: any) => {
        const sectionJson = editor.getJSON();
        // Each request uses only its own database block, never another request's.
        const parts = readSqlRequest(sectionJson);
        if (!parts) return request; // not a SQL section

        const helpers = ctx.helpers?.requestUtils;
        const base = helpers?.createNewRequestObject
          ? helpers.createNewRequestObject({ method: 'SQL', url: parts.connection ?? MISSING_CONNECTION })
          : { ...request, method: 'SQL', url: parts.connection ?? MISSING_CONNECTION, headers: [], params: [], path_params: [] };

        return { ...base, protocolType: PROTOCOL, sql: parts.sql, name: parts.name };
      });

      // Every protocol renders its own response doc; openVoidenTab is also
      // what clears the response panel's loading state.
      context.onProcessResponse(async (response: any) => {
        if (response.protocol !== PROTOCOL && response.protocolType !== PROTOCOL) return;

        const statusCode = response.statusCode ?? response.status ?? 0;
        const failed = statusCode === 0 || !!response.error;
        const bodyRaw = typeof response.body === 'string' ? response.body : response.body ? JSON.stringify(response.body) : '';
        if (!failed) {
          try {
            const body = JSON.parse(bodyRaw);
            if (body?.ok && body.result) rememberResult(body.name, response.__sectionIndex ?? 0, body);
          } catch {
            // Not JSON: nothing to compare; the response view shows the error.
          }
        }

        const responseDoc: any = {
          type: 'doc',
          attrs: {
            statusCode,
            statusMessage: response.statusMessage ?? response.statusText ?? '',
            elapsedTime: response.elapsedTime ?? 0,
            url: response.requestMeta?.url ?? response.url,
            requestMeta: response.requestMeta,
            protocol: PROTOCOL,
          },
          content: [
            {
              type: RESPONSE_NODE,
              attrs: {
                bodyRaw: failed ? '' : bodyRaw,
                error: failed ? String(response.error || response.statusMessage || 'Request failed') : '',
                sectionIndex: response.__sectionIndex ?? 0,
              },
            },
          ],
        };
        if (response.__sectionIndex !== undefined) responseDoc.attrs.sectionIndex = response.__sectionIndex;
        if (response.__sectionColorIndex !== undefined) responseDoc.attrs.sectionColorIndex = response.__sectionColorIndex;
        if (response.__sectionLabel) responseDoc.attrs.sectionLabel = response.__sectionLabel;

        await context.openVoidenTab(failed ? 'SQL error' : 'SQL result', responseDoc, { readOnly: true });
      });

      context.addVoidenSlashGroup({
        name: 'database',
        title: 'Database',
        commands: [
          {
            name: 'db-connection',
            label: 'Database Request',
            description: 'Connect to Postgres, MySQL or SQLite and write SQL to run against it',
            slash: '/database',
            aliases: ['db', 'postgres', 'mysql', 'sqlite'],
            icon: 'Database',
            // One database block per request: greyed out once the section has one.
            singleton: true,
            compareKeys: [CONNECTION_NODE],
            action: (editor: any) => {
              if (!editor || sectionHasNode(editor, CONNECTION_NODE)) return;
              // Only add an SQL block if the request doesn't have one yet.
              const blocks: any[] = [{ type: CONNECTION_NODE, attrs: { connection: '' } }];
              if (!sectionHasNode(editor, QUERY_NODE)) blocks.push({ type: QUERY_NODE, attrs: { sql: '' } });
              blocks.push({ type: 'paragraph' });
              editor.chain().focus().insertContent(blocks).run();
            },
          },
          {
            name: 'db-query',
            label: 'SQL Query',
            description: 'SQL that runs on the database connection when the request runs (Cmd/Ctrl+Enter)',
            slash: '/sql',
            aliases: ['query'],
            icon: 'Table2',
            // One SQL block per request.
            singleton: true,
            compareKeys: [QUERY_NODE],
            action: (editor: any) => {
              if (!editor || sectionHasNode(editor, QUERY_NODE)) return;
              editor
                ?.chain()
                .focus()
                .insertContent([{ type: QUERY_NODE, attrs: { sql: '' } }, { type: 'paragraph' }])
                .run();
            },
          },
        ],
      });
    },

    onunload: async () => {
      ctx.unregisterCodemirrorExtension?.(sqlHighlight);
      removeStyles();
    },

    metadata: manifest,
  };
}
