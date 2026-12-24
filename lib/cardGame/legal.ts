import { isChosenTarget } from './cards/validate';
import { opponentOf, PLAYERS } from './rules';
import { findCreature, hasKeyword } from './stats';
import type {
  IBoard,
  ICardDef,
  ICtx,
  TAction,
  TAwaitingKind,
  TPlayerId,
  TReason,
  TTarget,
  TTargetRef,
} from './types';

/*
 * The only place that decides what is allowed. Every function takes an IBoard,
 * so it works on the full state (engine) and on a player's view (bot, UI).
 */

export const costOf = (def: ICardDef): number => def.cost.generic ?? 0;

export const availableMana = (board: IBoard, player: TPlayerId): number =>
  board.players[player].resources.filter((resource) => !resource.tapped).length;

/** The chosen-target kind a card asks for when cast, if any. */
export const chosenTargetOf = (def: ICardDef): TTarget | null => {
  for (const effect of def.onCast ?? []) {
    if (effect.kind !== 'summon' && isChosenTarget(effect.target))
      return effect.target;
  }
  return null;
};

export const targetsFor = (
  board: IBoard,
  player: TPlayerId,
  kind: TTarget
): TTargetRef[] => {
  const creatures = (owner: TPlayerId): TTargetRef[] =>
    board.players[owner].battlefield.map((creature) => ({
      type: 'creature',
      iid: creature.iid,
    }));
  if (kind === 'chosenEnemyCreature') return creatures(opponentOf(player));
  if (kind === 'chosenCreature') return PLAYERS.flatMap(creatures);
  if (kind === 'chosenAny') {
    return [
      ...PLAYERS.flatMap(creatures),
      ...PLAYERS.map(
        (owner): TTargetRef => ({
          type: 'player',
          player: owner,
        })
      ),
    ];
  }
  return [];
};

const sameTarget = (a: TTargetRef, b: TTargetRef): boolean =>
  a.type === 'creature'
    ? b.type === 'creature' && a.iid === b.iid
    : b.type === 'player' && a.player === b.player;

/** Why `player` cannot make a decision of this kind right now. */
const decisionReason = (
  board: IBoard,
  player: TPlayerId,
  kind: TAwaitingKind
): TReason | null => {
  if (board.awaiting.kind === 'over') return 'matchOver';
  if (board.awaiting.player !== player) return 'notYourTurn';
  if (board.awaiting.kind !== kind) return 'wrongPhase';
  return null;
};

/** Everything about a hand card except the target picked for it. */
export const cardReason = (
  ctx: ICtx,
  board: IBoard,
  player: TPlayerId,
  iid: string
): TReason | null => {
  const decision = decisionReason(board, player, 'main');
  if (decision) return decision;
  const me = board.players[player];
  const card = me.hand.find((item) => item.iid === iid);
  if (!card) return 'notInHand';
  const def = ctx.cards[card.defId];
  if (def.type === 'resource') {
    return me.resourcesPlayed >= ctx.rules.resourcesPerTurn
      ? 'resourceAlreadyPlayed'
      : null;
  }
  if (costOf(def) > availableMana(board, player)) return 'notEnoughMana';
  if (
    def.type === 'creature' &&
    me.battlefield.length >= ctx.rules.maxCreatures
  )
    return 'boardFull';
  const chosen = chosenTargetOf(def);
  // A creature can be cast without a target available; a spell cannot.
  if (
    chosen &&
    def.type === 'spell' &&
    !targetsFor(board, player, chosen).length
  )
    return 'noValidTarget';
  return null;
};

export const attackerReason = (
  ctx: ICtx,
  board: IBoard,
  player: TPlayerId,
  iid: string
): TReason | null => {
  const creature = board.players[player].battlefield.find(
    (item) => item.iid === iid
  );
  if (!creature) return 'notYourCreature';
  if (creature.tapped) return 'tapped';
  if (creature.sick && !hasKeyword(ctx.cards, creature, 'haste'))
    return 'summoningSick';
  return null;
};

/** Whether `blockerIid` (of the defender) may block `attackerIid`. */
export const blockReason = (
  ctx: ICtx,
  board: IBoard,
  attackerIid: string,
  blockerIid: string
): TReason | null => {
  if (!board.attackers.includes(attackerIid)) return 'notAttacking';
  const attacker = findCreature(board, attackerIid);
  if (!attacker) return 'notAttacking';
  const blocker = board.players[
    opponentOf(attacker.controller)
  ].battlefield.find((item) => item.iid === blockerIid);
  if (!blocker) return 'notYourCreature';
  if (blocker.tapped) return 'tapped';
  if (
    hasKeyword(ctx.cards, attacker.creature, 'flying') &&
    !hasKeyword(ctx.cards, blocker, 'flying')
  )
    return 'cannotBlockFlying';
  return null;
};

/** Attacker iid -> blockers that could be assigned to it. */
export const possibleBlocks = (
  ctx: ICtx,
  board: IBoard
): Record<string, string[]> => {
  const defender = board.players[opponentOf(board.active)];
  return Object.fromEntries(
    board.attackers.map((attacker) => [
      attacker,
      defender.battlefield
        .filter((item) => !blockReason(ctx, board, attacker, item.iid))
        .map((item) => item.iid),
    ])
  );
};

const attackReason = (board: IBoard, player: TPlayerId): TReason | null =>
  decisionReason(board, player, 'main') ??
  (board.step === 'main2' ? 'alreadyAttacked' : null);

export const checkAction = (
  ctx: ICtx,
  board: IBoard,
  action: TAction
): TReason | null => {
  const { player } = action;
  const me = board.players[player];

  switch (action.type) {
    case 'concede':
      return board.awaiting.kind === 'over' ? 'matchOver' : null;
    case 'keepHand':
      return decisionReason(board, player, 'mulligan');
    case 'mulligan':
      return (
        decisionReason(board, player, 'mulligan') ??
        (me.mulligansUsed >= ctx.rules.freeMulligans ? 'noMulligan' : null)
      );
    case 'playResource': {
      const card = me.hand.find((item) => item.iid === action.iid);
      const decision = decisionReason(board, player, 'main');
      if (decision) return decision;
      if (card && ctx.cards[card.defId].type !== 'resource')
        return 'notAResource';
      return cardReason(ctx, board, player, action.iid);
    }
    case 'castCard': {
      const card = me.hand.find((item) => item.iid === action.iid);
      const decision = decisionReason(board, player, 'main');
      if (decision) return decision;
      if (card && ctx.cards[card.defId].type === 'resource')
        return 'isResource';
      const reason = cardReason(ctx, board, player, action.iid);
      if (reason || !card) return reason;
      const chosen = chosenTargetOf(ctx.cards[card.defId]);
      const { target } = action;
      if (!chosen) return target ? 'unexpectedTarget' : null;
      const targets = targetsFor(board, player, chosen);
      if (!target) return targets.length ? 'targetRequired' : null;
      return targets.some((item) => sameTarget(item, target))
        ? null
        : 'invalidTarget';
    }
    case 'declareAttackers': {
      const reason = attackReason(board, player);
      if (reason) return reason;
      if (!action.iids.length) return 'noAttackers';
      if (new Set(action.iids).size !== action.iids.length) return 'duplicate';
      for (const iid of action.iids) {
        const problem = attackerReason(ctx, board, player, iid);
        if (problem) return problem;
      }
      return null;
    }
    case 'declareBlockers': {
      const reason = decisionReason(board, player, 'blockers');
      if (reason) return reason;
      const used = new Set<string>();
      for (const [attacker, blockers] of Object.entries(action.blocks)) {
        if (!board.attackers.includes(attacker)) return 'notAttacking';
        if (blockers.length > ctx.rules.maxBlockersPerAttacker)
          return 'tooManyBlockers';
        for (const blocker of blockers) {
          if (used.has(blocker)) return 'duplicate';
          used.add(blocker);
          const problem = blockReason(ctx, board, attacker, blocker);
          if (problem) return problem;
        }
      }
      return null;
    }
    case 'endTurn':
      return decisionReason(board, player, 'main');
    case 'discard': {
      const reason = decisionReason(board, player, 'discard');
      if (reason) return reason;
      if (new Set(action.iids).size !== action.iids.length) return 'duplicate';
      if (action.iids.length !== me.hand.length - ctx.rules.maxHand)
        return 'wrongDiscardCount';
      return action.iids.every((iid) =>
        me.hand.some((card) => card.iid === iid)
      )
        ? null
        : 'notInHand';
    }
  }
};

export interface IHandOption {
  /** null when the card can be played now. */
  reason: TReason | null;
  as: 'resource' | 'cast';
  needsTarget: boolean;
  targets: TTargetRef[];
}

export interface ILegal {
  /** The decision this player owes, or null if it is not theirs. */
  decision: Exclude<TAwaitingKind, 'over'> | null;
  canConcede: boolean;
  canMulligan: boolean;
  canEndTurn: boolean;
  hand: Record<string, IHandOption>;
  /** Creatures that can be declared together as attackers, in any subset. */
  attackers: string[];
  /** Attacker iid -> possible blockers (only while this player must block). */
  blocks: Record<string, string[]>;
  discardCount: number;
}

export const getLegal = (
  ctx: ICtx,
  board: IBoard,
  player: TPlayerId
): ILegal => {
  const me = board.players[player];
  const { kind } = board.awaiting;
  const decision =
    board.awaiting.player === player && kind !== 'over' ? kind : null;

  const hand = Object.fromEntries(
    me.hand.map((card) => {
      const def = ctx.cards[card.defId];
      const chosen = chosenTargetOf(def);
      const targets = chosen ? targetsFor(board, player, chosen) : [];
      const option: IHandOption = {
        reason: cardReason(ctx, board, player, card.iid),
        as: def.type === 'resource' ? 'resource' : 'cast',
        needsTarget: targets.length > 0,
        targets,
      };
      return [card.iid, option];
    })
  );

  return {
    decision,
    canConcede: kind !== 'over',
    canMulligan: !checkAction(ctx, board, { type: 'mulligan', player }),
    canEndTurn: decision === 'main',
    hand,
    attackers: attackReason(board, player)
      ? []
      : me.battlefield
          .filter((item) => !attackerReason(ctx, board, player, item.iid))
          .map((item) => item.iid),
    blocks: decision === 'blockers' ? possibleBlocks(ctx, board) : {},
    discardCount:
      decision === 'discard' ? me.hand.length - ctx.rules.maxHand : 0,
  };
};
