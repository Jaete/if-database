/**
 * In-process registry of the open Obsidian streams: the adapter wakes them and
 * the limits are enforced here. Streams also re-read on their own, so a
 * missed wake only delays an alert.
 */
export const MAX_STREAMS_PER_CHANNEL = 2;
export const MAX_STREAMS = 100;

export interface IAlertStream {
  /** There may be new pending deliveries. */
  wake(): void;
  close(): void;
}

export interface IAlertHub {
  /** Returns the removal function, or null when a limit is reached. */
  add(channelId: string, stream: IAlertStream): (() => void) | null;
  notify(channelId: string): void;
  closeChannel(channelId: string): void;
}

export function createAlertHub(
  maxPerChannel = MAX_STREAMS_PER_CHANNEL,
  maxTotal = MAX_STREAMS
): IAlertHub {
  const channels = new Map<string, Set<IAlertStream>>();
  let total = 0;
  return {
    add(channelId, stream) {
      const set = channels.get(channelId) ?? new Set<IAlertStream>();
      if (total >= maxTotal || set.size >= maxPerChannel) return null;
      set.add(stream);
      channels.set(channelId, set);
      total += 1;
      return () => {
        if (!set.delete(stream)) return;
        total -= 1;
        if (!set.size) channels.delete(channelId);
      };
    },
    notify(channelId) {
      for (const stream of [...(channels.get(channelId) ?? [])]) stream.wake();
    },
    closeChannel(channelId) {
      for (const stream of [...(channels.get(channelId) ?? [])]) stream.close();
    },
  };
}

// The instrumentation and the routes may load separate copies of this module.
declare global {
  var __ifdbAlertHub: IAlertHub | undefined;
}

export function alertHub(): IAlertHub {
  globalThis.__ifdbAlertHub ??= createAlertHub();
  return globalThis.__ifdbAlertHub;
}
