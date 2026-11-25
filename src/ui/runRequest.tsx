/**
 * Running the request a block belongs to.
 *
 * Voiden's global Cmd/Ctrl+Enter picks the request from ProseMirror's cursor.
 * A section made only of atom blocks (like ours) has no text position for the
 * cursor, so the shortcut would run a neighbouring request. Instead, the Run
 * button and Cmd/Ctrl+Enter inside our blocks call `refetchFromElement`,
 * which finds the section from the DOM — the same path core's own Run
 * buttons and the MCP plugin use.
 */

import React from 'react';
import { Play } from 'lucide-react';

export type UseSendRequest = (editor: any) => { refetchFromElement?: (el: HTMLElement) => void } | null;

export const isRunShortcut = (e: React.KeyboardEvent) => (e.metaKey || e.ctrlKey) && !e.shiftKey && e.key === 'Enter';

const isMac = typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform);

export function useRunRequest(useSendRequest: UseSendRequest | undefined, editor: any) {
  const send = useSendRequest ? useSendRequest(editor) : null;
  const run = React.useCallback(
    (el: HTMLElement | null) => {
      if (el && send?.refetchFromElement) send.refetchFromElement(el);
    },
    [send],
  );

  /** Key handler for inputs/editors in the block: Cmd/Ctrl+Enter runs this request; other keys stay out of ProseMirror. */
  const onKeyDown = React.useCallback(
    (e: React.KeyboardEvent) => {
      if (isRunShortcut(e) && send?.refetchFromElement) {
        e.preventDefault();
        e.stopPropagation(); // not the app-wide shortcut, which would pick the wrong request
        run(e.currentTarget as HTMLElement);
        return;
      }
      // Cmd/Ctrl+Shift+Enter (Run All) still reaches the app.
      if (!(e.metaKey || e.ctrlKey) || e.key !== 'Enter') e.stopPropagation();
    },
    [run, send],
  );

  return { canRun: !!send?.refetchFromElement, run, onKeyDown };
}

export function RunButton({ onRun }: { onRun: (el: HTMLElement) => void }) {
  return (
    <button
      type="button"
      className="vdb-run"
      title={`Run this request (${isMac ? '⌘' : 'Ctrl'}+Enter)`}
      onClick={(e) => {
        e.stopPropagation();
        onRun(e.currentTarget);
      }}
    >
      <Play size={12} />
    </button>
  );
}
