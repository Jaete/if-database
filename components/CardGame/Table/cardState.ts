// How one card on the table looks right now.
import type { TCardArtMap } from '@/lib/cardArt';
import { CARDS } from '@/lib/cardGame/cards/placeholder';
import type { ISnapshot } from '@/lib/cardGame/controller';
import { findCreature, getStats, hasKeyword } from '@/lib/cardGame/stats';
import type { TGameCardHighlight } from '../../GameCard';
import type { ISpriteState } from '../CardLayer/CardSprite';
import { HUMAN, type IPlace } from '../layout';
import type { ITable } from './useTable';

export const cardState = (
  place: IPlace,
  snapshot: ISnapshot,
  table: ITable,
  artMap: TCardArtMap
): ISpriteState => {
  const { view, legal, event } = snapshot;
  const { selection, decision } = table;
  const { key: iid, zone, owner } = place;
  if (!place.card) return {};

  const card = CARDS[place.card.defId];
  const state: ISpriteState = {
    card,
    artMap,
    variant: zone === 'board' || zone === 'resource' ? 'table' : 'full',
    hurt:
      table.refusedIid === iid ||
      (event?.type === 'damageDealt' &&
        event.target.type === 'creature' &&
        event.target.iid === iid),
    dragAt: table.drag?.iid === iid ? table.drag.at : null,
    interactive:
      (zone === 'hand' && view.turn > 0) ||
      zone === 'board' ||
      // Keeps focus on the player's card on its way to the table.
      (zone === 'cast' && owner === HUMAN) ||
      (zone === 'grave' && table.spread === owner),
  };
  let highlight: TGameCardHighlight | undefined;

  if (zone === 'hand') {
    if (selection.pick?.iid === iid) highlight = 'selected';
    else if (decision === 'discard') {
      if (selection.discard.includes(iid)) highlight = 'selected';
    } else if (decision === 'main' && legal) {
      if (legal.hand[iid]?.reason === null) highlight = 'playable';
      else state.dimmed = true;
    }
  }

  if (zone === 'board') {
    const found = findCreature(view, iid);
    if (found) {
      const { creature } = found;
      const stats = getStats(CARDS, creature);
      state.stats = stats;
      state.tapped = creature.tapped;
      state.sick =
        creature.sick &&
        view.active === owner &&
        !hasKeyword(CARDS, creature, 'haste');
      state.burning = stats.remaining <= 0;
    }
    const assigned = Object.values(selection.blocks).flat().includes(iid);
    const attacking =
      selection.attackers.includes(iid) || view.attackers.includes(iid);
    const canBlock =
      !!legal && Object.values(legal.blocks).some((list) => list.includes(iid));
    const canAttack =
      owner === HUMAN &&
      decision === 'main' &&
      !!legal?.attackers.includes(iid);

    if (table.targetIids.has(iid)) highlight = 'target';
    else if (selection.pick?.iid === iid || assigned) highlight = 'selected';
    else if (attacking) highlight = 'attacking';
    else if (!selection.pick && (canAttack || canBlock)) highlight = 'ready';
  }

  state.highlight = highlight;
  return state;
};
