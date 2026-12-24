import assert from 'node:assert/strict';
import { CARDS, DECK } from '../lib/cardGame/cards/placeholder';
import { BASE_CARDS } from '../lib/cardGame/cards/base';
import { GENERATED_CARDS } from '../lib/cardGame/cards/generated';
import { validateCards } from '../lib/cardGame/cards/validate';
import { RULES } from '../lib/cardGame/rules';
import type { ICardDef } from '../lib/cardGame/types';

const test = (name: string, fn: () => void) => {
  fn();
  console.log(`ok - ${name}`);
};

test('placeholder data is valid', () => {
  assert.deepEqual(validateCards(CARDS, DECK, RULES), []);
});

test('unique ids, 40 cards with 16/18/6', () => {
  assert.equal(new Set(DECK.map((e) => e.cardId)).size, DECK.length);
  const count = (type: ICardDef['type']) =>
    DECK.filter((e) => CARDS[e.cardId].type === type).reduce(
      (sum, e) => sum + e.count,
      0
    );
  assert.deepEqual(
    [count('resource'), count('creature'), count('spell')],
    [16, 18, 6]
  );
});

test('every non-token card with art has a slug or a glyph', () => {
  Object.values(CARDS).forEach((card) => assert.ok(card.art, card.id));
});

const pool = Object.values(CARDS).filter((card) => !card.token);
const ofType = (type: ICardDef['type']) =>
  pool.filter((card) => card.type === type);

test('one creature per bestiary monster and as many spells', () => {
  assert.equal(ofType('creature').length, 243);
  assert.equal(ofType('spell').length, 243);
  const ids = [...BASE_CARDS, ...GENERATED_CARDS].map((card) => card.id);
  assert.equal(new Set(ids).size, ids.length, 'repeated id');
  // The Goblin token shares its name with the Goblin of the bestiary.
  const names = ids
    .filter((id) => !CARDS[id].token)
    .map((id) => CARDS[id].name.toLowerCase());
  assert.equal(new Set(names).size, names.length, 'repeated name');
  const slugs = ofType('creature').map((card) =>
    card.art && 'monsterSlug' in card.art ? card.art.monsterSlug : ''
  );
  assert.equal(new Set(slugs).size, slugs.length, 'monster used twice');
});

test('cheap cards are plenty and power follows cost', () => {
  const at = (cost: number) =>
    ofType('creature').filter((card) => card.cost.generic === cost);
  const cheap = ofType('creature').filter((c) => c.cost.generic! <= 3);
  assert.ok(cheap.length >= ofType('creature').length / 2);
  let previous = 0;
  for (let cost = 1; cost <= 7; cost++) {
    const group = at(cost);
    assert.ok(group.length, `no creature of cost ${cost}`);
    const average =
      group.reduce((sum, c) => sum + c.attack! + c.health!, 0) / group.length;
    assert.ok(average > previous, `cost ${cost} is not stronger`);
    previous = average;
  }
  ofType('spell').forEach((card) =>
    assert.ok(card.cost.generic! >= 1 && card.cost.generic! <= 6, card.id)
  );
});

test('invalid data is reported', () => {
  const bad = (card: Partial<ICardDef>) => {
    const base: ICardDef = {
      id: 'x',
      name: 'X',
      type: 'creature',
      cost: { generic: 1 },
      attack: 1,
      health: 1,
    };
    return validateCards({ ...CARDS, x: { ...base, ...card } }, DECK, RULES);
  };
  const trigger = (target: 'chosenAny' | 'you') =>
    bad({
      triggers: [
        { on: 'enter', effects: [{ kind: 'damage', amount: 1, target }] },
      ],
    });
  assert.deepEqual(trigger('you'), []);
  assert.ok(trigger('chosenAny').length);
  assert.ok(bad({ id: 'y' }).length);
  assert.ok(bad({ health: 0 }).length);
  assert.ok(
    bad({ onCast: [{ kind: 'draw', amount: 1, target: 'chosenAny' }] }).length
  );
  assert.ok(
    bad({ onCast: [{ kind: 'summon', cardId: 'nope', amount: 1 }] }).length
  );
  assert.ok(
    bad({
      onCast: [
        { kind: 'destroy', target: 'chosenCreature' },
        { kind: 'damage', amount: 1, target: 'chosenAny' },
      ],
    }).length
  );
  assert.ok(bad({ type: 'spell' }).length);
  assert.ok(validateCards(CARDS, DECK.slice(1), RULES).length);
  assert.ok(
    validateCards(
      CARDS,
      [...DECK.slice(1), { cardId: 'goblin-token', count: 16 }],
      RULES
    ).length
  );
});
