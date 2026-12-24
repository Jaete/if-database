import type { IRules, TPlayerId } from './types';

export const RULES: IRules = {
  startingLife: 20,
  deckSize: 40,
  openingHand: 7,
  maxHand: 7,
  freeMulligans: 1,
  resourcesPerTurn: 1,
  maxCreatures: 7,
  maxBlockersPerAttacker: 1,
  starterDrawsFirstTurn: false,
  effectQueueLimit: 100,
};

export const PLAYERS: readonly TPlayerId[] = ['p1', 'p2'];

export const opponentOf = (player: TPlayerId): TPlayerId =>
  player === 'p1' ? 'p2' : 'p1';
