export type TPlayerId = 'p1' | 'p2';
/** v1 is colourless; colours become new members of this union. */
export type TResource = 'generic';
export type TCardType = 'resource' | 'creature' | 'spell';
/** Ímpeto, Voo, Vigília, Atropelar (labels live in logText.ts). */
export type TKeyword = 'haste' | 'flying' | 'vigilance' | 'trample';

export type TTarget =
  | 'chosenCreature'
  | 'chosenEnemyCreature'
  | 'chosenAny'
  | 'self'
  | 'you'
  | 'opponent';

export type TBuffUntil = 'endOfTurn' | 'permanent';

export type IEffect =
  | { kind: 'damage' | 'heal'; amount: number; target: TTarget }
  | { kind: 'draw'; amount: number; target: TTarget }
  | { kind: 'destroy'; target: TTarget }
  | {
      kind: 'buff';
      attack: number;
      health: number;
      keywords?: TKeyword[];
      until: TBuffUntil;
      target: TTarget;
    }
  | { kind: 'summon'; cardId: string; amount: number };

export type TTriggerOn = 'enter' | 'death' | 'attack';

export interface ITrigger {
  on: TTriggerOn;
  effects: IEffect[];
}

export type TCardArt =
  | { monsterSlug: string; variant: 'image' | 'icon' }
  | { glyph: string };

export interface ICardDef {
  id: string;
  name: string;
  type: TCardType;
  cost: Partial<Record<TResource, number>>;
  attack?: number;
  health?: number;
  keywords?: TKeyword[];
  onCast?: IEffect[];
  triggers?: ITrigger[];
  flavor?: string;
  art?: TCardArt;
  /** Only created by `summon`: never in a deck, vanishes when it dies. */
  token?: boolean;
}

export type TCardPool = Record<string, ICardDef>;

export interface IDeckEntry {
  cardId: string;
  count: number;
}

export interface IRules {
  startingLife: number;
  deckSize: number;
  openingHand: number;
  maxHand: number;
  freeMulligans: number;
  resourcesPerTurn: number;
  maxCreatures: number;
  maxBlockersPerAttacker: number;
  starterDrawsFirstTurn: boolean;
  effectQueueLimit: number;
}

export interface ICtx {
  cards: TCardPool;
  rules: IRules;
  /** `false` skips events and snapshots (`frames` comes back empty). */
  recordFrames?: boolean;
}

export interface ICardInstance {
  iid: string;
  defId: string;
}

export interface IBuff {
  attack: number;
  health: number;
  keywords: TKeyword[];
  until: TBuffUntil;
}

export interface ICreature extends ICardInstance {
  tapped: boolean;
  /** Summoning sickness; ignored by creatures with haste. */
  sick: boolean;
  damage: number;
  buffs: IBuff[];
  token: boolean;
  /** Marked by `destroy`, removed by the next state check. */
  doomed: boolean;
}

export interface IResource extends ICardInstance {
  tapped: boolean;
}

/** The part of a player that both the full state and a view expose. */
export interface IPlayerBoard {
  life: number;
  /** Total damage dealt to this player; healing does not lower it. */
  damageTaken: number;
  hand: ICardInstance[];
  battlefield: ICreature[];
  resources: IResource[];
  /** Index 0 is the oldest card. */
  graveyard: ICardInstance[];
  mulligansUsed: number;
  keptHand: boolean;
  resourcesPlayed: number;
}

export interface IPlayerState extends IPlayerBoard {
  /** Index 0 is the top of the deck. */
  deck: ICardInstance[];
  deckedOut: boolean;
}

export type TAwaitingKind =
  | 'mulligan'
  | 'main'
  | 'blockers'
  | 'discard'
  | 'over';

export interface IAwaiting {
  player: TPlayerId;
  kind: TAwaitingKind;
}

export type TWinner = TPlayerId | 'draw';
export type TEndReason = 'life' | 'deckOut' | 'concede';

export type TTargetRef =
  | { type: 'creature'; iid: string }
  | { type: 'player'; player: TPlayerId };

export interface ICardRef {
  iid: string;
  defId: string;
  controller: TPlayerId;
}

export type TTargetInfo =
  | ({ type: 'creature' } & ICardRef)
  | { type: 'player'; player: TPlayerId };

export interface IQueueItem {
  source: ICardRef;
  effects: IEffect[];
  target?: TTargetRef;
}

export interface IBoard {
  players: Record<TPlayerId, IPlayerBoard>;
  /** Counts every turn of both players, starting at 1 (0 during mulligans). */
  turn: number;
  active: TPlayerId;
  starter: TPlayerId;
  /** 'main2' once the turn's only combat has happened. */
  step: 'main1' | 'main2';
  attackers: string[];
  /** Attacker iid -> blocker iids. */
  blocks: Record<string, string[]>;
  awaiting: IAwaiting;
  winner: TWinner | null;
  endReason: TEndReason | null;
}

export interface IMatchState extends IBoard {
  players: Record<TPlayerId, IPlayerState>;
  queue: IQueueItem[];
  rng: number;
  nextId: number;
}

export interface IPlayerView extends IPlayerBoard {
  /** Empty for the opponent; see `handCount`. */
  hand: ICardInstance[];
  handCount: number;
  deckCount: number;
}

export interface IMatchView extends IBoard {
  you: TPlayerId;
  players: Record<TPlayerId, IPlayerView>;
}

export type TAction = { player: TPlayerId } & (
  | { type: 'mulligan' }
  | { type: 'keepHand' }
  | { type: 'playResource'; iid: string }
  | { type: 'castCard'; iid: string; target?: TTargetRef }
  | { type: 'declareAttackers'; iids: string[] }
  | { type: 'declareBlockers'; blocks: Record<string, string[]> }
  | { type: 'endTurn' }
  | { type: 'discard'; iids: string[] }
  | { type: 'concede' }
);

export type TReason =
  | 'matchOver'
  | 'notYourTurn'
  | 'wrongPhase'
  | 'noMulligan'
  | 'notInHand'
  | 'notAResource'
  | 'isResource'
  | 'resourceAlreadyPlayed'
  | 'notEnoughMana'
  | 'boardFull'
  | 'targetRequired'
  | 'invalidTarget'
  | 'noValidTarget'
  | 'unexpectedTarget'
  | 'alreadyAttacked'
  | 'noAttackers'
  | 'notYourCreature'
  | 'tapped'
  | 'summoningSick'
  | 'duplicate'
  | 'notAttacking'
  | 'cannotBlockFlying'
  | 'tooManyBlockers'
  | 'wrongDiscardCount';

export type TEvent =
  | { type: 'matchStarted'; starter: TPlayerId }
  | { type: 'mulliganTaken'; player: TPlayerId }
  | { type: 'handKept'; player: TPlayerId }
  | { type: 'turnStarted'; player: TPlayerId; turn: number }
  | { type: 'cardDrawn'; player: TPlayerId; iid: string; defId: string }
  | { type: 'resourcePlayed'; player: TPlayerId; iid: string; defId: string }
  | {
      type: 'cardCast';
      player: TPlayerId;
      iid: string;
      defId: string;
      target?: TTargetInfo;
    }
  | {
      type: 'creatureEntered';
      player: TPlayerId;
      iid: string;
      defId: string;
      token: boolean;
    }
  | { type: 'attackersDeclared'; player: TPlayerId; attackers: ICardRef[] }
  | {
      /** `player` is the defender. */
      type: 'blockersDeclared';
      player: TPlayerId;
      blocks: { attacker: ICardRef; blockers: ICardRef[] }[];
    }
  | {
      /** `before`/`after`: life for players, remaining health for creatures. */
      type: 'damageDealt' | 'healed';
      source: ICardRef;
      target: TTargetInfo;
      amount: number;
      before: number;
      after: number;
    }
  | {
      type: 'buffed';
      source: ICardRef;
      target: ICardRef;
      attack: number;
      health: number;
      keywords: TKeyword[];
      until: TBuffUntil;
    }
  | {
      type: 'creatureDied';
      player: TPlayerId;
      iid: string;
      defId: string;
      token: boolean;
    }
  | { type: 'cardDiscarded'; player: TPlayerId; iid: string; defId: string }
  | { type: 'turnEnded'; player: TPlayerId; turn: number }
  | { type: 'matchEnded'; winner: TWinner; reason: TEndReason };

export interface IFrame {
  event: TEvent;
  /** Full state right after the event. Pass through viewFor before showing. */
  state: IMatchState;
}

export type TResult =
  | { ok: true; state: IMatchState; frames: IFrame[] }
  | { ok: false; reason: TReason };

/** Internal: one action being applied to a private copy of the state. */
export interface IRun {
  ctx: ICtx;
  state: IMatchState;
  frames: IFrame[];
  emit: (event: TEvent) => void;
}
