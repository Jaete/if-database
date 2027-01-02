// Server-side "a sheet of this user changed state" signal, for the forum's bell
// and the sheet page. Same fan-out as adventureEvents, keyed by the owner's
// forum user id.
import {
  createAdventureEvents,
  type IAdventureEvents,
  type IChangeSource,
} from './adventureEvents';

/** Watches `status` updates of the players collection (needs a replica set). */
export const mongoSheetChangeSource: IChangeSource = {
  async open({ onChange, onEnd }) {
    const { connectDB } = await import('./db');
    await connectDB();
    const { default: Player } = await import('../db/players/players');
    const stream = Player.watch(
      [
        {
          $match: {
            operationType: 'update',
            'updateDescription.updatedFields.status': { $exists: true },
          },
        },
        {
          $project: {
            operationType: 1,
            documentKey: 1,
            'fullDocument.ownerForumUserId': 1,
          },
        },
      ],
      // The lookup is only to learn the owner of the sheet.
      { fullDocument: 'updateLookup' }
    );
    let ended = false;
    const end = (error?: unknown) => {
      if (ended) return;
      ended = true;
      onEnd(error);
    };
    stream.on('change', (event: unknown) => {
      const owner = (event as { fullDocument?: { ownerForumUserId?: unknown } })
        .fullDocument?.ownerForumUserId;
      // No owner, nobody to tell (a null key would wake everyone).
      if (typeof owner === 'number') onChange(owner, 'data');
    });
    stream.on('error', (error: unknown) => end(error ?? new Error('error')));
    stream.on('close', () => end());
    return {
      close() {
        ended = true;
        stream.close().catch(() => undefined);
      },
    };
  },
};

// Per-process singleton (survives dev HMR).
declare global {
  var __ifdbSheetEvents: IAdventureEvents | undefined;
}

export function sheetEvents(): IAdventureEvents {
  globalThis.__ifdbSheetEvents ??= createAdventureEvents({
    source: mongoSheetChangeSource,
    // The bell and several sheet tabs share one user's slots.
    maxPerUser: 8,
  });
  return globalThis.__ifdbSheetEvents;
}
