/**
 * Help content for the database blocks, shown from the "?" icon in each
 * block's header (registered with context.registerBlockHelp).
 */

import React from 'react';

const Code = ({ children }: { children: React.ReactNode }) => (
  <code className="bg-accent/10 px-1 rounded text-text">{children}</code>
);

export const DbConnectionHelp = () => (
  <div className="space-y-4">
    <section>
      <h3 className="font-semibold mb-2 text-text">Database</h3>
      <p className="text-sm text-comment">
        The connection URL for this request. Every SQL request needs its own database block; to reuse one, link it from another request or file.
      </p>
    </section>

    <section>
      <h4 className="font-semibold mb-2 text-text">Connection URLs</h4>
      <ul className="list-disc list-inside space-y-1 text-sm text-comment">
        <li>
          <Code>postgres://user:pass@host:5432/db</Code> (add <Code>?sslmode=require</Code> for SSL)
        </li>
        <li>
          <Code>mysql://user:pass@host:3306/db</Code> or <Code>mariadb://…</Code>
        </li>
        <li>
          <Code>sqlite:./data.db</Code> (relative to the project) or <Code>:memory:</Code>
        </li>
      </ul>
    </section>

    <section>
      <h4 className="font-semibold mb-2 text-text">Keep passwords out of the file</h4>
      <p className="text-sm text-comment">
        Use a variable like <Code>{'{{DB_PASSWORD}}'}</Code> from your environment. It's filled in when the request
        runs.
      </p>
      <pre className="bg-accent/10 p-2 rounded text-xs overflow-x-auto text-text mt-2">
        {'postgres://app:{{DB_PASSWORD}}@localhost:5432/app'}
      </pre>
    </section>
  </div>
);

export const DbQueryHelp = () => (
  <div className="space-y-4">
    <section>
      <h3 className="font-semibold mb-2 text-text">SQL</h3>
      <p className="text-sm text-comment">
        The SQL for this request. Press Run or Cmd/Ctrl+Enter to run it on the database connection. Results open in
        the response panel.
      </p>
    </section>

    <section>
      <h4 className="font-semibold mb-2 text-text">Good to know</h4>
      <ul className="list-disc list-inside space-y-1 text-sm text-comment">
        <li>Statements separated by <Code>;</Code> run in order; the result of the last one is shown.</li>
        <li>An open connection is reused, so running again doesn't reconnect.</li>
        <li>Up to 1000 rows are shown. Results are never saved to the file.</li>
        <li>
          <Code>{'{{variables}}'}</Code> work here too, but are pasted in as text, so only use them for trusted values.
        </li>
      </ul>
    </section>
  </div>
);
