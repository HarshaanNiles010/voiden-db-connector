/**
 * Database Connector — main-process part.
 *
 * The drivers need Node (sockets, files), so they run here, not in the page.
 *
 * Running a request: the UI's onBuildRequest turns a db-connection +
 * db-query section into a request with `protocolType: "sql"`, and Voiden
 * hands it to the executor registered below (ctx.request.registerExecutor),
 * the same pipeline REST, gRPC and WebSocket requests go through. The result
 * goes back as a JSON body and is rendered in the response panel.
 *
 * Connections are pooled per URL: running again (Run, Cmd/Ctrl+Enter) while
 * one is open just runs the SQL on it, without reconnecting.
 *
 * The response carries a short-lived `session` token. The response panel's
 * Tables tab sends it to the `schema` IPC handler, which looks up the
 * already-resolved connection — so the page never sees the connection string
 * with secrets filled in.
 */

import type { ElectronExtensionContext, ElectronPlugin } from '@voiden/sdk/electron';
import { createHash, randomUUID } from 'node:crypto';
import { DRIVER_LABELS, describeConnection, detectDriver, redact, unresolvedVariables, type Driver } from './lib/connection';
import { MAX_ROWS, type SchemaResponse, type SqlResponseBody } from './lib/types';
import { createClient, type DriverClient } from './main/drivers';

const IDLE_CLOSE_MS = 5 * 60_000;
const MAX_SESSIONS = 100;
const PROTOCOL = 'sql';

interface CachedClient {
  client: DriverClient;
  lastUsed: number;
  serverVersion?: string;
}

interface Session {
  driver: Driver;
  connection: string;
  projectPath?: string;
}

interface ExecutorContext {
  projectPath?: string;
  requestFilePath?: string;
  resolveVariables(text: string): Promise<string>;
}

type ContextWithExecutors = ElectronExtensionContext & {
  request?: { registerExecutor(protocol: string, execute: (req: any, c: ExecutorContext) => Promise<any>): () => void };
};

class UserError extends Error {}

export default function createDbConnectorMainPlugin(ctx: ContextWithExecutors): ElectronPlugin {
  const clients = new Map<string, CachedClient>();
  const sessions = new Map<string, Session>();
  let sweepTimer: ReturnType<typeof setInterval> | undefined;
  let unregisterExecutor: (() => void) | undefined;

  const clientKey = (driver: Driver, connection: string, projectPath?: string) =>
    // Hashed so the cache never holds the password as a readable key.
    createHash('sha256').update(`${driver}\u0000${projectPath ?? ''}\u0000${connection}`).digest('hex');

  const closeClient = (key: string) => {
    const entry = clients.get(key);
    if (!entry) return;
    clients.delete(key);
    entry.client.close().catch(() => {});
  };

  const sweep = () => {
    const now = Date.now();
    for (const [key, entry] of clients) {
      if (now - entry.lastUsed > IDLE_CLOSE_MS) closeClient(key);
    }
  };

  const getClient = (driver: Driver, connection: string, projectPath?: string) => {
    const key = clientKey(driver, connection, projectPath);
    let entry = clients.get(key);
    const reused = !!entry;
    if (!entry) {
      entry = { client: createClient(driver, connection, projectPath), lastUsed: Date.now() };
      clients.set(key, entry);
    }
    entry.lastUsed = Date.now();
    return { entry, key, reused };
  };

  const openSession = (s: Session) => {
    if (sessions.size >= MAX_SESSIONS) sessions.delete(sessions.keys().next().value!);
    const token = randomUUID();
    sessions.set(token, s);
    return token;
  };

  const describeError = (err: unknown, connection: string | undefined, driver: Driver | undefined) => {
    if (err instanceof UserError) return err.message;
    const e = err as any;
    let message: string = e?.message || String(err);
    if (e?.code === 'ECONNREFUSED') {
      message = `Could not connect${driver ? ` to ${DRIVER_LABELS[driver]}` : ''}: connection refused. Is the server running, and are the host and port right?`;
    } else if (e?.code === 'ENOTFOUND') {
      message = `Could not find the host${e.hostname ? ` "${e.hostname}"` : ''}. Check the connection URL.`;
    } else if (/timeout/i.test(message) && /connect/i.test(message)) {
      message = 'Timed out connecting to the database. Check the host, port and any firewall or VPN.';
    }
    if (e?.position && driver === 'postgres') message += ` (at character ${e.position})`;
    return connection ? redact(message, connection) : message;
  };

  const isConnectionFailure = (err: unknown) => {
    const code = (err as any)?.code;
    return ['ECONNREFUSED', 'ENOTFOUND', 'ECONNRESET', 'ETIMEDOUT', '28P01', '3D000', 'ER_ACCESS_DENIED_ERROR', 'ER_BAD_DB_ERROR'].includes(code);
  };

  /** The executor for `protocolType: "sql"` requests. */
  const execute = async (requestState: any, ectx: ExecutorContext) => {
    const rawConnection = String(requestState?.url ?? '');
    const rawSql = String(requestState?.sql ?? '');
    // Only ever echo the connection with its password masked.
    const requestMeta = { method: 'SQL', url: redact(rawConnection, rawConnection), headers: [] as any[] };

    let connection: string | undefined;
    let driver: Driver | undefined;
    let key: string | undefined;
    const started = performance.now();
    try {
      if (!rawConnection.trim() || rawConnection === 'sql://missing-connection') {
        throw new UserError('Add a database block (type /database) with a connection URL to this request.');
      }
      connection = (await ectx.resolveVariables(rawConnection)).trim();
      requestMeta.url = redact(connection, connection);
      const missing = unresolvedVariables(connection);
      if (missing.length) {
        throw new UserError(
          `Unresolved variable${missing.length > 1 ? 's' : ''} in the connection URL: ${missing.map((m) => `{{${m}}}`).join(', ')}. Add ${missing.length > 1 ? 'them' : 'it'} to your environment.`,
        );
      }
      driver = detectDriver(connection) ?? undefined;
      if (!driver) {
        throw new UserError('Unknown connection URL. Start it with postgres://, mysql://, mariadb:// or sqlite: (for example sqlite:./data.db).');
      }

      const sql = rawSql.trim() ? await ectx.resolveVariables(rawSql) : '';
      const missingInSql = unresolvedVariables(sql);
      if (missingInSql.length) {
        throw new UserError(`Unresolved variable${missingInSql.length > 1 ? 's' : ''} in the SQL: ${missingInSql.map((m) => `{{${m}}}`).join(', ')}.`);
      }

      const got = getClient(driver, connection, ectx.projectPath);
      key = got.key;
      // Also proves the connection works, so it runs even without SQL.
      if (got.entry.serverVersion === undefined) got.entry.serverVersion = (await got.entry.client.serverVersion()) ?? '';
      const connectedMs = Math.round(performance.now() - started);

      const queryStarted = performance.now();
      const result = sql ? await got.entry.client.query(sql, MAX_ROWS) : undefined;
      const queryMs = result ? Math.round(performance.now() - queryStarted) : undefined;

      const body: SqlResponseBody = {
        ok: true,
        driver,
        serverVersion: got.entry.serverVersion || undefined,
        connection: describeConnection(driver, connection),
        connectedMs,
        reused: got.reused,
        queryMs,
        result,
        sql: rawSql.trim() || undefined,
        name: String(requestState?.name ?? '').trim().slice(0, 200) || undefined,
        label: redact(rawConnection, rawConnection),
        session: openSession({ driver, connection, projectPath: ectx.projectPath }),
      };
      return {
        status: 200,
        statusText: result ? 'OK' : 'Connected',
        headers: [['content-type', 'application/json']],
        body: JSON.stringify(body),
        protocol: PROTOCOL,
        requestMeta,
      };
    } catch (err) {
      if (key && isConnectionFailure(err)) closeClient(key);
      const message = describeError(err, connection ?? rawConnection, driver);
      return {
        ok: false,
        status: 0,
        statusText: message,
        error: message,
        protocol: PROTOCOL,
        protocolType: PROTOCOL,
        requestMeta,
      };
    }
  };

  return {
    onload() {
      if (typeof ctx.request?.registerExecutor === 'function') {
        unregisterExecutor = ctx.request.registerExecutor(PROTOCOL, execute);
      } else {
        console.warn('[voiden-db-connector] This Voiden version cannot run plugin protocols; update Voiden to run SQL requests.');
      }

      ctx.ipc.handle('schema', async (_event: unknown, args: { session?: string } = {}): Promise<SchemaResponse> => {
        const s = args.session ? sessions.get(args.session) : undefined;
        if (!s) return { ok: false, error: 'This connection has expired. Run the database request again.' };
        const started = performance.now();
        try {
          const { entry } = getClient(s.driver, s.connection, s.projectPath);
          const tables = await entry.client.schema();
          return { ok: true, driver: s.driver, durationMs: Math.round(performance.now() - started), tables };
        } catch (err) {
          return { ok: false, error: describeError(err, s.connection, s.driver) };
        }
      });

      sweepTimer = setInterval(sweep, 60_000);
      sweepTimer.unref?.();
    },

    async onunload() {
      if (sweepTimer) clearInterval(sweepTimer);
      unregisterExecutor?.();
      ctx.ipc.removeHandler('schema');
      await Promise.all([...clients.values()].map((e) => e.client.close().catch(() => {})));
      clients.clear();
      sessions.clear();
    },
  };
}
