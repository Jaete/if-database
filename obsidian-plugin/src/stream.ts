/** Keeps the alert stream open. No Obsidian: `fetch` and timers come in. */
import {
  backoffDelay,
  createSseParser,
  parseAlertBatch,
  type IAlertBatch,
} from './logic';

export type StreamStatus = 'connecting' | 'connected' | 'waiting';

export interface IStreamOptions {
  /** Origin of the app. */
  url: string;
  token: string;
  /** Aborting it ends the loop. */
  signal: AbortSignal;
  onAlerts(batch: IAlertBatch): Promise<void>;
  onStatus(status: StreamStatus): void;
  /** Resolves after `ms`, or earlier when the app comes back to the front. */
  sleep(ms: number, signal: AbortSignal): Promise<void>;
  fetch: typeof fetch;
  /** Silence after which the connection is taken as dead (pings are 25 s). */
  idleMs?: number;
}

/** Why the loop ended: stopped by us, or the server refused the token. */
export type StreamEnd = 'stopped' | 'unauthorized';

export async function runStream(options: IStreamOptions): Promise<StreamEnd> {
  const { url, token, signal, onStatus, idleMs = 70_000 } = options;
  const headers = { Authorization: `Bearer ${token}` };
  let attempt = 0;

  while (!signal.aborted) {
    const connection = new AbortController();
    const abort = () => connection.abort();
    signal.addEventListener('abort', abort);
    let idle: ReturnType<typeof setTimeout> | undefined;
    const alive = () => {
      clearTimeout(idle);
      idle = setTimeout(abort, idleMs);
    };
    try {
      onStatus('connecting');
      alive();
      const response = await options.fetch(
        `${url}/api/alerts/obsidian/stream`,
        {
          headers,
          signal: connection.signal,
          cache: 'no-store',
        }
      );
      if (response.status === 401) return 'unauthorized';
      if (!response.ok || !response.body) throw new Error('unavailable');
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      const parse = createSseParser();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        alive();
        for (const e of parse(decoder.decode(value, { stream: true }))) {
          if (e.event === 'revoked') return 'unauthorized';
          if (e.event === 'ready') {
            attempt = 0;
            onStatus('connected');
          }
          if (e.event === 'alerts') {
            // Not acknowledged if this throws: it comes again on reconnect.
            clearTimeout(idle);
            await options.onAlerts(parseAlertBatch(e.data));
            alive();
          }
        }
      }
    } catch {
      // Network or server trouble: try again below.
    } finally {
      clearTimeout(idle);
      signal.removeEventListener('abort', abort);
      connection.abort();
    }
    if (signal.aborted) break;
    onStatus('waiting');
    await options.sleep(backoffDelay(attempt), signal);
    attempt += 1;
  }
  return 'stopped';
}
