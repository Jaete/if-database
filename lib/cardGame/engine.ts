import { resolveCombatDamage } from './combat';
import { applyEffect, describeTarget, drawCard } from './effects';
import { checkAction, chosenTargetOf, costOf, possibleBlocks } from './legal';
import { nextRandom, shuffle } from './rng';
import { opponentOf, PLAYERS } from './rules';
import { findCreature, getStats, hasKeyword } from './stats';
import { enqueueTriggers, enterBattlefield } from './triggers';
import type {
  ICardRef,
  ICtx,
  IDeckEntry,
  IFrame,
  IMatchState,
  IPlayerState,
  IRun,
  TAction,
  TEndReason,
  TPlayerId,
  TResult,
  TWinner,
} from './types';

const createRun = (ctx: ICtx, state: IMatchState): IRun => {
  const frames: IFrame[] = [];
  return {
    ctx,
    state,
    frames,
    emit: (event) => {
      if (ctx.recordFrames === false) return;
      frames.push({ event, state: structuredClone(state) });
    },
  };
};

const isOver = (state: IMatchState): boolean => state.awaiting.kind === 'over';

const endMatch = (run: IRun, winner: TWinner, reason: TEndReason): void => {
  const { state } = run;
  state.winner = winner;
  state.endReason = reason;
  state.queue = [];
  state.awaiting = { player: state.active, kind: 'over' };
  run.emit({ type: 'matchEnded', winner, reason });
};

const removeDead = (run: IRun): void => {
  const { state, ctx } = run;
  const dead = [state.active, opponentOf(state.active)].flatMap((controller) =>
    state.players[controller].battlefield
      .filter((c) => c.doomed || getStats(ctx.cards, c).remaining <= 0)
      .map((creature) => ({ creature, controller }))
  );
  // All leave at once, then announce and trigger.
  dead.forEach(({ creature, controller }) => {
    const player = state.players[controller];
    player.battlefield = player.battlefield.filter((c) => c !== creature);
    if (!creature.token) {
      player.graveyard.push({ iid: creature.iid, defId: creature.defId });
    }
    state.attackers = state.attackers.filter((iid) => iid !== creature.iid);
  });
  dead.forEach(({ creature, controller }) => {
    run.emit({
      type: 'creatureDied',
      player: controller,
      iid: creature.iid,
      defId: creature.defId,
      token: creature.token,
    });
    enqueueTriggers(run, 'death', creature, controller);
  });
};

/** State-based checks: deaths first, then the end of the match. */
const checkState = (run: IRun): void => {
  removeDead(run);
  const lost = PLAYERS.filter((player) => {
    const { life, deckedOut } = run.state.players[player];
    return life <= 0 || deckedOut;
  });
  if (!lost.length) return;
  const reason = lost.some((p) => run.state.players[p].life <= 0)
    ? 'life'
    : 'deckOut';
  endMatch(run, lost.length > 1 ? 'draw' : opponentOf(lost[0]), reason);
};

/** Checks the state and resolves the effect queue until nothing is pending. */
const settle = (run: IRun): void => {
  const limit = run.ctx.rules.effectQueueLimit;
  let resolved = 0;
  checkState(run);
  while (!isOver(run.state) && run.state.queue.length) {
    if (++resolved > limit || run.state.queue.length > limit) {
      throw new Error(
        `Effect queue limit (${limit}) exceeded: the cards form an endless chain`
      );
    }
    const item = run.state.queue.shift()!;
    item.effects.forEach((effect) => applyEffect(run, effect, item));
    checkState(run);
  }
};

const startTurn = (run: IRun, player: TPlayerId): void => {
  const { state, ctx } = run;
  state.turn++;
  state.active = player;
  state.step = 'main1';
  state.awaiting = { player, kind: 'main' };
  const me = state.players[player];
  me.resourcesPlayed = 0;
  me.resources.forEach((resource) => (resource.tapped = false));
  me.battlefield.forEach((creature) => {
    creature.tapped = false;
    creature.sick = false;
  });
  run.emit({ type: 'turnStarted', player, turn: state.turn });
  if (state.turn > 1 || ctx.rules.starterDrawsFirstTurn) drawCard(run, player);
  settle(run);
};

const finishTurn = (run: IRun): void => {
  const { state } = run;
  PLAYERS.forEach((player) => {
    state.players[player].battlefield.forEach((creature) => {
      creature.damage = 0;
      creature.buffs = creature.buffs.filter((b) => b.until !== 'endOfTurn');
    });
  });
  run.emit({ type: 'turnEnded', player: state.active, turn: state.turn });
  startTurn(run, opponentOf(state.active));
};

const creatureRef = (run: IRun, iid: string): ICardRef => {
  const { creature, controller } = findCreature(run.state, iid)!;
  return { iid, defId: creature.defId, controller };
};

const finishCombat = (run: IRun): void => {
  const { state } = run;
  state.attackers = [];
  state.blocks = {};
  state.step = 'main2';
  state.awaiting = { player: state.active, kind: 'main' };
};

const resolveBlocks = (run: IRun, blocks: Record<string, string[]>): void => {
  const { state } = run;
  state.blocks = Object.fromEntries(
    Object.entries(blocks)
      .filter(([, list]) => list.length)
      .map(([attacker, list]) => [attacker, [...list]])
  );
  run.emit({
    type: 'blockersDeclared',
    player: opponentOf(state.active),
    blocks: Object.entries(state.blocks).map(([attacker, list]) => ({
      attacker: creatureRef(run, attacker),
      blockers: list.map((iid) => creatureRef(run, iid)),
    })),
  });
  resolveCombatDamage(run);
  settle(run);
  if (!isOver(state)) finishCombat(run);
};

const declareAttackers = (run: IRun, iids: string[]): void => {
  const { state, ctx } = run;
  state.attackers = [...iids];
  const attackers = iids.map((iid) => creatureRef(run, iid));
  iids.forEach((iid) => {
    const { creature } = findCreature(state, iid)!;
    if (!hasKeyword(ctx.cards, creature, 'vigilance')) creature.tapped = true;
  });
  run.emit({ type: 'attackersDeclared', player: state.active, attackers });
  iids.forEach((iid) => {
    const { creature, controller } = findCreature(state, iid)!;
    enqueueTriggers(run, 'attack', creature, controller);
  });
  settle(run);
  if (isOver(state)) return;
  if (!state.attackers.length) {
    finishCombat(run);
    return;
  }
  // With no legal block there is nothing to ask the defender.
  if (Object.values(possibleBlocks(ctx, state)).some((list) => list.length)) {
    state.awaiting = { player: opponentOf(state.active), kind: 'blockers' };
  } else {
    resolveBlocks(run, {});
  }
};

const takeFromHand = (player: IPlayerState, iid: string) => {
  const index = player.hand.findIndex((card) => card.iid === iid);
  return player.hand.splice(index, 1)[0];
};

const castCard = (
  run: IRun,
  action: Extract<TAction, { type: 'castCard' }>
): void => {
  const { state, ctx } = run;
  const { player, target } = action;
  const me = state.players[player];
  const card = takeFromHand(me, action.iid);
  const def = ctx.cards[card.defId];
  me.resources
    .filter((resource) => !resource.tapped)
    .slice(0, costOf(def))
    .forEach((resource) => (resource.tapped = true));
  if (def.type === 'spell') me.graveyard.push(card);

  const info = target ? describeTarget(run, target) : null;
  run.emit({
    type: 'cardCast',
    player,
    iid: card.iid,
    defId: card.defId,
    ...(info ? { target: info } : {}),
  });

  if (def.type === 'creature') enterBattlefield(run, player, card, false);
  if (def.onCast && (target || !chosenTargetOf(def))) {
    state.queue.push({
      source: { iid: card.iid, defId: card.defId, controller: player },
      effects: def.onCast,
      ...(target ? { target } : {}),
    });
  }
  if (def.type === 'creature') {
    const found = findCreature(state, card.iid);
    if (found) enqueueTriggers(run, 'enter', found.creature, player);
  }
  settle(run);
};

const perform = (run: IRun, action: TAction): void => {
  const { state, ctx } = run;
  const { player } = action;
  const me = state.players[player];

  switch (action.type) {
    case 'concede':
      endMatch(run, opponentOf(player), 'concede');
      return;
    case 'mulligan':
      me.mulligansUsed++;
      me.deck.push(...me.hand.splice(0));
      shuffle(state, me.deck);
      run.emit({ type: 'mulliganTaken', player });
      for (let i = 0; i < ctx.rules.openingHand; i++) drawCard(run, player);
      return;
    case 'keepHand': {
      me.keptHand = true;
      const other = opponentOf(player);
      const next = state.players[other].keptHand ? null : other;
      if (next) state.awaiting = { player: next, kind: 'mulligan' };
      run.emit({ type: 'handKept', player });
      if (!next) startTurn(run, state.starter);
      return;
    }
    case 'playResource': {
      const card = takeFromHand(me, action.iid);
      me.resources.push({ ...card, tapped: false });
      me.resourcesPlayed++;
      run.emit({ type: 'resourcePlayed', player, ...card });
      return;
    }
    case 'castCard':
      castCard(run, action);
      return;
    case 'declareAttackers':
      declareAttackers(run, action.iids);
      return;
    case 'declareBlockers':
      resolveBlocks(run, action.blocks);
      return;
    case 'endTurn':
      if (me.hand.length > ctx.rules.maxHand) {
        state.awaiting = { player, kind: 'discard' };
      } else {
        finishTurn(run);
      }
      return;
    case 'discard':
      action.iids.forEach((iid) => {
        const card = takeFromHand(me, iid);
        me.graveyard.push(card);
        run.emit({ type: 'cardDiscarded', player, ...card });
      });
      finishTurn(run);
      return;
  }
};

/**
 * Never mutates `state`. Changes made after the last event (who is awaited,
 * combat cleanup) exist only in the returned `state`, so show it once the
 * frames are over.
 */
export const applyAction = (
  ctx: ICtx,
  state: IMatchState,
  action: TAction
): TResult => {
  const reason = checkAction(ctx, state, action);
  if (reason) return { ok: false, reason };
  const run = createRun(ctx, structuredClone(state));
  perform(run, action);
  return { ok: true, state: run.state, frames: run.frames };
};

export interface IMatchOptions {
  seed: number;
  /** The list of any player without one in `decks`. */
  deck: IDeckEntry[];
  decks?: Partial<Record<TPlayerId, IDeckEntry[]>>;
}

/** Shuffles, draws the opening hands and awaits the starter's mulligan. */
export const createMatch = (
  ctx: ICtx,
  { seed, deck, decks }: IMatchOptions
): { state: IMatchState; frames: IFrame[] } => {
  const emptyPlayer = (): IPlayerState => ({
    life: ctx.rules.startingLife,
    damageTaken: 0,
    deck: [],
    hand: [],
    battlefield: [],
    resources: [],
    graveyard: [],
    mulligansUsed: 0,
    keptHand: false,
    resourcesPlayed: 0,
    deckedOut: false,
  });
  const state: IMatchState = {
    players: { p1: emptyPlayer(), p2: emptyPlayer() },
    turn: 0,
    active: 'p1',
    starter: 'p1',
    step: 'main1',
    attackers: [],
    blocks: {},
    awaiting: { player: 'p1', kind: 'mulligan' },
    winner: null,
    endReason: null,
    queue: [],
    rng: seed | 0,
    nextId: 1,
  };
  state.starter = nextRandom(state) < 0.5 ? 'p1' : 'p2';
  state.active = state.starter;
  state.awaiting.player = state.starter;

  const expand = (list: IDeckEntry[]) =>
    list.flatMap(({ cardId, count }) => {
      if (!ctx.cards[cardId]) throw new Error(`Unknown card "${cardId}"`);
      return Array<string>(count).fill(cardId);
    });
  PLAYERS.forEach((player) => {
    const defIds = expand(decks?.[player] ?? deck);
    // Ids are handed out after shuffling so they say nothing about the card.
    state.players[player].deck = shuffle(state, defIds).map((defId) => ({
      iid: `c${state.nextId++}`,
      defId,
    }));
  });

  const run = createRun(ctx, state);
  run.emit({ type: 'matchStarted', starter: state.starter });
  [state.starter, opponentOf(state.starter)].forEach((player) => {
    for (let i = 0; i < ctx.rules.openingHand; i++) drawCard(run, player);
  });
  return { state, frames: run.frames };
};
