/**
 * Deific Order and Domains (classes 2.0), over the real Cleric document and a
 * made-up Pantheon. No database: `npx tsx __tests__/devotionRules.test.ts`
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildClassDoc, type IClassOverlay } from '../lib/classDoc';
import {
  archetypeEligibility,
  dueChoices,
  pickChoice,
  pickTechnique,
  techniqueCatalog,
  validateSheet,
  type IClassSheet,
} from '../lib/classRules';
import { isOnClassList, whyNotLearn } from '../lib/classRules/casting';
import { staffChoices } from '../lib/classRules/choices';
import { weaponMatches } from '../lib/classRules/proficiencies';
import { buildKitNotes } from '../lib/classRules/sheetNotes';
import { buildKitSheet } from '../lib/classRules/sheetView';
import { kitRows } from '../components/PlayerSheet/CreationView/kit';
import { usableKitPicks } from '../lib/creationKit';
import type { IKitPlanChoice } from '../lib/levelUp';
import { dropUnoffered, narrowChoice } from '../lib/kitDraft';
import {
  buildDevotion,
  grantedSpellsOf,
  isPrincipalFaith,
  withDevotionOptions,
  withPrincipalFaith,
  type IDevotionCatalog,
  type IDevotionData,
} from '../lib/pantheon/devotionRules';

const dir = path.join(__dirname, '..', 'novas-classes');
const overlay = JSON.parse(
  fs.readFileSync(path.join(dir, 'clerigo.overlay.json'), 'utf8')
) as IClassOverlay;
const built = buildClassDoc(
  fs.readFileSync(path.join(dir, overlay.document!), 'utf8'),
  overlay
);
const stored = { ...built.kit!, status: 'published' as const };

const deity = (
  slug: string,
  name: string,
  domains: string[],
  favoriteWeapons: string[]
) => ({
  slug,
  name,
  domains: domains.map((d) => ({ label: d, slug: d })),
  favoriteWeapons,
});
const catalog: IDevotionCatalog = {
  deities: [
    deity('zz-luz', 'Luz', ['bem', 'cura', 'sol'], ['Maça']),
    deity('zz-noite', 'Noite', ['morte', 'mal', 'bem'], ['Foice', 'Adaga']),
    deity('zz-sem-ordem', 'Sem Ordem', ['caos'], ['Arco']),
  ],
  orders: [
    {
      deitySlug: 'zz-luz',
      classSlug: 'clerigo',
      name: 'Ordem da Luz',
      affinity: 'sagrada',
    },
    {
      deitySlug: 'zz-noite',
      classSlug: 'clerigo',
      name: 'Ordem da Noite',
      affinity: 'sombria',
    },
  ],
  domains: ['bem', 'cura', 'sol', 'morte', 'mal', 'caos'].map((slug) => ({
    slug,
    name: slug.toUpperCase(),
  })),
};
const kit = withDevotionOptions(stored, catalog);

const sheetAt = (
  level: number,
  choices: [string, string][] = [],
  techniques: IClassSheet['techniques'] = []
): IClassSheet => ({
  level,
  race: { race: 'humano' },
  techniques,
  choices: choices.map(([setId, optionId]) => ({ setId, optionId })),
});
const LIGHT: [string, string] = ['ordem-deifica', 'zz-luz'];
const NIGHT: [string, string] = ['ordem-deifica', 'zz-noite'];
const dom = (id: string): [string, string] => ['dominios-divinos', id];
const pendingSets = (sheet: IClassSheet) =>
  dueChoices(kit, sheet)
    .filter((c) => c.missing)
    .map((c) => c.set.id)
    .filter((id) => id !== 'aprendizado-do-acolito');

// Without an Order nothing else is asked.
assert.deepEqual(pendingSets(sheetAt(1)), ['ordem-deifica']);
assert.deepEqual(pendingSets(sheetAt(1, [LIGHT])), ['dominios-divinos']);
// Two weapons ask for one; a single weapon asks nothing.
assert.deepEqual(pendingSets(sheetAt(1, [NIGHT])), [
  'dominios-divinos',
  'arma-predileta',
]);

// Two distinct domains, both of the deity.
const first = pickChoice(kit, sheetAt(1, [LIGHT]), 'dominios-divinos', 'cura');
assert.ok(first.ok);
const repeated = pickChoice(kit, first.sheet, 'dominios-divinos', 'cura');
assert.ok(!repeated.ok);
const foreign = pickChoice(kit, first.sheet, 'dominios-divinos', 'morte');
assert.ok(!foreign.ok);
assert.match(foreign.errors[0], /Não é oferecido por Luz/);
assert.match(
  validateSheet(kit, sheetAt(1, [LIGHT, dom('morte')])).join(),
  /Não é oferecido por Luz/
);

// The third domain only with the technique, distinct from the first two.
const full = sheetAt(7, [LIGHT, dom('bem'), dom('cura')]);
assert.ok(!pickChoice(kit, full, 'dominios-divinos', 'sol').ok);
const take = (sheet: IClassSheet, option: string) =>
  pickTechnique(kit, sheet, {
    slotLevel: 7,
    powerId: 'dominio-adicional',
    option,
  });
assert.ok(take(full, 'sol').ok);
assert.ok(!take(full, 'cura').ok);
assert.ok(!take(full, 'morte').ok);
assert.ok(!take(sheetAt(7), 'sol').ok);

// Guarda Negro asks for a Shadow Order.
const guard = kit.archetypes.find((a) => a.id === 'guarda-negro')!;
assert.ok(archetypeEligibility(kit, sheetAt(3, [NIGHT]), guard).eligible);
assert.deepEqual(
  archetypeEligibility(kit, sheetAt(3, [LIGHT]), guard).reasons,
  ['Requer Ordem de afinidade Sombria.']
);
assert.ok(
  !archetypeEligibility(
    stored,
    sheetAt(3, [NIGHT]),
    stored.archetypes.find((a) => a.id === 'guarda-negro')!
  ).eligible,
  'without the catalog it stays locked'
);

// Powers at 1, 8 and 9; Channel Energy from 2; Aspect at 19.
const data: IDevotionData = {
  catalog,
  order: {
    levelOneAbility: { name: 'Clarão', text: 'Texto.' },
    aspects: [{ kind: 'amparo', name: 'Aspecto do Amparo', text: 'Texto.' }],
  },
  domains: ['bem', 'cura', 'sol'].map((slug) => ({
    slug,
    powers: [
      { level: 1, name: `${slug}-1`, text: 'Texto.' },
      { level: 9, name: `${slug}-9`, text: 'Texto.' },
    ],
  })),
};
const held = (level: number) =>
  buildDevotion(
    kit,
    sheetAt(level, [LIGHT, dom('bem'), dom('cura')]),
    data,
    3
  )!;
const earned = (level: number) =>
  held(level).domains.flatMap((d) =>
    d.powers.filter((p) => p.earned).map((p) => p.name)
  );
assert.deepEqual(earned(1), ['bem-1', 'cura-1']);
assert.deepEqual(earned(8), ['bem-1', 'cura-1']);
assert.deepEqual(earned(9), ['bem-1', 'bem-9', 'cura-1', 'cura-9']);
assert.equal(held(1).channel, undefined);
assert.equal(held(2).channel?.value, '1d6 + 3');
assert.equal(held(17).channel?.value, '5d6 + 3');
assert.equal(held(18).aspect, undefined);
assert.equal(held(19).aspect?.name, 'Aspecto do Amparo');
assert.equal(held(1).weapon, 'Maça');

// The favorite weapon is a descriptive proficiency line.
const view = buildKitSheet(
  {
    level: 1,
    classPicks: { choices: sheetAt(1, [LIGHT]).choices },
  },
  { edition: 2, kit },
  undefined,
  data
)!;
assert.ok(
  view.proficiencies?.some((p) => p.list?.label === 'Maça (arma predileta)')
);

// Adoration without an Order grants nothing.
const adoring = { level: 20, deity: 'Luz', classPicks: {} };
const plain = buildKitSheet(adoring, { edition: 2, kit }, undefined, data)!;
assert.equal(plain.devotion, undefined);
assert.ok(
  !plain.proficiencies?.some((p) => p.list?.label.endsWith('(arma predileta)'))
);

// Changing the Order at creation drops what it does not offer.
assert.deepEqual(
  usableKitPicks(kit, {
    choices: sheetAt(1, [
      LIGHT,
      dom('bem'),
      dom('morte'),
      ['arma-predileta', 'foice'],
    ]).choices,
  }).choices,
  sheetAt(1, [LIGHT, dom('bem')]).choices
);

// On screen the domains follow the Order drafted; only the staff sees others.
const waiting = dueChoices(kit, sheetAt(1), true).find(
  (c) => c.set.id === 'dominios-divinos'
)!;
const choice = {
  setId: waiting.set.id,
  name: waiting.set.name,
  due: waiting.due,
  missing: waiting.missing,
  chosen: waiting.chosen,
  options: waiting.options,
  within: waiting.within,
  freeText: false,
};
assert.equal(narrowChoice(choice, {}).waiting, 'Ordem Deífica');
const drafted = { 'ordem-deifica': ['zz-luz'] };
assert.deepEqual(
  narrowChoice(choice, drafted).options.map((o) => o.id),
  ['bem', 'cura', 'sol']
);
const staffView = narrowChoice(choice, drafted, true).options;
assert.equal(staffView.length, 5);
assert.equal(staffView.filter((o) => o.locked).length, 2);

// The Order and two domains close every devotion pending.
assert.deepEqual(pendingSets(sheetAt(1, [LIGHT, dom('bem'), dom('cura')])), []);

// The staff picks the Order and what is within it in one edit.
const staffSets = (sheet: IClassSheet) =>
  staffChoices(kit, sheet).map(
    ({ set, due, chosen, options, within }): IKitPlanChoice => ({
      setId: set.id,
      name: set.name,
      due,
      missing: due,
      chosen,
      options,
      freeText: false,
      within,
    })
  );
for (const sheet of [sheetAt(1), sheetAt(1, [LIGHT])]) {
  const listed = staffSets(sheet);
  for (const id of ['dominios-divinos', 'arma-predileta']) {
    const set = listed.find((c) => c.setId === id)!;
    assert.ok(
      narrowChoice(set, { 'ordem-deifica': ['zz-noite'] }, true).missing
    );
  }
}
const levelSets = buildKitSheet(
  { level: 1, classPicks: {} },
  { edition: 2, kit },
  undefined,
  data
)!.levelSets!;
assert.deepEqual(
  levelSets.find((s) => s.id === 'arma-predileta')?.within?.offering,
  ['zz-noite']
);
assert.ok(levelSets.some((s) => s.id === 'dominios-divinos'));

// Another Order drops what it does not offer, the third domain included.
const night = sheetAt(
  7,
  [NIGHT, dom('bem'), dom('morte'), ['arma-predileta', 'foice']],
  [
    {
      slotLevel: 7,
      powerId: 'dominio-adicional',
      option: 'mal',
      acquiredAtLevel: 7,
    },
  ]
);
const bySlot = {
  7: techniqueCatalog(kit, night, 7).map(({ power, ...state }) => ({
    ...state,
    powerId: power.id,
  })),
};
const swap = (to?: string) =>
  dropUnoffered('ordem-deifica', to, staffSets(night), bySlot, night);
const toLight = swap('zz-luz');
assert.deepEqual(toLight.choices, sheetAt(7, [NIGHT, dom('bem')]).choices);
assert.deepEqual(toLight.techniques, []);
assert.deepEqual(
  toLight.dropped.map((d) => d.id),
  ['morte', 'foice', 'mal']
);
assert.deepEqual(swap('zz-noite').dropped, []);
assert.equal(swap().choices.length, 1);

// A domain kept outside the Order is shown, and the staff is told.
const outsideSheet = sheetAt(1, [LIGHT, dom('bem'), dom('morte')]);
const staffFlags = buildKitNotes(kit, outsideSheet, true).staff!.flags.join();
assert.match(staffFlags, /Domínios Divinos: MORTE\. Não é oferecido por Luz/);
assert.doesNotMatch(staffFlags, /BEM/);
assert.ok(
  buildDevotion(kit, outsideSheet, data)!.domains.some(
    (d) => d.slug === 'morte'
  )
);

// The review asks nothing of a single favorite weapon.
const reviewView = {
  choices: staffChoices(kit, sheetAt(1)).map(
    ({ set, due, options, within }) => ({
      setId: set.id,
      name: set.name,
      due,
      options,
      freeText: false,
      within,
    })
  ),
  savingThrows: { fixed: [], choose: [] },
  equipment: { grants: [], extras: [], extraChoices: [] },
} as unknown as Parameters<typeof kitRows>[0];
const asksWeapon = (order: string) =>
  kitRows(reviewView, {
    choices: [{ setId: 'ordem-deifica', optionId: order }],
  }).some((r) => r.label === 'Arma predileta');
assert.ok(!asksWeapon('zz-luz'));
assert.ok(asksWeapon('zz-noite'));

// Narrator rulings survive a re-import.
assert.deepEqual(built.kit!.roles, ['Suporte', 'Controle', 'DPS']);
for (const { ref, text } of overlay.addenda!) {
  assert.ok(
    built.kit!.powers.find((p) => p.ref === ref)!.description.endsWith(text),
    ref
  );
}

// ── Spells the Order and Domains authorize ──
const authorizing: IDevotionData = {
  catalog,
  order: {
    aspects: [],
    grantedSpells: [
      { name: 'A', level: 1, spellSlug: 'zz-a' },
      { name: 'C', level: 3, spellSlug: 'zz-c' },
      { name: 'Sem registro', level: 1 },
    ],
  },
  domains: [
    {
      slug: 'bem',
      grantedSpells: [{ name: 'A', level: 1, spellSlug: 'zz-a' }],
    },
  ],
};
const faithful = sheetAt(1, [
  ['ordem-deifica', 'zz-luz'],
  ['dominios-divinos', 'bem'],
]);
const granted = grantedSpellsOf(kit, faithful, authorizing)!;
assert.deepEqual(granted, {
  'zz-a': ['Ordem de Luz', 'Domínio do BEM'],
  'zz-c': ['Ordem de Luz'],
});
// Adoration, or a Domain without an Order, authorizes nothing.
assert.equal(grantedSpellsOf(kit, sheetAt(1), authorizing), undefined);
assert.equal(
  grantedSpellsOf(kit, sheetAt(1, [['dominios-divinos', 'bem']]), authorizing),
  undefined
);
assert.equal(
  grantedSpellsOf(kit, faithful, { ...authorizing, order: null }),
  undefined
);

const limits = {
  level: 1,
  opensAt: [1, 1, 4, 7],
  classId: 'clerigo-id',
  granted,
  budget: { cantrips: 1, spells: 1, total: 2 },
};
const authorized = { slug: 'zz-a', circle: 1, classIds: [] };
assert.equal(whyNotLearn(authorized, limits), '');
// Authorization opens no circle and gives no room.
assert.match(
  whyNotLearn({ slug: 'zz-c', circle: 3, classIds: [] }, limits),
  /3º círculo abre no nível 7/
);
assert.match(whyNotLearn(authorized, { ...limits, held: [1] }), /Limite/);
assert.match(
  whyNotLearn({ slug: 'zz-b', circle: 1, classIds: [] }, limits),
  /lista da classe/
);
assert.ok(!isOnClassList({ slug: 'constructor' }, limits));
// A class without grants is judged by its own list alone.
assert.ok(!isOnClassList(authorized, { classId: 'outra' }));
assert.ok(isOnClassList({ classIds: ['outra'] }, { classId: 'outra' }));

assert.ok(isPrincipalFaith('Luz, Noite', 'Luz'));
assert.ok(!isPrincipalFaith('Noite, Luz', 'Luz'));
assert.equal(withPrincipalFaith('Noite, Luz', 'Luz'), 'Luz, Noite');
assert.equal(withPrincipalFaith(undefined, 'Luz'), 'Luz');

// One-handed melee: versatile yes; two hands, ranged and exotic no.
const clauses = kit.combat!.weaponProficiency!.clauses;
const covers = (training: string, twoHanded = false, category = 'espadas') =>
  weaponMatches(
    { categories: [], clauses },
    {
      name: 'zz',
      categoryKey: category,
      twoHanded,
      properties: ['Versátil (1d10)'],
      extra: { categoria: training },
    }
  );
assert.ok(covers('Marcial'));
assert.ok(covers('Simples', true));
assert.ok(!covers('Marcial', true));
assert.ok(!covers('Exótica'));
assert.ok(!covers('Marcial', false, 'arcos'));

console.log('devotionRules: ok');
