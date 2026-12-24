import type { ICreature, IRun, TPlayerId, TTriggerOn } from './types';

export const enqueueTriggers = (
  run: IRun,
  on: TTriggerOn,
  creature: ICreature,
  controller: TPlayerId
): void => {
  run.ctx.cards[creature.defId].triggers
    ?.filter((trigger) => trigger.on === on)
    .forEach((trigger) => {
      run.state.queue.push({
        source: { iid: creature.iid, defId: creature.defId, controller },
        effects: trigger.effects,
      });
    });
};

/** Puts a creature on the battlefield; does nothing when the side is full. */
export const enterBattlefield = (
  run: IRun,
  controller: TPlayerId,
  card: { iid: string; defId: string },
  token: boolean
): boolean => {
  const { battlefield } = run.state.players[controller];
  if (battlefield.length >= run.ctx.rules.maxCreatures) return false;
  const creature: ICreature = {
    iid: card.iid,
    defId: card.defId,
    tapped: false,
    sick: true,
    damage: 0,
    buffs: [],
    token,
    doomed: false,
  };
  battlefield.push(creature);
  run.emit({
    type: 'creatureEntered',
    player: controller,
    iid: card.iid,
    defId: card.defId,
    token,
  });
  return true;
};
