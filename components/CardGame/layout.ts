// Where every card sits on the 1600x900 table. Pure: view in, positions out.
import type {
  ICardInstance,
  IMatchView,
  TPlayerId,
} from '@/lib/cardGame/types';

export const STAGE = { width: 1600, height: 900 } as const;
export const HUMAN: TPlayerId = 'p1';
export const RIVAL: TPlayerId = 'p2';

export type TPoint = [number, number];

export const CANDLE_POINT: Record<TPlayerId, TPoint> = {
  p1: [111, 770],
  p2: [1485, 120],
};

export const DECK_POINT: Record<TPlayerId, TPoint> = {
  p1: [1467, 783],
  p2: [141, 106],
};

const GRAVE_POINT: Record<TPlayerId, TPoint> = {
  p1: [1257, 783],
  p2: [287, 106],
};

const RIVAL_HAND_POINT: TPoint = [800, 92];

export type TZone =
  | 'hand'
  | 'rivalHand'
  | 'board'
  | 'resource'
  | 'grave'
  | 'cast';

export interface IPlace {
  key: string;
  /** null for the rival's hidden hand. */
  card: ICardInstance | null;
  owner: TPlayerId;
  zone: TZone;
  x: number;
  y: number;
  r: number;
  s: number;
  z: number;
  /** Where the sprite starts when it first shows up. */
  from: { x: number; y: number; s: number };
}

export interface ILayoutOptions {
  /** Hand cards raised because they can be played. */
  raised?: ReadonlySet<string>;
  /** Hand card waiting for its target. */
  pickedIid?: string | null;
  attackers?: readonly string[];
  blockers?: readonly string[];
  spread?: TPlayerId | null;
  /** Card shown in the middle of the table while it is cast. */
  cast?: { iid: string; defId: string; player: TPlayerId } | null;
}

const jitter = (iid: string) =>
  ((([...iid].reduce((sum, c) => sum + c.charCodeAt(0), 0) * 37) % 5) - 2) *
  0.5;

const deckStart = (owner: TPlayerId) => {
  const [x, y] = DECK_POINT[owner];
  return { x, y, s: owner === HUMAN ? 0.86 : 0.72 };
};

/** Cards of the rival come from the hand, not from the deck. */
const rivalStart = { x: RIVAL_HAND_POINT[0], y: RIVAL_HAND_POINT[1], s: 0.5 };

const startFor = (owner: TPlayerId) =>
  owner === HUMAN ? deckStart(HUMAN) : rivalStart;

export const tablePlaces = (
  view: IMatchView,
  options: ILayoutOptions = {}
): IPlace[] => {
  const {
    raised,
    pickedIid,
    attackers = view.attackers,
    blockers = Object.values(view.blocks).flat(),
    spread,
    cast,
  } = options;
  const places: IPlace[] = [];
  const dealing = view.turn === 0;
  const me = view.players[HUMAN];
  const rival = view.players[RIVAL];

  me.hand.forEach((card, i) => {
    const count = me.hand.length;
    const m = i - (count - 1) / 2;
    const base = {
      key: card.iid,
      card,
      owner: HUMAN,
      zone: 'hand' as const,
      z: 100 + i,
      from: deckStart(HUMAN),
    };
    if (dealing) {
      places.push({ ...base, x: 800 + m * 150, y: 420, r: m * 1.2, s: 1 });
      return;
    }
    const gap = Math.min(106, 600 / Math.max(1, count - 1));
    const picked = pickedIid === card.iid;
    places.push({
      ...base,
      x: 810 + m * gap,
      y: picked ? 752 : 786 + m * m * 1.6 - (raised?.has(card.iid) ? 8 : 0),
      r: picked ? 0 : m * 2.4,
      s: 1,
    });
  });

  for (let i = 0; i < rival.handCount; i++) {
    const m = i - (rival.handCount - 1) / 2;
    const gap = Math.min(44, 230 / Math.max(1, rival.handCount));
    places.push({
      key: `rival-hand-${i}`,
      card: null,
      owner: RIVAL,
      zone: 'rivalHand',
      x: 800 + m * gap,
      y: 92 - m * m * 1.2,
      r: -m * 5,
      s: 0.5,
      z: 20 + i,
      from: deckStart(RIVAL),
    });
  }

  ([HUMAN, RIVAL] as const).forEach((owner) => {
    const mine = owner === HUMAN;
    const { battlefield, resources, graveyard } = view.players[owner];
    const gap = Math.min(136, 800 / Math.max(1, battlefield.length));

    battlefield.forEach((creature, i) => {
      const attacking = attackers.includes(creature.iid);
      let y = mine ? 545 : 243;
      if (attacking) y += mine ? -30 : 30;
      if (blockers.includes(creature.iid)) y += mine ? -18 : 18;
      places.push({
        key: creature.iid,
        card: creature,
        owner,
        zone: 'board',
        x: 800 + (i - (battlefield.length - 1) / 2) * gap,
        y,
        r:
          creature.tapped && !attacking
            ? mine
              ? 9
              : -9
            : jitter(creature.iid),
        s: 0.74,
        z: 50 + i,
        from: startFor(owner),
      });
    });

    resources.forEach((card, i) => {
      const step = Math.min(i, 5);
      places.push({
        key: card.iid,
        card,
        owner,
        zone: 'resource',
        x: mine ? 246 + step * 1.5 : 1152 + step * 1.2,
        y: mine ? 722 - step * 1.5 : 74,
        r: 0,
        s: mine ? 0.5 : 0,
        z: 10 + i,
        from: startFor(owner),
      });
    });

    const [gx, gy] = GRAVE_POINT[owner];
    graveyard.forEach((card, i) => {
      const base = { key: card.iid, card, owner, from: startFor(owner) };
      if (card.iid === cast?.iid) return;
      if (spread === owner) {
        const width = Math.min(150, 760 / Math.max(1, graveyard.length - 1));
        places.push({
          ...base,
          zone: 'grave',
          x: 800 + (i - (graveyard.length - 1) / 2) * width,
          y: 395,
          r: ((i % 3) - 1) * 1.5,
          s: 1.05,
          z: 330 + i,
        });
      } else {
        places.push({
          ...base,
          zone: 'grave',
          x: gx + ((i % 3) - 1) * 3,
          y: gy + (i % 2) * 3,
          r: ((i * 47) % 17) - 8,
          s: mine ? 0.82 : 0.7,
          z: 10 + i,
        });
      }
    });
  });

  // Added apart from the zones: a creature being cast has already left the
  // hand but is not on the battlefield yet, and its element must survive.
  if (cast && !places.some((place) => place.key === cast.iid)) {
    places.push({
      key: cast.iid,
      card: { iid: cast.iid, defId: cast.defId },
      owner: cast.player,
      zone: 'cast',
      x: 800,
      y: 395,
      r: 0,
      s: 1.15,
      z: 315,
      from: startFor(cast.player),
    });
  }

  return places;
};

/**
 * Keys in the order each one first showed up. Rendering in this order keeps
 * React from moving a card's element, which would drop its CSS transition and
 * its keyboard focus; stacking is z-index's job.
 */
export const stableOrder = (
  previous: readonly string[],
  keys: readonly string[]
): string[] => {
  const present = new Set(keys);
  const known = new Set(previous);
  return [
    ...previous.filter((key) => present.has(key)),
    ...keys.filter((key) => !known.has(key)),
  ];
};

/** Center of a card on the table, or null when it is not on it. */
export const pointOf = (places: IPlace[], iid: string): TPoint | null => {
  const place = places.find((item) => item.key === iid);
  return place ? [place.x, place.y] : null;
};
