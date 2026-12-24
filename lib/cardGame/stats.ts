import { PLAYERS } from './rules';
import type {
  IBoard,
  ICreature,
  TCardPool,
  TKeyword,
  TPlayerId,
} from './types';

export interface ICreatureStats {
  attack: number;
  /** Maximum health, buffs included. */
  health: number;
  /** Health left after damage. */
  remaining: number;
  keywords: TKeyword[];
}

/** Single place where modifiers are layered over the printed card. */
export const getStats = (
  cards: TCardPool,
  creature: ICreature
): ICreatureStats => {
  const def = cards[creature.defId];
  let attack = def.attack ?? 0;
  let health = def.health ?? 0;
  const keywords = new Set<TKeyword>(def.keywords ?? []);
  creature.buffs.forEach((buff) => {
    attack += buff.attack;
    health += buff.health;
    buff.keywords.forEach((keyword) => keywords.add(keyword));
  });
  return {
    attack: Math.max(0, attack),
    health,
    remaining: health - creature.damage,
    keywords: [...keywords],
  };
};

export const hasKeyword = (
  cards: TCardPool,
  creature: ICreature,
  keyword: TKeyword
): boolean => getStats(cards, creature).keywords.includes(keyword);

export const findCreature = (
  board: IBoard,
  iid: string
): { creature: ICreature; controller: TPlayerId } | null => {
  for (const controller of PLAYERS) {
    const creature = board.players[controller].battlefield.find(
      (item) => item.iid === iid
    );
    if (creature) return { creature, controller };
  }
  return null;
};
