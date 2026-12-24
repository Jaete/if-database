import { opponentOf } from './rules';
import type { IMatchState, IMatchView, IPlayerView, TPlayerId } from './types';

const playerView = (
  state: IMatchState,
  player: TPlayerId,
  revealHand: boolean
): IPlayerView => {
  const me = state.players[player];
  return {
    life: me.life,
    damageTaken: me.damageTaken,
    hand: revealHand ? me.hand : [],
    handCount: me.hand.length,
    deckCount: me.deck.length,
    battlefield: me.battlefield,
    resources: me.resources,
    graveyard: me.graveyard,
    mulligansUsed: me.mulligansUsed,
    keptHand: me.keptHand,
    resourcesPlayed: me.resourcesPlayed,
  };
};

/** What `player` is allowed to know. Built field by field so nothing leaks. */
export const viewFor = (state: IMatchState, player: TPlayerId): IMatchView => {
  const other = opponentOf(player);
  return structuredClone({
    you: player,
    turn: state.turn,
    active: state.active,
    starter: state.starter,
    step: state.step,
    attackers: state.attackers,
    blocks: state.blocks,
    awaiting: state.awaiting,
    winner: state.winner,
    endReason: state.endReason,
    players: {
      [player]: playerView(state, player, true),
      [other]: playerView(state, other, false),
    } as Record<TPlayerId, IPlayerView>,
  });
};
