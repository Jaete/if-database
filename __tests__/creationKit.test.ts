/**
 * Creation of a class 2.0: level 1 rules and the service over fake models. No
 * database. `npx tsx __tests__/creationKit.test.ts`
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import CharacterClassModel from '../db/classes/classes';
import ItemCategoryModel from '../db/itemCategories/itemCategories';
import ItemModel from '../db/items/items';
import PlayerModel from '../db/players/players';
import RaceModel from '../db/races/races';
import SpellModel from '../db/spells/spells';
import SheetAuditModel from '../db/sheetAudit/sheetAudits';
import CreationRollModel from '../db/playerProgress/creationRolls';
import TalentModel from '../db/talents/talents';
import { buildClassDoc, type IClassOverlay } from '../lib/classDoc';
import {
  applyStartingKit,
  backpackWith,
  excludedOptions,
  usableKitPicks,
  grantOptions,
  kitCreationIssues,
  mergeKitDraft,
  startingExtras,
  type IKitDraftContext,
  type IKitItem,
} from '../lib/creationKit';
import { withWeaponFamilies } from '../lib/levelUpKit';
import { readerView } from '../lib/classRules/readerView';
import type { IItemSnapshot } from '../lib/sheetItems';
import { getCreation, saveDraft } from '../services/creation.service';

const DOCS = path.join(__dirname, '..', 'novas-classes');
const overlay = JSON.parse(
  fs.readFileSync(path.join(DOCS, 'guerreiro.overlay.json'), 'utf8')
) as IClassOverlay;
const built = buildClassDoc(
  fs.readFileSync(path.join(DOCS, overlay.document!), 'utf8'),
  overlay
);
const kit = built.kit!;

const item = (
  n: number,
  name: string,
  kind: string,
  category: string,
  extra: Partial<IKitItem> = {}
): IKitItem => ({
  itemId: String(n).repeat(24),
  name,
  kind,
  category,
  categoryName: category,
  tier: 'F',
  twoHanded: false,
  icon: null,
  training: kind === 'weapon' ? 'Marcial' : null,
  ...extra,
});
const items = [
  item(1, 'Espada Longa', 'weapon', 'espadas'),
  item(2, 'Montante', 'weapon', 'espadas', { twoHanded: true }),
  item(3, 'Escudo Redondo', 'shield', 'escudos'),
  item(4, 'Escudo Torre', 'shield', 'escudos'),
  item(5, 'Brigantina', 'armor', 'armaduras-medias'),
  item(6, 'Capa de Viagem', 'armor', 'capas-e-mantos'),
  item(7, 'Espada Rara', 'weapon', 'espadas', { tier: 'E' }),
];
const [sword, great, shield, tower, mail] = items;
const slotsOf: Record<string, string[]> = {
  weapon: ['hand', 'offhand'],
  shield: ['offhand'],
  armor: ['torso'],
};
const snapshots = new Map(
  items.map((i) => [
    i.itemId,
    {
      name: i.name,
      kind: i.kind,
      slots: slotsOf[i.kind],
      twoHanded: i.twoHanded,
      properties: [],
    } as unknown as IItemSnapshot,
  ])
);

const families = withWeaponFamilies(kit, ['Arcos', 'Espadas']);
const view = readerView(families);
const powers = [...view.techniques, ...view.abilities];
const ctx: IKitDraftContext = {
  kit: families,
  race: { race: 'humanos' },
  visible: {
    powers: new Set(powers.map((p) => p.id)),
    archetypes: new Set(),
  },
  items,
  isStaff: false,
};
const general = families.powers.filter(
  (p) => p.origin === 'general' && !p.requires?.length && !p.repeatable
);
const plain = general.filter(
  (p) => !families.choiceSets.some((s) => s.powerId === p.id)
);

let passed = 0;
const tests: [string, () => unknown][] = [];
const test = (name: string, fn: () => unknown) => tests.push([name, fn]);

test('the Guerreiro document gives the level 1 sheet', () => {
  assert.deepEqual(
    built.issues.filter((i) => i.level === 'error'),
    []
  );
  assert.deepEqual(kit.creation?.savingThrows, {
    fixed: ['con'],
    choose: ['str', 'cha'],
  });
  assert.equal(kit.creation?.skills.count, 3);
  assert.equal(kit.creation?.skills.list.length, 8);
  assert.equal(kit.creation?.gil, 250);
});

test('an overlay quote that is not in the document is refused', () => {
  const bad = structuredClone(overlay);
  bad.creation!.gil.quote = '300 Gil';
  const result = buildClassDoc(
    fs.readFileSync(path.join(DOCS, overlay.document!), 'utf8'),
    bad
  );
  assert.ok(result.issues.some((i) => i.level === 'error'));
  assert.equal(result.kit?.creation, undefined);
});

test('starting options: rank, category and the tower shield', () => {
  const [main, secondary, armor] = kit.creation!.equipment.grants;
  const names = (list: IKitItem[]) => list.map((i) => i.name);
  assert.deepEqual(names(grantOptions(main, items)), [
    'Espada Longa',
    'Montante',
  ]);
  assert.ok(!names(grantOptions(secondary, items)).includes(tower.name));
  assert.deepEqual(names(grantOptions(armor, items)), ['Brigantina']);
});

const full = () =>
  mergeKitDraft(
    ctx,
    {},
    {
      saveChoice: 'str',
      techniques: plain.slice(0, 2).map((p) => ({ powerId: p.id })),
      choices: [{ setId: 'familias-de-armas', optionId: 'Espadas' }],
      equipment: {
        main: sword.itemId,
        secondary: shield.itemId,
        armor: mail.itemId,
      },
    }
  );

test('a complete draft has nothing missing', () => {
  assert.deepEqual(kitCreationIssues(families, ctx.race, full(), items), []);
  const empty = kitCreationIssues(families, ctx.race, undefined, items);
  assert.equal(empty.filter((i) => i.kind === 'required').length, 6);
});

test('what the class rules out is offered locked, with the reason', () => {
  const [, secondary] = kit.creation!.equipment.grants;
  const out = excludedOptions(secondary, items, 'Guerreiro');
  assert.deepEqual(
    out.map((i) => i.name),
    [tower.name]
  );
  assert.match(out[0].reason, /^Guerreiro não usa /);
});

test('picks the class dropped do not block the next save', () => {
  const [a, b] = plain;
  const stored = {
    techniques: [{ powerId: 'sumiu' }, { powerId: a.id }],
    choices: [
      { setId: 'sumiu', optionId: 'x' },
      { setId: 'familias-de-armas', optionId: 'Removida' },
    ],
  };
  assert.deepEqual(usableKitPicks(families, stored), {
    techniques: [{ powerId: a.id }],
    choices: [],
  });
  const next = mergeKitDraft(ctx, stored, {
    choices: [{ setId: 'familias-de-armas', optionId: 'Espadas' }],
  });
  assert.deepEqual(next.techniques, [{ powerId: a.id }]);
  assert.deepEqual(next.choices, [
    { setId: 'familias-de-armas', optionId: 'Espadas' },
  ]);
  assert.ok(b);
});

test('a technique that became reserved counts as not chosen', () => {
  const picks = full();
  const reserved = structuredClone(families);
  const [first] = picks.techniques!;
  reserved.powers.find((p) => p.id === first.powerId)!.status = 'reserved';
  const open = (k: typeof families) =>
    kitCreationIssues(k, ctx.race, picks, items).filter(
      (i) => i.part === 'tecnicas'
    ).length;
  assert.equal(open(families), 0);
  assert.equal(open(reserved), 1);
  assert.ok(
    !usableKitPicks(reserved, picks).techniques!.some(
      (t) => t.powerId === first.powerId
    )
  );
});

test('the server refuses what the class does not offer', () => {
  const no = (incoming: unknown) =>
    assert.throws(() => mergeKitDraft(ctx, {}, incoming));
  no({ saveChoice: 'int' });
  no({ techniques: plain.slice(0, 3).map((p) => ({ powerId: p.id })) });
  no({ techniques: [{ powerId: 'nada' }] });
  no({ techniques: [{ powerId: plain[0].id }, { powerId: plain[0].id }] });
  no({ choices: [{ setId: 'familias-de-armas', optionId: 'Munições' }] });
  no({ equipment: { main: items[6].itemId } });
  no({ equipment: { secondary: tower.itemId } });
  no({ equipment: { head: sword.itemId } });
});

const EXTRA = {
  id: 'kit',
  label: 'Kit inicial',
  options: ['Kit de aventureiro', 'Kit de ladrão'],
};
/** The kit with an extra the player picks, as Espadachim and Monge have. */
const withChoice = (base: typeof families) => {
  const next = structuredClone(base);
  next.creation!.equipment.extras = ['Vestimentas'];
  next.creation!.equipment.extraChoices = [EXTRA];
  return next;
};

test('extra choice: validated, required and dropped with its option', () => {
  const choosing = withChoice(families);
  const own = { ...ctx, kit: choosing };
  const missing = (picks: Parameters<typeof kitCreationIssues>[2]) =>
    kitCreationIssues(choosing, ctx.race, picks, items).filter((i) =>
      i.message.includes('Kit inicial')
    ).length;
  assert.equal(missing(full()), 1);
  const chosen = mergeKitDraft(own, full(), {
    extraChoices: { kit: 'Kit de ladrão' },
  });
  assert.deepEqual(chosen.extraChoices, { kit: 'Kit de ladrão' });
  assert.equal(missing(chosen), 0);
  assert.deepEqual(
    mergeKitDraft(own, chosen, { extraChoices: { kit: '' } }).extraChoices,
    {}
  );
  for (const bad of [{ kit: 'Kit Eremita' }, { outro: 'Kit de ladrão' }, 3]) {
    assert.throws(() => mergeKitDraft(own, {}, { extraChoices: bad }));
  }
  assert.deepEqual(startingExtras(choosing.creation, chosen), [
    'Vestimentas',
    'Kit de ladrão',
  ]);
  // The class stopped offering it: as if never chosen.
  const stale = { extraChoices: { kit: 'Kit Eremita' } };
  assert.deepEqual(usableKitPicks(choosing, stale), { extraChoices: {} });
  assert.equal(missing(stale), 1);
  assert.deepEqual(startingExtras(choosing.creation, stale), ['Vestimentas']);
  assert.deepEqual(usableKitPicks(families, chosen).extraChoices, {});
  assert.deepEqual(usableKitPicks(families, full()), full());
});

test('Espadachim and Monge offer their starting kit as a choice', () => {
  const choiceOf = (slug: string) => {
    const read = (file: string) =>
      fs.readFileSync(path.join(DOCS, file), 'utf8');
    const own = JSON.parse(read(`${slug}.overlay.json`)) as IClassOverlay;
    const out = buildClassDoc(read(own.document!), own);
    assert.deepEqual(
      out.issues.filter((i) => i.level === 'error'),
      []
    );
    const { extras, extraChoices } = out.kit!.creation!.equipment;
    return [extras, extraChoices!.map((c) => c.options)];
  };
  assert.deepEqual(choiceOf('espadachim'), [
    ['Vestimentas'],
    [['Kit de aventureiro', 'Kit de ladrão']],
  ]);
  assert.deepEqual(choiceOf('monge'), [
    [],
    [['Kit de Aventureiro', 'Kit Eremita']],
  ]);
  const bad = structuredClone(overlay);
  bad.creation!.equipment.extraChoices = [
    { id: 'kit', label: 'Kit', options: ['Kit inventado', 'Outro'] },
  ];
  const refused = buildClassDoc(
    fs.readFileSync(path.join(DOCS, overlay.document!), 'utf8'),
    bad
  );
  assert.ok(refused.issues.some((i) => /Kit inventado/.test(i.message)));
});

const grants = kit.creation!.equipment.grants;
const want = (...list: [number, IKitItem][]) =>
  list.map(([g, i]) => ({ grant: grants[g], itemId: i.itemId }));

test('equipment: applied, swapped and taken back', () => {
  const first = applyStartingKit(
    {},
    undefined,
    want([0, sword], [1, shield], [2, mail]),
    snapshots
  );
  assert.deepEqual(
    first.items.map((i) => i.at),
    ['hand', 'offhand', 'torso']
  );
  const record = { items: first.items, extras: [] };
  const next = applyStartingKit(
    first.equipment,
    record,
    want([0, great], [1, shield]),
    snapshots
  );
  assert.deepEqual(
    next.items.map((i) => i.at),
    ['hand', 'inventory']
  );
  assert.equal(next.equipment.offhand, undefined);
  assert.equal(next.equipment.torso, undefined);
  const gone = applyStartingKit(
    next.equipment,
    { items: next.items, extras: [] },
    [],
    snapshots
  );
  assert.equal(gone.equipment.hand, undefined);
  assert.deepEqual(gone.equipment.inventory, []);
});

test('equipment: a slot holding something else is left alone', () => {
  const mine = { itemId: 'f'.repeat(24), snapshot: { name: 'Herança' } };
  const out = applyStartingKit(
    { hand: mine },
    undefined,
    want([0, sword]),
    snapshots
  );
  assert.deepEqual(out.equipment.hand, mine);
  assert.equal(out.items[0].at, 'inventory');
});

test('backpack extras are added once and leave with the class', () => {
  const with1 = backpackWith('corda', [], ['Kit de aventureiro']);
  assert.deepEqual(with1, {
    text: 'Kit de aventureiro\ncorda',
    extras: ['Kit de aventureiro'],
  });
  assert.deepEqual(
    backpackWith(with1.text, with1.extras, ['Kit de aventureiro']),
    with1
  );
  assert.equal(backpackWith(with1.text, with1.extras, []).text, 'corda');
});

const record = (items_: ReturnType<typeof applyStartingKit>['items']) => ({
  items: items_,
  extras: [],
});
const all = () => want([0, sword], [1, shield], [2, mail]);

test('swapping one item leaves a refined or renamed weapon alone', () => {
  const first = applyStartingKit({}, undefined, all(), snapshots);
  const hand = {
    ...(first.equipment.hand as object),
    refine: 2,
    customName: 'Vingança',
  };
  const equipment = { ...first.equipment, hand };
  const swapped = applyStartingKit(
    equipment,
    record(first.items),
    want([0, sword], [1, shield]),
    snapshots
  );
  assert.deepEqual(swapped.equipment.hand, hand);
  assert.equal(swapped.equipment.torso, undefined);
  assert.deepEqual(swapped.equipment.inventory, []);

  // Even when its own grant changes, the changed copy stays.
  const other = applyStartingKit(
    equipment,
    record(first.items),
    want([0, great], [1, shield], [2, mail]),
    snapshots
  );
  assert.deepEqual(other.equipment.hand, hand);
  assert.equal(other.items[0].at, 'inventory');
});

test('a granted weapon moved to the inventory is not duplicated', () => {
  const first = applyStartingKit({}, undefined, all(), snapshots);
  const moved = {
    ...first.equipment,
    hand: undefined,
    inventory: [
      { itemId: sword.itemId, snapshot: snapshots.get(sword.itemId)!, qty: 1 },
    ],
  };
  const out = applyStartingKit(
    moved,
    record(first.items),
    want([0, sword], [1, shield]),
    snapshots
  );
  assert.equal(out.equipment.hand, undefined);
  assert.equal((out.equipment.inventory as { qty: number }[])[0].qty, 1);
});

test('the off hand grant steps aside for two hands and comes back', () => {
  const first = applyStartingKit({}, undefined, all(), snapshots);
  const two = applyStartingKit(
    first.equipment,
    record(first.items),
    want([0, great], [1, shield], [2, mail]),
    snapshots
  );
  assert.deepEqual(
    two.items.map((i) => i.at),
    ['hand', 'inventory', 'torso']
  );
  const one = applyStartingKit(
    two.equipment,
    record(two.items),
    all(),
    snapshots
  );
  assert.deepEqual(
    one.items.map((i) => i.at),
    ['hand', 'offhand', 'torso']
  );
  assert.deepEqual(one.equipment.inventory, []);
});

test('starting weapons are simple or martial, and no tower shield', () => {
  const [, secondary] = kit.creation!.equipment.grants;
  const list = [
    item(1, 'Funda', 'weapon', 'arremesso', { training: 'Simples' }),
    item(2, 'Chicote', 'weapon', 'chicotes', { training: 'Exótica' }),
    item(3, 'Sem dado', 'weapon', 'espadas', { training: null }),
    item(4, 'Escudo de Torre Reforçado', 'shield', 'escudos'),
    item(5, 'Escudo Redondo', 'shield', 'escudos'),
  ];
  assert.deepEqual(
    grantOptions(secondary, list).map((i) => i.name),
    ['Funda', 'Escudo Redondo']
  );
});

// ── Service over fakes ──

const CLASS_ID = 'a'.repeat(24);
const SHEET_ID = 'b'.repeat(24);
const RACE_ID = 'c'.repeat(24);

const klass = {
  _id: CLASS_ID,
  name: 'Guerreiro',
  slug: 'guerreiro',
  edition: 2,
  kit: { ...kit, status: 'published' } as typeof kit,
};
let sheet: Record<string, unknown> = {};

const query = (value: unknown) => {
  const q = {
    select: () => q,
    session: () => q,
    sort: () => q,
    lean: async () => structuredClone(value),
    then: (ok: (v: unknown) => unknown) =>
      Promise.resolve(structuredClone(value)).then(ok),
  };
  return q;
};
const fake = (model: object, method: string, fn: unknown) =>
  Object.assign(model, { [method]: fn });

/** Runs once, between a derivation's read and its write. */
let beforeDerivedWrite: (() => Promise<unknown>) | null = null;
const matches = (filter: Record<string, unknown>) =>
  [
    'classId',
    'creation.kit.equipment',
    'creation.kit.extraChoices',
    'creation.kit.granted',
  ].every((p) => {
    if (!(p in filter)) return true;
    const at = p
      .split('.')
      .reduce<unknown>(
        (o, k) => (o as Record<string, unknown> | undefined)?.[k],
        sheet
      );
    const want_ = filter[p] as { $exists?: boolean } | null;
    if (want_?.$exists === false) return at === undefined;
    return JSON.stringify(at ?? null) === JSON.stringify(want_);
  });

const assign = (path: string, value: unknown, remove = false) => {
  const keys = path.split('.');
  const last = keys.pop()!;
  let at = sheet;
  for (const key of keys) {
    at = (at[key] ??= {}) as Record<string, unknown>;
  }
  if (remove) delete at[last];
  else at[last] = structuredClone(value);
};

fake(CharacterClassModel, 'findById', (id: unknown) =>
  query(String(id) === CLASS_ID ? klass : null)
);
fake(CharacterClassModel, 'find', () => query([]));
fake(CharacterClassModel, 'findOne', () => query(null));
fake(RaceModel, 'findById', () => query({ slug: 'humanos' }));
fake(RaceModel, 'find', () => query([]));
fake(RaceModel, 'findOne', () => query(null));
fake(ItemCategoryModel, 'find', () => query([{ name: 'Espadas' }]));
fake(ItemModel, 'find', () =>
  query(
    items.map((i) => ({
      ...snapshots.get(i.itemId),
      _id: i.itemId,
      categoryId: 'd'.repeat(24),
      categoryKey: `t:${i.category}`,
      categoryName: i.category,
      tier: i.tier,
      extra: { categoria: i.training },
      effects: [],
    }))
  )
);
fake(PlayerModel, 'findById', () => query(sheet));
fake(PlayerModel, 'findOne', () => query(null));
fake(PlayerModel, 'find', () => query([]));
fake(PlayerModel, 'exists', async () => null);
fake(
  PlayerModel,
  'updateOne',
  async (
    filter: Record<string, unknown>,
    update: {
      $set?: Record<string, unknown>;
      $unset?: Record<string, unknown>;
    }
  ) => {
    if (!matches(filter)) return { matchedCount: 0 };
    const hook = beforeDerivedWrite;
    if (hook && 'creation.kit.granted' in filter) {
      beforeDerivedWrite = null;
      await hook();
      if (!matches(filter)) return { matchedCount: 0 };
    }
    const paths = [
      ...Object.keys(update.$set ?? {}),
      ...Object.keys(update.$unset ?? {}),
    ];
    // Mongo refuses a path and its parent in the same write.
    for (const p of paths) {
      assert.ok(
        !paths.some((o) => o !== p && o.startsWith(`${p}.`)),
        `conflict at ${p}`
      );
    }
    for (const [k, v] of Object.entries(update.$set ?? {})) assign(k, v);
    for (const k of Object.keys(update.$unset ?? {})) assign(k, 0, true);
    return { matchedCount: 1 };
  }
);
fake(CreationRollModel, 'findOne', () => query(null));
fake(CreationRollModel, 'find', () => query([]));
fake(CreationRollModel, 'exists', async () => null);
fake(TalentModel, 'find', () => query([]));
fake(SpellModel, 'find', () => query([]));
fake(SheetAuditModel, 'create', async () => ({}));
fake(SheetAuditModel, 'findOne', () => query(null));

const owner = {
  username: 'dona',
  forumUserId: 1,
  isOwner: true,
  isStaff: false,
} as Parameters<typeof saveDraft>[2];
const staff = { ...owner, isOwner: false, isStaff: true };

const blank = () => {
  sheet = {
    _id: SHEET_ID,
    slug: 'x',
    status: 'draft',
    level: 1,
    raceId: RACE_ID,
    equipment: { backpack: 'corda' },
  };
};
const base = { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 };

test('service: the sheet is derived from the picks', async () => {
  blank();
  await saveDraft(
    SHEET_ID,
    {
      fields: { classId: CLASS_ID },
      creation: { method: 'standardArray' },
    },
    owner
  );
  const out = await saveDraft(
    SHEET_ID,
    {
      creation: { base, kit: full() } as never,
      skills: ['Atletismo', 'Percepção', 'Intuição'],
    },
    owner
  );
  const s = sheet as Record<string, never>;
  assert.equal((s.combat as { hp: { value: number } }).hp.value, 11);
  assert.deepEqual(s.chi, { current: 9, max: 9 });
  assert.equal(s.proficiencyBonus, 2);
  const eq = s.equipment as Record<string, never>;
  assert.equal(eq.gil, 250);
  assert.equal(eq.backpack, 'Kit de aventureiro\ncorda');
  assert.equal((eq.hand as { itemId: string }).itemId, sword.itemId);
  assert.equal((eq.offhand as { itemId: string }).itemId, shield.itemId);
  const picks = s.classPicks as {
    techniques: { slotLevel: number; acquiredAtLevel: number }[];
    choices: unknown[];
  };
  assert.equal(picks.techniques.length, 2);
  assert.equal(picks.techniques[0].acquiredAtLevel, 1);
  assert.equal(picks.choices.length, 1);
  assert.equal(
    (s.proficiencies as { savingThrows: unknown[] }).savingThrows.length,
    2
  );
  assert.equal(out.context.klass?.kit?.equipment?.grants.length, 3);
  assert.deepEqual(
    out.issues.filter((i) => ['nivel1', 'equipamento'].includes(i.step)),
    []
  );

  // Leaving the class takes everything back.
  await saveDraft(SHEET_ID, { fields: { classId: null } }, owner);
  const after = sheet as Record<string, never>;
  const gear = after.equipment as Record<string, never>;
  assert.equal(gear.hand, undefined);
  assert.equal(gear.torso, undefined);
  assert.equal(gear.backpack, 'corda');
  assert.equal(after.chi, undefined);
  assert.equal(after.classPicks, null);
  assert.equal((after.creation as { kit?: unknown }).kit, undefined);
});

test('service: a player cannot write spells on a 2.0 sheet', async () => {
  blank();
  await saveDraft(SHEET_ID, { fields: { classId: CLASS_ID } }, owner);
  const refs = () =>
    (
      (sheet as Record<string, unknown>).playerSpellcasting as
        | { spellRefs?: { spellId: string }[] }
        | undefined
    )?.spellRefs?.map((r) => r.spellId);
  const send = (spellId: string, actor: typeof owner) =>
    saveDraft(
      SHEET_ID,
      { fields: { playerSpellcasting: { spellRefs: [{ spellId }] } } },
      actor
    );
  await send('1'.repeat(24), owner);
  // Taking the class cleared the list; nothing of the player's enters it.
  assert.deepEqual(refs(), []);
  await send('2'.repeat(24), staff);
  assert.deepEqual(refs(), ['2'.repeat(24)]);
  await send('1'.repeat(24), owner);
  assert.deepEqual(refs(), ['2'.repeat(24)]);
});

const draftClass = () =>
  saveDraft(SHEET_ID, { fields: { classId: CLASS_ID } }, owner);
const wear = (equipment: Record<string, string>) =>
  saveDraft(SHEET_ID, { creation: { kit: { equipment } } as never }, owner);

test('service: a save racing another does not duplicate items', async () => {
  blank();
  await draftClass();
  beforeDerivedWrite = () => wear({ armor: mail.itemId });
  await wear({ main: sword.itemId });
  const s = sheet as Record<string, never>;
  const gear = s.equipment as Record<string, never>;
  const granted = (
    s.creation as { kit: { granted: { items: { grant: string }[] } } }
  ).kit.granted.items;
  assert.deepEqual(
    granted.map((g) => g.grant),
    ['main', 'armor']
  );
  assert.equal((gear.hand as { itemId: string }).itemId, sword.itemId);
  assert.equal((gear.torso as { itemId: string }).itemId, mail.itemId);
  assert.deepEqual(gear.inventory, []);
});

test('service: a class without an energy die takes the Chi away', async () => {
  blank();
  const die = klass.kit.energyDie;
  const label = klass.kit.resourceLabel;
  try {
    await saveDraft(SHEET_ID, { fields: { classId: CLASS_ID } }, owner);
    await saveDraft(
      SHEET_ID,
      { creation: { method: 'standardArray', base } },
      owner
    );
    assert.ok(sheet.chi);
    delete klass.kit.energyDie;
    delete klass.kit.resourceLabel;
    await saveDraft(SHEET_ID, { fields: { name: 'zz-outro' } }, owner);
    assert.equal(sheet.chi, undefined);
  } finally {
    klass.kit.energyDie = die;
    klass.kit.resourceLabel = label;
  }
});

test('service: only the chosen starting kit goes to the backpack', async () => {
  const stored = klass.kit;
  const backpack = () => (sheet.equipment as { backpack: string }).backpack;
  const take = (kitName: string) =>
    saveDraft(
      SHEET_ID,
      { creation: { kit: { extraChoices: { kit: kitName } } } as never },
      owner
    );
  try {
    blank();
    // The stored format before the reimport: one sentence among the extras.
    klass.kit = structuredClone(stored);
    klass.kit.creation!.equipment.extras = ['Kit A ou Kit B (escolher um)'];
    await draftClass();
    assert.equal(backpack(), 'Kit A ou Kit B (escolher um)\ncorda');

    klass.kit = withChoice(stored);
    await take('Kit de ladrão');
    assert.equal(backpack(), 'Vestimentas\nKit de ladrão\ncorda');
    await take('Kit de aventureiro');
    assert.equal(backpack(), 'Kit de aventureiro\nVestimentas\ncorda');
    await take('Kit de aventureiro');
    assert.equal(backpack(), 'Kit de aventureiro\nVestimentas\ncorda');
    await take('');
    assert.equal(backpack(), 'Vestimentas\ncorda');
    await take('Kit de ladrão');
    await saveDraft(SHEET_ID, { fields: { classId: null } }, owner);
    assert.equal(backpack(), 'corda');
  } finally {
    klass.kit = stored;
  }
});

test("service: the player's own kit entry survives the class", async () => {
  blank();
  (sheet.equipment as { backpack: string }).backpack =
    'Kit de aventureiro\ncorda';
  await draftClass();
  await saveDraft(SHEET_ID, { fields: { classId: null } }, owner);
  assert.equal(
    (sheet.equipment as { backpack: string }).backpack,
    'Kit de aventureiro\ncorda'
  );
});

test('service: an unpublished class gives the owner nothing', async () => {
  blank();
  klass.kit = kit;
  await assert.rejects(
    saveDraft(SHEET_ID, { fields: { classId: CLASS_ID } }, owner),
    /reformulação|não aceita/
  );
  // Set by the staff on the owner's sheet.
  await saveDraft(
    SHEET_ID,
    { fields: { classId: CLASS_ID }, creation: { kit: full() } as never },
    staff
  );
  await assert.rejects(
    saveDraft(
      SHEET_ID,
      { creation: { kit: { saveChoice: 'cha' } } as never },
      owner
    ),
    /reformulação/
  );
  const seen = await getCreation(SHEET_ID, owner);
  assert.deepEqual(seen.context.klass?.kit, { locked: true });
  assert.deepEqual(seen.context.klass?.skills.list, []);
  assert.equal(seen.creation.kit, undefined);
  assert.ok(seen.issues.some((i) => /reformulação/.test(i.message)));
  const asStaff = await getCreation(SHEET_ID, staff);
  assert.ok(asStaff.context.klass?.kit?.techniques);
});

(async () => {
  for (const [name, fn] of tests) {
    try {
      await fn();
      passed += 1;
      console.log(`  ok  ${name}`);
    } catch (error) {
      console.error(`FAIL  ${name}\n`, error);
      process.exitCode = 1;
    }
  }
  console.log(`${passed}/${tests.length}`);
  process.exit(process.exitCode ?? 0);
})();
