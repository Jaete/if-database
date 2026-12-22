/** Adapters available to the dispatcher. Empty until a channel is wired in. */
import type { AlertChannelType } from '../../db/alertChannels/alertChannel';
import type { IAlertAdapter } from './types';

export type AlertAdapterRegistry = Map<AlertChannelType, IAlertAdapter>;

declare global {
  var __ifdbAlertAdapters: AlertAdapterRegistry | undefined;
}

export function alertAdapters(): AlertAdapterRegistry {
  globalThis.__ifdbAlertAdapters ??= new Map();
  return globalThis.__ifdbAlertAdapters;
}

export function registerAlertAdapter(adapter: IAlertAdapter): void {
  alertAdapters().set(adapter.type, adapter);
}
