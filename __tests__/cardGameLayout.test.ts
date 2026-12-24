import assert from 'node:assert/strict';
import {
  HUMAN,
  RIVAL,
  stableOrder,
  tablePlaces,
} from '../components/CardGame/layout';
import { CARDS, DECK } from '../lib/cardGame/cards/placeholder';
import { createController } from '../lib/cardGame/controller';
import { RULES } from '../lib/cardGame/rules';

const test = (name: string, fn: () => void) => {
  fn();
  console.log(`ok - ${name}`);
};

/** Plays a match through the controller, checking every frame it publishes. */
const playMatch = (seed: number) => {
  const queue: (() => void)[] = [];
  const controller = createController({
    ctx: { cards: CARDS, rules: RULES },
    deck: DECK,
    seed,
    clock: {
      setTimeout: (fn) => queue.push(fn),
      clearTimeout: () => queue.splice(0),
    },
  });
  const casts = new Set<string>();
  let order: string[] = [];
  controller.subscribe(() => {
    const { view, event } = controller.getSnapshot();
    const cast = event?.type === 'cardCast' ? event : null;
    const places = tablePlaces(view, { cast });
    const keys = places.map((place) => place.key);
    assert.equal(new Set(keys).size, keys.length, 'duplicated card');
    if (cast) {
      const place = places.find((item) => item.key === cast.iid);
      assert.equal(place?.zone, 'cast');
      casts.add(`${cast.player}:${CARDS[cast.defId].type}`);
    }
    const next = stableOrder(order, keys);
    const kept = order.filter((key) => keys.includes(key));
    assert.deepEqual(next.slice(0, kept.length), kept, 'a card was moved');
    assert.equal(next.length, keys.length);
    order = next;
  });

  for (let step = 0; step < 5000; step++) {
    const { legal, view } = controller.getSnapshot();
    if (view.winner && !queue.length) break;
    if (queue.length) {
      queue.shift()!();
      continue;
    }
    assert.ok(legal, 'nothing scheduled and nothing to decide');
    if (legal.decision === 'mulligan') {
      controller.dispatch({ type: 'keepHand' });
    } else if (legal.decision === 'blockers') {
      controller.dispatch({ type: 'declareBlockers', blocks: {} });
    } else if (legal.decision === 'discard') {
      controller.dispatch({
        type: 'discard',
        iids: view.players[HUMAN].hand
          .slice(0, legal.discardCount)
          .map((card) => card.iid),
      });
    } else {
      const playable = Object.entries(legal.hand).find(
        ([, option]) => option.reason === null
      );
      if (playable) {
        const [iid, option] = playable;
        controller.dispatch(
          option.as === 'resource'
            ? { type: 'playResource', iid }
            : {
                type: 'castCard',
                iid,
                ...(option.needsTarget ? { target: option.targets[0] } : {}),
              }
        );
      } else {
        controller.dispatch({ type: 'endTurn' });
      }
    }
  }
  return casts;
};

test('a cast card stays on the table and no card ever changes order', () => {
  const casts = new Set<string>();
  for (let seed = 1; seed <= 12; seed++) {
    playMatch(seed).forEach((key) => casts.add(key));
  }
  for (const player of [HUMAN, RIVAL]) {
    assert.ok(casts.has(`${player}:creature`), `${player} cast no creature`);
  }
  assert.ok(casts.has(`${HUMAN}:spell`) || casts.has(`${RIVAL}:spell`));
});
