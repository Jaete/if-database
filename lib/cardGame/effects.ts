import { opponentOf } from './rules';
import { findCreature, getStats } from './stats';
import { enqueueTriggers, enterBattlefield } from './triggers';
import type {
  ICardRef,
  IEffect,
  IQueueItem,
  IRun,
  TPlayerId,
  TTarget,
  TTargetInfo,
  TTargetRef,
} from './types';

export const drawCard = (run: IRun, player: TPlayerId): void => {
  const me = run.state.players[player];
  const card = me.deck.shift();
  if (!card) {
    me.deckedOut = true;
    return;
  }
  me.hand.push(card);
  run.emit({ type: 'cardDrawn', player, iid: card.iid, defId: card.defId });
};

export const describeTarget = (
  run: IRun,
  target: TTargetRef
): TTargetInfo | null => {
  if (target.type === 'player') return target;
  const found = findCreature(run.state, target.iid);
  if (!found) return null;
  return {
    type: 'creature',
    iid: target.iid,
    defId: found.creature.defId,
    controller: found.controller,
  };
};

export const dealDamage = (
  run: IRun,
  source: ICardRef,
  target: TTargetRef,
  amount: number
): void => {
  const info = describeTarget(run, target);
  if (!info || amount <= 0) return;
  let before: number;
  if (info.type === 'player') {
    const player = run.state.players[info.player];
    before = player.life;
    player.life -= amount;
    player.damageTaken += amount;
  } else {
    const { creature } = findCreature(run.state, info.iid)!;
    before = getStats(run.ctx.cards, creature).remaining;
    creature.damage += amount;
  }
  run.emit({
    type: 'damageDealt',
    source,
    target: info,
    amount,
    before,
    after: before - amount,
  });
};

const heal = (
  run: IRun,
  source: ICardRef,
  target: TTargetRef,
  amount: number
): void => {
  const info = describeTarget(run, target);
  if (!info) return;
  let before: number;
  let healed = amount;
  if (info.type === 'player') {
    const player = run.state.players[info.player];
    before = player.life;
    player.life += healed;
  } else {
    const { creature } = findCreature(run.state, info.iid)!;
    before = getStats(run.ctx.cards, creature).remaining;
    healed = Math.min(amount, creature.damage);
    creature.damage -= healed;
  }
  if (healed <= 0) return;
  run.emit({
    type: 'healed',
    source,
    target: info,
    amount: healed,
    before,
    after: before + healed,
  });
};

const resolveTarget = (
  item: IQueueItem,
  target: TTarget
): TTargetRef | null => {
  const { controller, iid } = item.source;
  if (target === 'you') return { type: 'player', player: controller };
  if (target === 'opponent')
    return { type: 'player', player: opponentOf(controller) };
  if (target === 'self') return { type: 'creature', iid };
  return item.target ?? null;
};

type THandlers = {
  [K in IEffect['kind']]: (
    run: IRun,
    effect: Extract<IEffect, { kind: K }>,
    item: IQueueItem
  ) => void;
};

const damageOrHeal = (
  run: IRun,
  effect: Extract<IEffect, { kind: 'damage' | 'heal' }>,
  item: IQueueItem
) => {
  const target = resolveTarget(item, effect.target);
  if (!target) return;
  const apply = effect.kind === 'damage' ? dealDamage : heal;
  apply(run, item.source, target, effect.amount);
};

const HANDLERS: THandlers = {
  damage: damageOrHeal,
  heal: damageOrHeal,
  draw: (run, effect, item) => {
    const target = resolveTarget(item, effect.target);
    if (target?.type !== 'player') return;
    for (let i = 0; i < effect.amount; i++) drawCard(run, target.player);
  },
  destroy: (run, effect, item) => {
    const target = resolveTarget(item, effect.target);
    if (target?.type !== 'creature') return;
    const found = findCreature(run.state, target.iid);
    if (found) found.creature.doomed = true;
  },
  buff: (run, effect, item) => {
    const target = resolveTarget(item, effect.target);
    if (target?.type !== 'creature') return;
    const found = findCreature(run.state, target.iid);
    if (!found) return;
    const { attack, health, until } = effect;
    const keywords = effect.keywords ?? [];
    found.creature.buffs.push({
      attack,
      health,
      keywords: [...keywords],
      until,
    });
    run.emit({
      type: 'buffed',
      source: item.source,
      target: {
        iid: target.iid,
        defId: found.creature.defId,
        controller: found.controller,
      },
      attack,
      health,
      keywords,
      until,
    });
  },
  summon: (run, effect, item) => {
    for (let i = 0; i < effect.amount; i++) {
      const card = { iid: `t${run.state.nextId}`, defId: effect.cardId };
      const { controller } = item.source;
      if (!enterBattlefield(run, controller, card, true)) return;
      run.state.nextId++;
      const creature = findCreature(run.state, card.iid)!.creature;
      enqueueTriggers(run, 'enter', creature, controller);
    }
  },
};

export const applyEffect = (
  run: IRun,
  effect: IEffect,
  item: IQueueItem
): void => {
  const handler = HANDLERS[effect.kind] as (
    run: IRun,
    effect: IEffect,
    item: IQueueItem
  ) => void;
  handler(run, effect, item);
};
