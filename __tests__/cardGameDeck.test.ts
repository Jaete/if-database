import assert from 'node:assert/strict';
import { artSlugsOf, toCardArtMap, toCardFamilies } from '../lib/cardArt';
import { chooseAction } from '../lib/cardGame/bot';
import { CARDS, DECK } from '../lib/cardGame/cards/placeholder';
import { createController } from '../lib/cardGame/controller';
import { filterCards } from '../lib/cardGame/deck/catalog';
import {
  copyLimit,
  fullCollection,
  ownedCopies,
} from '../lib/cardGame/deck/collection';
import {
  addRefusal,
  changeCopies,
  diffDecks,
  editorReducer,
  EMPTY_EDITOR,
} from '../lib/cardGame/deck/editor';
import { DECK_RULES } from '../lib/cardGame/deck/rules';
import {
  balanceOf,
  drawTestHand,
  stuckChance,
  tallyDeck,
} from '../lib/cardGame/deck/stats';
import {
  deckSizeOf,
  droppedCopies,
  sanitizeDeck,
  validateDeck,
} from '../lib/cardGame/deck/validate';
import { applyAction, createMatch } from '../lib/cardGame/engine';
import { shuffle } from '../lib/cardGame/rng';
import { PLAYERS, RULES } from '../lib/cardGame/rules';
import { holdNavigation, setNavigationGuard } from '../lib/navigationGuard';
import type { ICtx, IDeckEntry } from '../lib/cardGame/types';
import { viewFor } from '../lib/cardGame/view';

const test = (name: string, fn: () => void) => {
  fn();
  console.log(`ok - ${name}`);
};

const collection = fullCollection(CARDS);
const CTX = { cards: CARDS, collection };
const VEIO = 'veio-de-mana';
const pool = Object.values(CARDS);
const codes = (deck: unknown) =>
  validateDeck(deck, CTX).issues.map((issue) => issue.code);

test('the collection is the whole catalogue, apart from free cards', () => {
  assert.equal(ownedCopies(collection, CARDS, 'draugr'), 4);
  assert.equal(ownedCopies(collection, CARDS, VEIO), Infinity);
  assert.equal(ownedCopies(collection, CARDS, 'goblin-token'), 0);
  assert.equal(ownedCopies(collection, CARDS, 'constructor'), 0);
  assert.ok(!(VEIO in collection) && !('goblin-token' in collection));
  assert.equal(copyLimit({ draugr: 1 }, CARDS, 'draugr'), 1);
});

test('the house deck is playable', () => {
  const result = validateDeck(DECK, CTX);
  assert.deepEqual(result.issues, []);
  assert.ok(result.playable && result.savable);
});

test('drafts are savable but not playable, with a reason', () => {
  const short = changeCopies(DECK, VEIO, -5);
  const result = validateDeck(short, CTX);
  assert.ok(result.savable && !result.playable);
  assert.equal(
    result.issues[0].message,
    'Faltam 5 cartas para fechar a caixa.'
  );
  const long = changeCopies(DECK, VEIO, 1);
  assert.equal(
    validateDeck(long, CTX).issues[0].message,
    'A tampa não fecha: sobra 1 carta.'
  );
  assert.ok(validateDeck([], CTX).savable);
});

test('illegal lists are refused', () => {
  const one = (cardId: string, count: number) => [{ cardId, count }];
  assert.ok(codes(one('draugr', 5)).includes('tooManyCopies'));
  assert.ok(codes(one('goblin-token', 1)).includes('token'));
  assert.ok(codes(one('nope', 1)).includes('unknownCard'));
  assert.ok(codes(one('__proto__', 1)).includes('unknownCard'));
  assert.ok(codes(one('draugr', 0)).includes('invalidCount'));
  assert.ok(codes(one('draugr', 1.5)).includes('invalidCount'));
  assert.ok(codes(one(VEIO, 61)).includes('boxFull'));
  assert.ok(
    codes([...one('draugr', 1), ...one('draugr', 1)]).includes('duplicate')
  );
  for (const junk of [null, {}, 'x', [null], [{ cardId: 1, count: 1 }]]) {
    assert.deepEqual(codes(junk), ['malformed']);
  }
  const poor = { cards: CARDS, collection: { draugr: 2 } };
  assert.equal(validateDeck(one('draugr', 3), poor).issues[0].code, 'notOwned');
  // Veios have no copy limit.
  assert.ok(validateDeck(one(VEIO, 40), CTX).playable);
});

test('a stored list survives changes to the pool and the collection', () => {
  const stored = [
    { cardId: 'gone', count: 2 },
    { cardId: 'draugr', count: 9 },
    { cardId: 'goblin-token', count: 1 },
    { cardId: VEIO, count: 99 },
  ];
  assert.deepEqual(sanitizeDeck(stored, CTX), [
    { cardId: 'draugr', count: 4 },
    { cardId: VEIO, count: 56 },
  ]);
  assert.deepEqual(sanitizeDeck(DECK, CTX), DECK);
});

test('tally, curve and balance readings', () => {
  const tally = tallyDeck(DECK, CARDS);
  assert.deepEqual(
    [tally.size, tally.mana, tally.creatures, tally.spells],
    [40, 16, 18, 6]
  );
  assert.equal(tally.curve.length, 8);
  assert.equal(
    tally.curve.reduce((sum, c) => sum + c.creatures + c.spells, 0),
    24
  );
  const reading = (mana: number, creatures: number, spells: number) =>
    balanceOf({
      size: mana + creatures + spells,
      mana,
      creatures,
      spells,
      curve: [],
    });
  assert.equal(reading(16, 18, 6), 'balanced');
  assert.equal(reading(15, 19, 6), 'balanced');
  assert.equal(reading(18, 16, 6), 'balanced');
  assert.equal(reading(19, 15, 6), 'tooMuchMana');
  assert.equal(reading(14, 20, 6), 'lowMana');
  assert.equal(reading(16, 11, 13), 'fewCreatures');
  assert.equal(reading(16, 12, 12), 'balanced');
  assert.equal(reading(3, 3, 1), 'almostEmpty');
});

test('the stuck chance matches a brute force and the test hand', () => {
  // 3 veios, 3 creatures, 2 spells: enumerate every 7 card hand.
  const tally = { size: 8, mana: 3, creatures: 3, spells: 2, curve: [] };
  const cards = 'mmmcccss'.split('');
  const stuck = cards.filter((_, out) => {
    const hand = cards.filter((__, i) => i !== out);
    const mana = hand.filter((c) => c === 'm').length;
    return mana < 2 || mana > 5 || !hand.includes('c');
  }).length;
  assert.ok(Math.abs(stuckChance(tally)! - stuck / 8) < 1e-12);
  assert.equal(stuckChance({ ...tally, size: 6 }), null);

  const exact = stuckChance(tallyDeck(DECK, CARDS))!;
  let bad = 0;
  for (let seed = 0; seed < 20000; seed++) {
    if (drawTestHand(DECK, CARDS, seed)!.problem) bad++;
  }
  assert.ok(Math.abs(bad / 20000 - exact) < 0.01, `${bad / 20000} ${exact}`);

  const only = drawTestHand([{ cardId: VEIO, count: 40 }], CARDS, 1)!;
  assert.equal(only.problem, 'onlyMana');
  assert.equal(only.cards.length, 7);
  assert.deepEqual(drawTestHand(DECK, CARDS, 5), drawTestHand(DECK, CARDS, 5));
  assert.equal(drawTestHand([{ cardId: VEIO, count: 6 }], CARDS, 1), null);
});

test('editing: limits, undo, discard and saved state', () => {
  let state = editorReducer(EMPTY_EDITOR, { type: 'load', deck: DECK });
  const add = (cardId: string) => {
    state = editorReducer(state, { type: 'add', cardId, ctx: CTX });
  };
  add('draugr');
  add('draugr');
  add('draugr');
  add('draugr');
  assert.equal(deckSizeOf(state.deck), 43);
  assert.equal(
    addRefusal(state.deck, 'draugr', CTX),
    'No máximo 4 cópias de cada carta.'
  );
  assert.deepEqual(diffDecks(state.saved, state.deck), {
    added: 3,
    removed: 0,
  });
  state = editorReducer(state, { type: 'undo' });
  assert.equal(deckSizeOf(state.deck), 42);
  const sent = state.deck;
  state = editorReducer(state, { type: 'remove', cardId: 'draugr' });
  state = editorReducer(state, { type: 'saved', deck: sent });
  assert.deepEqual(diffDecks(state.saved, state.deck), {
    added: 0,
    removed: 1,
  });
  state = editorReducer(state, { type: 'discard' });
  assert.equal(state.deck, state.saved);
  state = editorReducer(state, { type: 'replace', deck: [] });
  assert.deepEqual(state.deck, []);
  assert.equal(
    addRefusal([{ cardId: VEIO, count: DECK_RULES.boxLimit }], 'draugr', CTX),
    'Não cabe mais nada na caixa.'
  );
});

test('leaving while a save is in flight keeps what got stored', () => {
  const load = () => editorReducer(EMPTY_EDITOR, { type: 'load', deck: DECK });
  const remove = { type: 'remove', cardId: 'draugr' } as const;
  let state = editorReducer(load(), remove);
  const sent = state.deck;
  state = editorReducer(state, { type: 'discard' });
  // A failed save leaves the old stored deck, unchanged.
  assert.deepEqual(state.deck, DECK);
  state = editorReducer(state, { type: 'saved', deck: sent });
  assert.deepEqual(state.deck, sent);
  assert.deepEqual(diffDecks(state.saved, state.deck), {
    added: 0,
    removed: 0,
  });

  // An edit made after leaving is kept.
  state = editorReducer(load(), remove);
  state = editorReducer(state, { type: 'discard' });
  state = editorReducer(state, remove);
  const edited = state.deck;
  state = editorReducer(state, { type: 'saved', deck: [] });
  assert.deepEqual(state.deck, edited);
});

test('copies left out of a stored list are counted', () => {
  const stored = [
    { cardId: 'draugr', count: 2 },
    { cardId: 'carta-que-saiu', count: 3 },
    { cardId: 'draugr', count: 1 },
  ];
  assert.equal(droppedCopies(stored, sanitizeDeck(stored, CTX)), 3);
  assert.equal(droppedCopies(DECK, sanitizeDeck(DECK, CTX)), 0);
});

test('a screen with unsaved work holds navigation until it lets go', () => {
  let went = 0;
  const go = () => {
    went += 1;
  };
  assert.equal(holdNavigation(go), false);
  const release = setNavigationGuard((proceed) => proceed());
  assert.equal(holdNavigation(go), true);
  assert.equal(went, 1);
  release();
  assert.equal(holdNavigation(go), false);
});

test('the binder filters and orders like the mock', () => {
  const context = {
    deck: DECK,
    collection,
    familyOf: (card: { id: string }) =>
      card.id === 'draugr' ? 'Zumbizeiro' : undefined,
  };
  const all = filterCards(pool, {}, context);
  assert.equal(all.length, pool.filter((c) => !c.token).length);
  assert.equal(all[0].id, VEIO);
  assert.deepEqual(
    filterCards(pool, { query: 'ZUMBIzeiro' }, context).map((c) => c.id),
    ['draugr']
  );
  assert.equal(
    filterCards(pool, { where: 'inDeck' }, context).length,
    DECK.length
  );
  assert.equal(filterCards(pool, { where: 'notOwned' }, context).length, 0);
  assert.ok(
    filterCards(pool, { keyword: 'flying', cost: 2 }, context).every(
      (c) => c.cost.generic === 2 && c.keywords?.includes('flying')
    )
  );
  const strong = filterCards(pool, { order: 'attack' }, context);
  assert.ok((strong[0].attack ?? 0) >= (strong[1].attack ?? 0));
});

test('art covers every card, shared monsters included', () => {
  const rows = artSlugsOf(CARDS).map((slug) => ({
    slug,
    image: `https://i.imgur.com/${slug}.png`,
    icon: `https://i.imgur.com/${slug}-icon.png`,
    type: 'Gosma',
  }));
  const map = toCardArtMap(rows, CARDS);
  pool.forEach((card) => {
    assert.ok(card.art, card.id);
    if ('monsterSlug' in card.art) {
      assert.ok(map[card.art.monsterSlug][card.art.variant], card.id);
    }
  });
  assert.equal(toCardFamilies(rows, CARDS).draugr, 'Gosma');
});

test('each side plays its own deck', () => {
  const mine: IDeckEntry[] = [
    { cardId: VEIO, count: 20 },
    { cardId: 'draugr', count: 20 },
  ];
  const ctx: ICtx = { cards: CARDS, rules: RULES, recordFrames: false };
  const { state } = createMatch(ctx, {
    seed: 3,
    deck: DECK,
    decks: { p1: mine },
  });
  const ids = (player: 'p1' | 'p2') =>
    [...state.players[player].hand, ...state.players[player].deck].map(
      (c) => c.defId
    );
  assert.ok(ids('p1').every((id) => id === VEIO || id === 'draugr'));
  assert.deepEqual(
    ids('p2').sort(),
    DECK.flatMap((e) => Array<string>(e.count).fill(e.cardId)).sort()
  );

  const controller = createController({
    ctx: { cards: CARDS, rules: RULES },
    deck: DECK,
    humanDeck: mine,
    seed: 3,
    botDelay: 0,
    delayFor: () => 0,
  });
  controller.skip();
  assert.ok(
    controller
      .getSnapshot()
      .view.players.p1.hand.every(
        (c) => c.defId === VEIO || c.defId === 'draugr'
      )
  );
  controller.dispose();
});

test('the bot plays any deck from the pool to the end', () => {
  const ctx: ICtx = { cards: CARDS, rules: RULES, recordFrames: false };
  const others = pool.filter((c) => !c.token && c.type !== 'resource');
  for (let seed = 1; seed <= 150; seed++) {
    const rng = { rng: seed };
    const random = (): IDeckEntry[] => [
      { cardId: VEIO, count: 16 },
      ...shuffle(rng, [...others])
        .slice(0, 24)
        .map((c) => ({ cardId: c.id, count: 1 })),
    ];
    const decks = { p1: random(), p2: random() };
    assert.ok(validateDeck(decks.p1, CTX).playable);
    let { state } = createMatch(ctx, { seed, deck: DECK, decks });
    let actions = 0;
    while (state.awaiting.kind !== 'over') {
      assert.ok(++actions < 2000, `seed ${seed} does not end`);
      const player = state.awaiting.player;
      assert.ok(PLAYERS.includes(player));
      const action = chooseAction(ctx, viewFor(state, player));
      assert.ok(action, `seed ${seed}: no action`);
      const result = applyAction(ctx, state, action);
      assert.ok(result.ok, `seed ${seed}: ${!result.ok && result.reason}`);
      state = result.state;
    }
  }
});
