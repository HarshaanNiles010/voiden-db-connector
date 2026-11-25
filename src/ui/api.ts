import { SCHEMA_CHANNEL, type SchemaResponse } from '../lib/types';

async function invoke<T extends { ok: boolean }>(channel: string, args: Record<string, unknown>): Promise<T | { ok: false; error: string }> {
  const ipc = (window as any).electron?.ipc;
  if (!ipc?.invoke) return { ok: false, error: 'This needs the Voiden desktop app.' };
  try {
    return await ipc.invoke(channel, args);
  } catch (err: any) {
    const message = String(err?.message ?? err);
    if (message.includes('No handler registered')) {
      return { ok: false, error: "The plugin's background part isn't running. Restart Voiden." };
    }
    return { ok: false, error: message };
  }
}

/** Loads the tables for a connected session (see main-process.ts). */
export const fetchSchema = (session: string) => invoke<SchemaResponse>(SCHEMA_CHANNEL, { session }) as Promise<SchemaResponse>;

