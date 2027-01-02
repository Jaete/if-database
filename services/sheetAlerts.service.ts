import type { Types } from 'mongoose';
import PlayerModel from '../db/players/players';

// Alerts about the user's own sheets, derived from `status` and `review`:
// nothing is stored. Separate from adventureAlerts.service so the Discord and
// Obsidian dispatcher never sees them.

export type SheetAlertKind = 'sheetApproved' | 'sheetReturned';

/** Public (no auth): never carries the narrator's notes nor who reviewed. */
export interface ISheetAlert {
  /** Stable per review event: a second return is a new alert. */
  id: string;
  kind: SheetAlertKind;
  /** Character name. */
  title: string;
  /** App-relative embed of the sheet: the forum opens it in its modal. */
  sheetPath: string;
}

export interface ISheetAlertState {
  /** True while a sheet awaits review, is returned or was just approved. */
  live: boolean;
  alerts: ISheetAlert[];
}

export interface IAlertedSheet {
  _id: Types.ObjectId | string;
  ownerForumUserId?: number | null;
  name?: string | null;
  status?: string | null;
  review?: { kind: string; at?: string }[] | null;
}

export const APPROVED_ALERT_MS = 7 * 24 * 60 * 60 * 1000;

export function deriveSheetAlerts(
  sheets: IAlertedSheet[],
  forumUserId: number,
  now: number = Date.now()
): ISheetAlertState {
  const state: ISheetAlertState = { live: false, alerts: [] };
  for (const sheet of sheets) {
    if (sheet.ownerForumUserId !== forumUserId) continue;
    if (sheet.status === 'submitted' || sheet.status === 'returned') {
      state.live = true;
    }
    if (sheet.status !== 'returned' && sheet.status !== 'approved') continue;
    const returned = sheet.status === 'returned';
    const entryKind = returned ? 'return' : 'approve';
    const at = sheet.review?.findLast((e) => e.kind === entryKind)?.at;
    // Sheets older than the review flow have no entry: they never warn.
    if (!returned && !(now - Date.parse(at ?? '') <= APPROVED_ALERT_MS)) {
      continue;
    }
    const kind: SheetAlertKind = returned ? 'sheetReturned' : 'sheetApproved';
    state.live = true;
    state.alerts.push({
      id: `sheet:${String(sheet._id)}:${kind}:${at ?? ''}`,
      kind,
      title: sheet.name?.trim() || 'Personagem sem nome',
      sheetPath: `/embed/jogador/${String(sheet._id)}`,
    });
  }
  return state;
}

export async function getSheetAlertStateForUser(
  forumUserId: number
): Promise<ISheetAlertState> {
  const sheets = await PlayerModel.find({
    ownerForumUserId: forumUserId,
    status: { $in: ['submitted', 'returned', 'approved'] },
  })
    .select('ownerForumUserId name status review')
    .lean<IAlertedSheet[]>();
  return deriveSheetAlerts(sheets, forumUserId);
}

/** Owner and state of one sheet, for the sheet page's stream. Null: no sheet. */
export async function getSheetState(
  id: string
): Promise<{ ownerForumUserId?: number; status?: string } | null> {
  return PlayerModel.findById(id)
    .select('ownerForumUserId status')
    .lean<{ ownerForumUserId?: number; status?: string }>();
}
