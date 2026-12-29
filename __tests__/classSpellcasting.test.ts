/** Casting and Mana granted by a class 2.0 itself (Mago Branco). */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IClassKit, IKitCastingRule } from '../db/classes/classKit.d';
import {
  castingRuleOf,
  knownBudget,
  opensAt,
  whyNotLearn,
} from '../lib/classRules/casting';
import { manaRuleOf } from '../lib/classRules/hp';
import { theoreticalMana, type IKitState } from '../lib/levelUpKit';
import {
  castingLimitsOf,
  outsideAdditions,
} from '../services/kitSpells.service';

const RULE: IKitCastingRule = {
  attribute: 'wis',
  circles: [
    { fromLevel: 1, maxCircle: 1 },
    { fromLevel: 3, maxCircle: 2 },
  ],
  list: 'class',
  known: { cantrips: 4, spells: 3, perLevel: 2 },
};
const KIT = {
  archetypes: [{ id: 'linker', status: 'published' }],
  casting: RULE,
  energy: [{ pool: 'mana', die: 'd12', attribute: 'wis', fromLevel: 1 }],
} as unknown as IClassKit;

const CLASS = 'c1';
const spell = (id: string, circle: number, classIds = [CLASS]) => ({
  _id: id,
  name: id,
  circle,
  classIds,
});
const limits = (level: number, wis: number) =>
  castingLimitsOf(RULE, {
    level,
    classId: CLASS,
    playerStats: { wis: { total: wis } },
  });

test('the class casting and reserve apply with or without an archetype', () => {
  for (const slug of [undefined, 'linker']) {
    assert.equal(castingRuleOf(KIT, slug), RULE);
    assert.deepEqual(manaRuleOf(KIT, slug), {
      die: 12,
      attribute: 'wis',
      fromLevel: 1,
    });
  }
  assert.deepEqual(opensAt(RULE), [1, 1, 3]);
});

test('known spells: 4 + (3 + mod, min 1) at level 1, then 2 per level', () => {
  assert.deepEqual(knownBudget(RULE, 1, 3), {
    cantrips: 4,
    spells: 6,
    total: 10,
  });
  assert.equal(knownBudget(RULE, 1, -4)?.spells, 1);
  assert.equal(knownBudget(RULE, 5, 3)?.total, 18);
});

test('refusals: outside the list, closed circle, no room', () => {
  const at1 = limits(1, 10);
  assert.match(whyNotLearn(spell('x', 1, ['other']), at1), /lista da classe/);
  assert.match(whyNotLearn(spell('x', 2), at1), /nível 3/);
  assert.equal(whyNotLearn(spell('x', 0), at1), '');
  assert.match(
    whyNotLearn(spell('x', 0), { ...at1, held: [0, 0, 0, 0] }),
    /truques/
  );
  assert.match(
    whyNotLearn(spell('x', 1), { ...at1, held: [1, 1, 1] }),
    /1º círculo ou acima/
  );
  assert.match(
    whyNotLearn(spell('x', 1), { ...at1, held: [0, 0, 0, 0, 1, 1, 1] }),
    /conhecidas/
  );
});

test('a level 1 pick past the repertoire is named', () => {
  const catalog = ['a', 'b', 'c', 'd'].map((id) => spell(id, 1));
  const names = outsideAdditions(
    {},
    { spellRefs: catalog.map((s) => ({ spellId: s._id, prepared: true })) },
    catalog,
    limits(1, 10)
  );
  assert.deepEqual(names, ['d']);
});

test('class Mana: 12 + SAB at level 1, then the roll or 6 + SAB', () => {
  const state = (level: number, locks: unknown[] = []) =>
    ({
      level,
      archetypeSlug: null,
      stats: { wis: { total: 16 } },
      locks,
    }) as unknown as IKitState;
  assert.equal(theoreticalMana(KIT, state(1)), 15);
  assert.equal(theoreticalMana(KIT, state(3)), 33);
  const rolled = {
    level: 2,
    status: 'sealed',
    mana: { mode: 'roll', base: 11, die: 12 },
  };
  assert.equal(theoreticalMana(KIT, state(2, [rolled])), 29);
});
