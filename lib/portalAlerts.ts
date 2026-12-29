// Adventure alerts of the portal's bell: same rules as the forum's script
// (.forum-frontend/aventura-avisos.js).

import type { PostAlertKind } from './adventurePostRound';

export interface IBellAlert {
  id: string;
  kind: PostAlertKind;
  title: string;
  actor: string;
  // Forum-relative topic link; '' when the server's one is not trusted.
  path: string;
}

// Alert ids the user dismissed, already saw in the strip or read by opening the
// panel (saved by the forum).
export interface IAlertMarks {
  dismissed: string[];
  seen: string[];
  read: string[];
}

export type AlertOp = 'dismiss' | 'restore' | 'seen' | 'read';

const KEEP = 50;
const MAX_ALERTS = 20;
const PATH_RE = /^\/t\d{1,9}(p\d+)?-[a-z0-9-]*#\d+$/;
const ID_RE = /^[\w.-]{1,80}$/;

const TEXT: Record<PostAlertKind, string> = {
  lastPlayer: 'Só falta você!',
  allPosted: 'Todos os jogadores já postaram',
  playerPosted: 'Um jogador postou',
  narratorPosted: 'O narrador postou',
};

export function alertLabel({ kind, actor }: IBellAlert): string {
  if (!actor) return TEXT[kind];
  if (kind === 'playerPosted') return `${actor} postou`;
  return kind === 'narratorPosted' ? `O narrador ${actor} postou` : TEXT[kind];
}

/** A list of alert ids from an untrusted source: valid ones, newest 50. */
export function parseAlertIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((id): id is string => typeof id === 'string' && ID_RE.test(id))
    .slice(-KEEP);
}

export function applyAlertOp(
  marks: IAlertMarks,
  op: AlertOp,
  ids: string[]
): IAlertMarks {
  const add = (list: string[]) =>
    [...list, ...ids.filter((id) => !list.includes(id))].slice(-KEEP);
  if (op === 'seen') return { ...marks, seen: add(marks.seen) };
  if (op === 'read') return { ...marks, read: add(marks.read) };
  return {
    ...marks,
    dismissed:
      op === 'dismiss'
        ? add(marks.dismissed)
        : marks.dismissed.filter((id) => !ids.includes(id)),
  };
}

/** The answer of `GET …/alerts`, keeping only what the bell understands. */
export function cleanAlerts(data: unknown): IBellAlert[] {
  const raw = (data as { alerts?: unknown } | null)?.alerts;
  if (!Array.isArray(raw)) return [];
  const out: IBellAlert[] = [];
  for (const item of raw) {
    if (out.length >= MAX_ALERTS) break;
    const a = item as Record<string, unknown> | null;
    if (!a || typeof a.id !== 'string' || !ID_RE.test(a.id)) continue;
    if (typeof a.kind !== 'string' || !Object.hasOwn(TEXT, a.kind)) continue;
    if (typeof a.topicTitle !== 'string') continue;
    out.push({
      id: a.id,
      kind: a.kind as PostAlertKind,
      title: a.topicTitle.slice(0, 200),
      actor: typeof a.actorName === 'string' ? a.actorName.slice(0, 60) : '',
      path: typeof a.path === 'string' && PATH_RE.test(a.path) ? a.path : '',
    });
  }
  return out;
}
