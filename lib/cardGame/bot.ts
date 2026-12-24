import { isChosenTarget } from './cards/validate';
import { blockReason, cardReason, costOf, getLegal } from './legal';
import { opponentOf } from './rules';
import { getStats } from './stats';
import type { ICreatureStats } from './stats';
import type {
  ICardDef,
  ICardInstance,
  ICreature,
  ICtx,
  IEffect,
  IMatchView,
  TAction,
  TPlayerId,
  TTargetRef,
} from './types';

/*
 * "o Encapuzado". Sees only its view, returns one action at a time and uses no
 * randomness, so the same view always gives the same answer.
 */

interface IUnit extends ICreatureStats {
  iid: string;
  value: number;
}

type TCast = Extract<TAction, { type: 'castCard' }>;

interface IPlay {
  cost: number;
  /** Tie-break between cards of the same cost: higher goes first. */
  priority: number;
  action: TCast;
}

const unit = (ctx: ICtx, creature: ICreature): IUnit => {
  const stats = getStats(ctx.cards, creature);
  return {
    ...stats,
    iid: creature.iid,
    value: stats.attack + stats.remaining + stats.keywords.length,
  };
};

const unitsOf = (ctx: ICtx, view: IMatchView, player: TPlayerId): IUnit[] =>
  view.players[player].battlefield.map((creature) => unit(ctx, creature));

const canStop = (attacker: IUnit, blocker: IUnit): boolean =>
  !attacker.keywords.includes('flying') || blocker.keywords.includes('flying');

const prevented = (attacker: IUnit, blocker: IUnit): number =>
  attacker.keywords.includes('trample')
    ? Math.min(attacker.attack, Math.max(0, blocker.remaining))
    : attacker.attack;

/**
 * The blocking that lets the least damage through: the defender's best case,
 * so what is left is damage the attacker can count on.
 */
const bestDefence = (
  attackers: IUnit[],
  blockers: IUnit[]
): { damage: number; blocks: Record<string, string[]> } => {
  const memo = new Map<string, { saved: number; pairs: [number, number][] }>();
  const solve = (
    index: number,
    used: number
  ): { saved: number; pairs: [number, number][] } => {
    if (index === attackers.length) return { saved: 0, pairs: [] };
    const key = `${index}:${used}`;
    const cached = memo.get(key);
    if (cached) return cached;
    let best = solve(index + 1, used);
    blockers.forEach((blocker, b) => {
      if (used & (1 << b) || !canStop(attackers[index], blocker)) return;
      const rest = solve(index + 1, used | (1 << b));
      const saved = rest.saved + prevented(attackers[index], blocker);
      if (saved > best.saved)
        best = { saved, pairs: [[index, b], ...rest.pairs] };
    });
    memo.set(key, best);
    return best;
  };
  const { saved, pairs } = solve(0, 0);
  return {
    damage: attackers.reduce((sum, a) => sum + a.attack, 0) - saved,
    blocks: Object.fromEntries(
      pairs.map(([a, b]) => [attackers[a].iid, [blockers[b].iid]])
    ),
  };
};

/** What `blockers` would be allowed to block if `attacker` swung. */
const blockersFor = (attacker: IUnit, blockers: IUnit[]): IUnit[] =>
  blockers.filter((blocker) => canStop(attacker, blocker));

const goodAttack = (attacker: IUnit, blockers: IUnit[]): boolean =>
  attacker.attack > 0 &&
  blockersFor(attacker, blockers).every(
    (blocker) =>
      blocker.attack < attacker.remaining ||
      (attacker.attack >= blocker.remaining && blocker.value >= attacker.value)
  );

const chooseAttackers = (
  ctx: ICtx,
  view: IMatchView,
  eligible: string[]
): string[] => {
  const me = view.you;
  const foe = opponentOf(me);
  const mine = unitsOf(ctx, view, me);
  const theirs = unitsOf(ctx, view, foe);
  const untapped = unitsOf(ctx, view, foe).filter(
    (_, i) => !view.players[foe].battlefield[i].tapped
  );
  const able = mine.filter((u) => eligible.includes(u.iid));
  if (!able.length) return [];

  const life = view.players[foe].life;
  if (bestDefence(able, untapped).damage >= life) return able.map((u) => u.iid);

  let chosen = able.filter((u) => goodAttack(u, untapped));
  // With more attackers than the rival can block, some damage always lands.
  if (able.length >= untapped.length + 2) {
    chosen = able.filter((u) => u.attack > 0);
  }

  // Keep enough at home to survive the rival's next attack.
  const tappedByAttack = (u: IUnit) => !u.keywords.includes('vigilance');
  const incoming = () =>
    bestDefence(
      theirs,
      mine.filter((u) => !chosen.includes(u) || !tappedByAttack(u))
    ).damage;
  while (incoming() >= view.players[me].life) {
    const holdable = chosen.filter(tappedByAttack);
    if (!holdable.length) break;
    const current = incoming();
    const best = holdable
      .map((candidate) => {
        const without = chosen.filter((u) => u !== candidate);
        const damage = bestDefence(
          theirs,
          mine.filter((u) => !without.includes(u) || !tappedByAttack(u))
        ).damage;
        return { candidate, gain: current - damage };
      })
      .sort(
        (a, b) => b.gain - a.gain || a.candidate.attack - b.candidate.attack
      )[0];
    chosen = chosen.filter((u) => u !== best.candidate);
  }
  return chosen.map((u) => u.iid);
};

const chooseBlocks = (
  ctx: ICtx,
  view: IMatchView
): Record<string, string[]> => {
  const me = view.you;
  const life = view.players[me].life;
  const all = unitsOf(ctx, view, view.active);
  const attackers = view.attackers
    .map((iid) => all.find((u) => u.iid === iid))
    .filter((u): u is IUnit => !!u);
  const defenders = unitsOf(ctx, view, me).filter(
    (_, i) => !view.players[me].battlefield[i].tapped
  );
  const legalFor = (attacker: IUnit) =>
    defenders.filter(
      (blocker) => !blockReason(ctx, view, attacker.iid, blocker.iid)
    );

  const blocks: Record<string, string[]> = {};
  const used = new Set<string>();
  [...attackers]
    .sort((a, b) => b.value - a.value)
    .forEach((attacker) => {
      const rank = (blocker: IUnit): number => {
        const kills = blocker.attack >= attacker.remaining;
        const survives = attacker.attack < blocker.remaining;
        if (kills && survives) return 3;
        if (kills && attacker.value >= blocker.value) return 2;
        return survives ? 1 : 0;
      };
      const pick = legalFor(attacker)
        .filter((b) => !used.has(b.iid) && rank(b) > 0)
        .sort((a, b) => rank(b) - rank(a) || a.value - b.value)[0];
      if (!pick) return;
      used.add(pick.iid);
      blocks[attacker.iid] = [pick.iid];
    });

  const through = (assigned: Record<string, string[]>) =>
    attackers.reduce((sum, attacker) => {
      const blocker = defenders.find(
        (d) => d.iid === assigned[attacker.iid]?.[0]
      );
      return (
        sum + attacker.attack - (blocker ? prevented(attacker, blocker) : 0)
      );
    }, 0);
  if (through(blocks) < life) return blocks;

  // Would die: chump whatever is still coming, biggest hit first.
  [...attackers]
    .sort((a, b) => b.attack - a.attack)
    .forEach((attacker) => {
      if (blocks[attacker.iid] || through(blocks) < life) return;
      const pick = legalFor(attacker)
        .filter((b) => !used.has(b.iid))
        .sort((a, b) => a.value - b.value)[0];
      if (!pick) return;
      used.add(pick.iid);
      blocks[attacker.iid] = [pick.iid];
    });
  if (through(blocks) < life) return blocks;
  return bestDefence(attackers, defenders).blocks;
};

const drawsOf = (def: ICardDef): number =>
  [
    ...(def.onCast ?? []),
    ...(def.triggers ?? [])
      .filter((t) => t.on === 'enter')
      .flatMap((t) => t.effects),
  ].reduce(
    (sum, e) => sum + (e.kind === 'draw' && e.target === 'you' ? e.amount : 0),
    0
  );

const chosenEffect = (def: ICardDef): IEffect | undefined =>
  def.onCast?.find((e) => e.kind !== 'summon' && isChosenTarget(e.target));

const creatureTarget = (iid: string): TTargetRef => ({
  type: 'creature',
  iid,
});

/** The best way to use a hand card right now, or null to hold it. */
const playFor = (
  ctx: ICtx,
  view: IMatchView,
  card: ICardInstance,
  attackers: string[]
): IPlay | null => {
  const me = view.you;
  if (cardReason(ctx, view, me, card.iid)) return null;
  const def = ctx.cards[card.defId];
  if (def.type === 'resource') return null;
  // Never draw past the bottom of the deck: that loses the match.
  if (drawsOf(def) > view.players[me].deckCount) return null;

  const cost = costOf(def);
  const action: TCast = { type: 'castCard', player: me, iid: card.iid };
  const play = (priority: number, target?: TTargetRef): IPlay => ({
    cost,
    priority,
    action: target ? { ...action, target } : action,
  });
  const enemies = unitsOf(ctx, view, opponentOf(me)).sort(
    (a, b) => b.value - a.value
  );
  const effect = chosenEffect(def);

  if (effect?.kind === 'destroy' || effect?.kind === 'damage') {
    const victim = enemies.find(
      (u) =>
        (effect.kind === 'destroy' || effect.amount >= u.remaining) &&
        u.value >= cost + 2
    );
    if (victim) return play(3, creatureTarget(victim.iid));
    return def.type === 'creature' ? play(1) : null;
  }
  if (effect?.kind === 'heal') {
    // Only worth it on something of mine that is actually hurt.
    const hurt = view.players[me].battlefield.find((c) => c.damage > 0);
    if (hurt) return play(1, creatureTarget(hurt.iid));
    const healsPlayer =
      effect.target === 'chosenAny' &&
      view.players[me].life <= ctx.rules.startingLife - effect.amount;
    if (healsPlayer) return play(1, { type: 'player', player: me });
    return def.type === 'creature' ? play(1) : null;
  }
  if (effect?.kind === 'buff') {
    if (view.step !== 'main1') return null;
    const blockers = unitsOf(ctx, view, opponentOf(me)).filter(
      (_, i) => !view.players[opponentOf(me)].battlefield[i].tapped
    );
    // Worth it when it turns a bad attack into a good one.
    const target = unitsOf(ctx, view, me)
      .filter((u) => attackers.includes(u.iid))
      .filter((u) => {
        const buffed: IUnit = {
          ...u,
          attack: u.attack + effect.attack,
          remaining: u.remaining + effect.health,
          keywords: [...u.keywords, ...(effect.keywords ?? [])],
        };
        return !goodAttack(u, blockers) && goodAttack(buffed, blockers);
      })
      .sort((a, b) => b.value - a.value)[0];
    return target ? play(0, creatureTarget(target.iid)) : null;
  }

  if (def.type === 'spell') {
    // A heal that comes with something else is never wasted.
    const heal = def.onCast?.every((e) => e.kind === 'heal')
      ? def.onCast[0]
      : undefined;
    if (
      heal?.kind === 'heal' &&
      view.players[me].life > ctx.rules.startingLife - heal.amount
    )
      return null;
  }
  return play(def.type === 'creature' ? 2 : 1);
};

/** A move that ends the match this turn whatever the rival blocks. */
const finisher = (
  ctx: ICtx,
  view: IMatchView,
  attackers: string[]
): TAction | null => {
  const me = view.you;
  const foe = opponentOf(me);
  const life = view.players[foe].life;
  const untapped = unitsOf(ctx, view, foe).filter(
    (_, i) => !view.players[foe].battlefield[i].tapped
  );
  const able = unitsOf(ctx, view, me).filter((u) => attackers.includes(u.iid));
  const swing = able.length ? bestDefence(able, untapped).damage : 0;
  if (able.length && swing >= life) {
    return {
      type: 'declareAttackers',
      player: me,
      iids: able.map((u) => u.iid),
    };
  }

  const burns = view.players[me].hand.flatMap((card) => {
    const def = ctx.cards[card.defId];
    const effect = chosenEffect(def);
    return effect?.kind === 'damage' &&
      effect.target === 'chosenAny' &&
      drawsOf(def) <= view.players[me].deckCount &&
      !cardReason(ctx, view, me, card.iid)
      ? [{ card, cost: costOf(def), amount: effect.amount }]
      : [];
  });
  let mana = view.players[me].resources.filter((r) => !r.tapped).length;
  const reach = burns.reduce((sum, burn) => {
    if (burn.cost > mana) return sum;
    mana -= burn.cost;
    return sum + burn.amount;
  }, 0);
  if (!burns.length || swing + reach < life) return null;
  return {
    type: 'castCard',
    player: me,
    iid: burns[0].card.iid,
    target: { type: 'player', player: foe },
  };
};

const chooseDiscard = (ctx: ICtx, view: IMatchView, count: number) => {
  const me = view.players[view.you];
  let resources = me.resources.length;
  return me.hand
    .map((card, index) => {
      const def = ctx.cards[card.defId];
      // Higher is kept: needed resources, then cards close to castable.
      let keep: number;
      if (def.type === 'resource') keep = resources++ < 6 ? 20 : -1;
      else keep = 10 - Math.abs(costOf(def) - me.resources.length - 1);
      return { iid: card.iid, keep, index };
    })
    .sort((a, b) => a.keep - b.keep || a.index - b.index)
    .slice(0, count)
    .map((item) => item.iid);
};

/** null when the decision is not this player's. */
export const chooseAction = (ctx: ICtx, view: IMatchView): TAction | null => {
  const me = view.you;
  const legal = getLegal(ctx, view, me);
  const { hand } = view.players[me];

  switch (legal.decision) {
    case null:
      return null;
    case 'mulligan': {
      const resources = hand.filter(
        (card) => ctx.cards[card.defId].type === 'resource'
      ).length;
      return (resources < 2 || resources > 5) && legal.canMulligan
        ? { type: 'mulligan', player: me }
        : { type: 'keepHand', player: me };
    }
    case 'blockers':
      return {
        type: 'declareBlockers',
        player: me,
        blocks: chooseBlocks(ctx, view),
      };
    case 'discard':
      return {
        type: 'discard',
        player: me,
        iids: chooseDiscard(ctx, view, legal.discardCount),
      };
    case 'main': {
      const resource = hand.find(
        (card) =>
          legal.hand[card.iid].as === 'resource' && !legal.hand[card.iid].reason
      );
      if (resource)
        return { type: 'playResource', player: me, iid: resource.iid };

      const lethal = finisher(ctx, view, legal.attackers);
      if (lethal) return lethal;

      const play = hand
        .map((card) => playFor(ctx, view, card, legal.attackers))
        .filter((item): item is IPlay => !!item)
        .sort((a, b) => b.cost - a.cost || b.priority - a.priority)[0];
      if (play) return play.action;

      const iids = chooseAttackers(ctx, view, legal.attackers);
      if (iids.length) return { type: 'declareAttackers', player: me, iids };
      return { type: 'endTurn', player: me };
    }
  }
};
