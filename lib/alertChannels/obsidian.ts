/**
 * Obsidian is a pull channel: the delivery stays pending until the plugin
 * acknowledges it, so sending only wakes the open streams.
 */
import { alertHub } from '../alertHub';
import type { IAlertAdapter } from './types';

export const obsidianAdapter = {
  type: 'obsidian',
  async send(channel) {
    alertHub().notify(String(channel._id));
    return 'deferred' as const;
  },
} satisfies IAlertAdapter;
