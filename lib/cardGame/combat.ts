import { dealDamage } from './effects';
import { opponentOf } from './rules';
import { findCreature, getStats } from './stats';
import type { ICardRef, IRun, TTargetRef } from './types';

interface IHit {
  source: ICardRef;
  target: TTargetRef;
  amount: number;
}

/**
 * Simultaneous damage: every amount is computed before any is applied.
 * Deaths are handled by the caller's state check afterwards.
 */
export const resolveCombatDamage = (run: IRun): void => {
  const { state, ctx } = run;
  const attackingPlayer = state.active;
  const defender = opponentOf(attackingPlayer);
  const hits: IHit[] = [];

  state.attackers.forEach((attackerIid) => {
    const attacker = findCreature(state, attackerIid);
    if (!attacker) return;
    const stats = getStats(ctx.cards, attacker.creature);
    const source = {
      iid: attackerIid,
      defId: attacker.creature.defId,
      controller: attackingPlayer,
    };
    const face: TTargetRef = { type: 'player', player: defender };
    const declared = state.blocks[attackerIid] ?? [];
    if (!declared.length) {
      hits.push({ source, target: face, amount: stats.attack });
      return;
    }

    let power = stats.attack;
    const trample = stats.keywords.includes('trample');
    declared.forEach((blockerIid, index) => {
      const blocker = findCreature(state, blockerIid);
      if (!blocker) return;
      const blockerStats = getStats(ctx.cards, blocker.creature);
      const lethal = Math.max(0, blockerStats.remaining);
      // The last blocker soaks what is left unless the attacker tramples.
      const assigned =
        !trample && index === declared.length - 1
          ? power
          : Math.min(power, lethal);
      power -= assigned;
      hits.push({
        source,
        target: { type: 'creature', iid: blockerIid },
        amount: assigned,
      });
      hits.push({
        source: {
          iid: blockerIid,
          defId: blocker.creature.defId,
          controller: defender,
        },
        target: { type: 'creature', iid: attackerIid },
        amount: blockerStats.attack,
      });
    });
    // A blocker removed before damage still leaves the attacker blocked.
    if (trample) hits.push({ source, target: face, amount: power });
  });

  hits.forEach((hit) => dealDamage(run, hit.source, hit.target, hit.amount));
};
