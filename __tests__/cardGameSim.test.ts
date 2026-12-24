import assert from 'node:assert/strict';
import { chooseAction } from '../lib/cardGame/bot';
import { CARDS, DECK } from '../lib/cardGame/cards/placeholder';
import { validateCards } from '../lib/cardGame/cards/validate';
import { applyAction, createMatch } from '../lib/cardGame/engine';
import { getLegal } from '../lib/cardGame/legal';
import { shuffle } from '../lib/cardGame/rng';
import { PLAYERS, RULES } from '../lib/cardGame/rules';
import type {
  ICardDef,
  ICtx,
  IDeckEntry,
  IMatchState,
  TPlayerId,
} from '../lib/cardGame/types';
import { viewFor } from '../lib/cardGame/view';

const test = (name: string, fn: () => void) => {
  fn();
  console.log(`ok - ${name}`);
};

const CTX: ICtx = { cards: CARDS, rules: RULES, recordFrames: false };
const MATCHES = 500;
const RANDOM_MATCHES = 1000;
const MAX_ACTIONS = 2000;

/** Every one of the 40 cards is in exactly one zone. */
const checkCards = (state: IMatchState) => {
  const all: string[] = [];
  PLAYERS.forEach((player: TPlayerId) => {
    const me = state.players[player];
    const zones = [
      ...me.deck,
      ...me.hand,
      ...me.resources,
      ...me.graveyard,
      ...me.battlefield.filter((c) => !c.token),
    ];
    assert.equal(
      zones.length,
      RULES.deckSize,
      `${player} lost or gained cards`
    );
    assert.ok(me.battlefield.length <= RULES.maxCreatures);
    all.push(...zones.map((card) => card.iid));
  });
  assert.equal(new Set(all).size, all.length, 'duplicated card');
};

const play = (seed: number, deck = DECK) => {
  let { state } = createMatch(CTX, { seed, deck });
  let actions = 0;
  while (state.awaiting.kind !== 'over') {
    assert.ok(++actions <= MAX_ACTIONS, `seed ${seed} never ends`);
    const action = chooseAction(CTX, viewFor(state, state.awaiting.player));
    assert.ok(action, `seed ${seed}: no action`);
    const before = JSON.stringify(state);
    const result = applyAction(CTX, state, action);
    assert.ok(
      result.ok,
      `seed ${seed}: illegal ${action.type} (${!result.ok && result.reason})`
    );
    assert.equal(JSON.stringify(state), before, 'input state mutated');
    state = result.state;
    checkCards(state);
  }
  return state;
};

const results: IMatchState[] = [];

test(`${MATCHES} bot matches end without illegal actions or lost cards`, () => {
  for (let seed = 1; seed <= MATCHES; seed++) results.push(play(seed));
});

test('the same seed gives the same match', () => {
  for (let seed = 1; seed <= 25; seed++) {
    assert.deepEqual(play(seed), results[seed - 1]);
  }
});

/** 16 resources, 18 creatures and 6 spells drawn from the whole pool. */
const randomDeck = (seed: number): IDeckEntry[] => {
  const rng = { rng: seed * 7919 };
  const draw = (type: ICardDef['type'], amount: number) =>
    shuffle(
      rng,
      Object.values(CARDS).filter((c) => c.type === type && !c.token)
    )
      .slice(0, amount)
      .map((card) => ({ cardId: card.id, count: 1 }));
  return [
    { cardId: 'veio-de-mana', count: 16 },
    ...draw('creature', 18),
    ...draw('spell', 6),
  ];
};

test(`${RANDOM_MATCHES} matches with random decks from the whole pool end`, () => {
  const cast = new Set<string>();
  for (let seed = 1; seed <= RANDOM_MATCHES; seed++) {
    const deck = randomDeck(seed);
    assert.deepEqual(validateCards(CARDS, deck, RULES), []);
    const state = play(seed, deck);
    PLAYERS.forEach((player) => {
      const me = state.players[player];
      [...me.graveyard, ...me.battlefield].forEach((c) => cast.add(c.defId));
    });
  }
  console.log(`  ${cast.size} different cards reached a board or graveyard`);
});

test('every card resolves when it is cast', () => {
  const full: ICtx = { ...CTX, recordFrames: true };
  Object.values(CARDS)
    .filter((card) => card.type !== 'resource' && !card.token)
    .forEach((card) => {
      const { state } = createMatch(full, { seed: 1, deck: DECK });
      const me = state.players[state.active];
      const rival = state.players[state.active === 'p1' ? 'p2' : 'p1'];
      state.awaiting = { player: state.active, kind: 'main' };
      me.hand = [{ iid: 'x', defId: card.id }];
      me.resources = Array.from({ length: 10 }, (_, i) => ({
        iid: `r${i}`,
        defId: 'veio-de-mana',
        tapped: false,
      }));
      [me, rival].forEach((player, side) => {
        player.battlefield = [
          {
            iid: `b${side}`,
            defId: 'draugr',
            tapped: false,
            sick: false,
            damage: 1,
            buffs: [],
            token: false,
            doomed: false,
          },
        ];
      });
      const option = getLegal(full, state, state.active).hand.x;
      assert.equal(option.reason, null, card.id);
      const result = applyAction(full, state, {
        type: 'castCard',
        player: state.active,
        iid: 'x',
        ...(option.needsTarget ? { target: option.targets[0] } : {}),
      });
      assert.ok(result.ok, card.id);
    });
});

test('length and starter advantage stay within the targets', () => {
  const rounds = results.map((s) => Math.ceil(s.turn / 2));
  const average = rounds.reduce((a, b) => a + b, 0) / rounds.length;
  const sorted = [...rounds].sort((a, b) => a - b);
  const starter = results.filter((s) => s.winner === s.starter).length;
  const rate = (starter / results.length) * 100;
  const reasons = results.reduce<Record<string, number>>((acc, s) => {
    acc[s.endReason!] = (acc[s.endReason!] ?? 0) + 1;
    return acc;
  }, {});
  const draws = results.filter((s) => s.winner === 'draw').length;
  console.log(
    `  rounds avg ${average.toFixed(1)} (p10 ${sorted[MATCHES / 10]}, median ${sorted[MATCHES / 2]}, p90 ${sorted[(MATCHES * 9) / 10]}); starter wins ${rate.toFixed(1)}%; draws ${draws}; end ${JSON.stringify(reasons)}`
  );
  assert.ok(average >= 8 && average <= 14, `average rounds ${average}`);
  assert.ok(rate >= 40 && rate <= 60, `starter win rate ${rate}`);
});
