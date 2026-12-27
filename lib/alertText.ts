/**
 * pt-BR texts of the adventure alerts sent to external channels. Same wording
 * as the forum bell (.forum-frontend/aventura-avisos.js).
 */
import { cleanActorName, type PostAlertKind } from './adventurePostRound';

/** `adventureStarted` only goes to the shared channel. */
export type AlertEventKind = PostAlertKind | 'adventureStarted';

/** Snapshot of one alert, as stored in its delivery. */
export interface IAlertPayload {
  kind: AlertEventKind;
  topicId: number;
  topicTitle: string;
  /** Forum-relative link, see `buildAlertPath`. */
  path: string;
  actorName?: string;
  postId: number;
  roundPostId: number;
  /** `lastPlayer`/`allPosted`: who posted in the round, oldest first. */
  playerNames?: string[];
  narratorName?: string;
}

export const ADVENTURE_STARTED_TEXT = 'A aventura começou!';

export const ALERT_TEXT: Record<PostAlertKind, string> = {
  lastPlayer: 'Só falta você!',
  allPosted: 'Todos os jogadores já postaram',
  playerPosted: 'Um jogador postou',
  narratorPosted: 'O narrador postou',
};

/** One alert alone, exactly as the bell writes it. */
export function alertLabel(kind: AlertEventKind, actor?: string): string {
  if (kind === 'adventureStarted') return ADVENTURE_STARTED_TEXT;
  if (!actor) return ALERT_TEXT[kind];
  if (kind === 'playerPosted') return `${actor} postou`;
  return kind === 'narratorPosted'
    ? `O narrador ${actor} postou`
    : ALERT_TEXT[kind];
}

const ANONYMOUS = 'um jogador';

const joinNames = (names: string[]): string =>
  names.length < 2
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;

/**
 * Who posted, in one sentence, for all the alerts of a topic going out
 * together, plus the state alert among them. Only the newest round counts:
 * older pending ones are superseded by it. Our own words stay lower case.
 */
export function alertSummary(items: IAlertPayload[]): {
  sentence: string;
  state?: 'lastPlayer' | 'allPosted';
  kind?: PostAlertKind;
} {
  if (!items.length) return { sentence: '' };
  const round = Math.max(...items.map((i) => i.roundPostId));
  const current = items
    .filter((i) => i.roundPostId === round)
    .sort((a, b) => a.postId - b.postId);
  const last = current.find((i) => i.kind === 'lastPlayer');
  const all = current.find((i) => i.kind === 'allPosted');
  const stateItem = last ?? all;
  const state = last ? 'lastPlayer' : all ? 'allPosted' : undefined;
  const fromNarrator = current.find((i) => i.kind === 'narratorPosted');

  const players: string[] = [];
  const addPlayer = (name: string | undefined) => {
    const clean = cleanActorName(name) || ANONYMOUS;
    if (!players.includes(clean)) players.push(clean);
  };
  for (const name of stateItem?.playerNames ?? []) addPlayer(name);
  for (const i of current) {
    if (i.kind === 'playerPosted') addPlayer(i.actorName);
  }

  const names = [...players];
  // allPosted goes to the narrator, so only lastPlayer names them.
  if (fromNarrator || last) {
    const narrator = cleanActorName(
      fromNarrator?.actorName || stateItem?.narratorName
    );
    names.push(narrator ? `o narrador ${narrator}` : 'o narrador');
  }
  const sentence = names.length
    ? `${joinNames(names)} ${names.length > 1 ? 'postaram' : 'postou'}`
    : '';
  return { sentence, state, kind: current[0].kind as PostAlertKind };
}

/** The text of a message to one person. */
export function alertText(items: IAlertPayload[]): string {
  const { sentence, state, kind } = alertSummary(items);
  if (!sentence) return kind ? alertLabel(state ?? kind) : '';
  // Capitalise our own words only, never a player's name.
  const text =
    sentence.startsWith('o narrador') || sentence.startsWith(ANONYMOUS)
      ? sentence[0].toUpperCase() + sentence.slice(1)
      : sentence;
  return state ? `${text}. ${ALERT_TEXT[state]}` : text;
}
