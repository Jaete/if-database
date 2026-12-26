/**
 * Class 2.0 on the sheet: storage rules and read. No database: the model
 * lookups are replaced by fakes. `npx tsx __tests__/classKitSheet.test.ts`
 */
import assert from 'node:assert/strict';
import CharacterClassModel from '../db/classes/classes';
import PlayerModel from '../db/players/players';
import {
  PLAYER_PUBLIC_FIELDS,
  PLAYER_WRITABLE_FIELDS,
} from '../db/players/publicFields';
import { redactPlayer, stripHiddenArchetype } from '../db/players/redact';
import PlayerEventModel from '../db/playerProgress/playerEvents';
import { getHistory } from '../services/levelUp.service';
import {
  assertHiddenPoolsUntouched,
  staffEditSheet,
} from '../services/sheetEdit';
import SheetAuditModel from '../db/sheetAudit/sheetAudits';
import type { IClassKit } from '../db/classDrafts/classKit.d';
import { toClassSheet, validateSheet } from '../lib/classRules';
import { buildKitNotes } from '../lib/classRules/sheetNotes';
import {
  buildKitSheet,
  stanceTextAt,
  stanceValue,
} from '../lib/classRules/sheetView';
import { diffSheet } from '../lib/sheetDiff';
import { getArchetypeCatalog } from '../services/classArchetypes.service';
import { getPlayerById } from '../services/player.service';
import { getKitClassAbilities } from '../services/classFeatures.service';
import { listAudit } from '../services/sheetAudit';
import { prepareSheetLinksWrite } from '../services/playerSheetLinks.service';
import { talentSlotsOf } from '../services/talentSlots';
import { kit as fixture } from './fixtures/classRules/kit';

const KIT_ID = 'a'.repeat(24);
const OLD_ID = 'b'.repeat(24);
const PLAYER_ID = 'c'.repeat(24);

const kit: IClassKit = structuredClone(fixture);
for (const p of kit.powers) p.description = `Texto de ${p.id}.`;
const byId = (id: string) => kit.powers.find((p) => p.id === id)!;
byId('base-1').ref = 'P1';
byId('base-1').name = 'Base Um';
byId('geral-0').description = 'Melhora o P1 sem custo.';
byId('geral-1').status = 'reserved';
kit.archetypes.find((a) => a.id === 'cronista')!.status = 'reserved';

const classes: Record<string, Record<string, unknown>> = {
  [KIT_ID]: { name: 'Teste', slug: 'guerreiro', edition: 2, kit },
  [OLD_ID]: { name: 'Antiga', slug: 'antiga', levels: [], features: [] },
};

const query = (value: unknown) => ({
  select() {
    return this;
  },
  lean: async () => structuredClone(value),
});
const fake = (model: object, method: string, fn: unknown) =>
  Object.assign(model, { [method]: fn });
fake(CharacterClassModel, 'findById', (id: unknown) =>
  query(classes[String(id)] ?? null)
);

const sheet = {
  _id: PLAYER_ID,
  name: 'zz-test',
  class: 'Teste',
  classId: KIT_ID,
  level: 4,
  archetype: { slug: 'livre' },
  classPicks: {
    archetypeChosenAtLevel: 3,
    techniques: [
      { slotLevel: 1, powerId: 'geral-0', acquiredAtLevel: 1 },
      {
        slotLevel: 1,
        powerId: 'anatomia',
        option: 'cauda',
        acquiredAtLevel: 1,
      },
      { slotLevel: 2, powerId: 'geral-1', acquiredAtLevel: 2 },
      { slotLevel: 5, powerId: 'geral-2', acquiredAtLevel: 5 },
      { slotLevel: 'x', powerId: 'geral-3' },
    ],
    choices: [{ setId: 'elementos', optionId: 'fogo' }, null],
  },
};
// No unique class exists: `uniqueClassConflict` finds no holder.
fake(CharacterClassModel, 'find', (filter?: { edition?: number }) =>
  query(filter?.edition === 2 ? [classes[KIT_ID]] : [])
);
fake(PlayerModel, 'findById', () => query(sheet));

interface IRead {
  abilities?: { name?: string; description?: string; level?: number }[];
  archetype?: { name?: string };
  talentSlots?: { general: number[] };
}
const read = async () => (await getPlayerById(PLAYER_ID)) as unknown as IRead;
const names = (player: IRead) => (player.abilities ?? []).map((a) => a.name);

let passed = 0;
const test = async (name: string, fn: () => unknown) => {
  try {
    await fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (error) {
    console.error(`FAIL  ${name}\n`, error);
    process.exitCode = 1;
  }
};

const write = async (
  stored: Record<string, unknown>,
  update: Record<string, unknown>,
  isStaff = false
) => {
  await prepareSheetLinksWrite(stored, update, { isStaff });
  return update;
};

async function main() {
  await test('picks are readable and never writable', () => {
    assert.ok(
      (PLAYER_PUBLIC_FIELDS as readonly string[]).includes('classPicks')
    );
    assert.ok(!PLAYER_WRITABLE_FIELDS.includes('classPicks'));
    assert.ok(PlayerModel.schema.path('classPicks'));
    const [change] = diffSheet({}, { classPicks: { choices: [] } });
    assert.match(change.label, /Escolhas da classe/);
  });

  await test('stored picks map to the engine sheet, junk dropped', () => {
    const mapped = toClassSheet(kit, sheet, 'humanos');
    assert.equal(mapped.techniques.length, 4);
    assert.equal(mapped.choices.length, 1);
    assert.deepEqual(mapped.archetype, { id: 'livre', chosenAtLevel: 3 });
    assert.ok(Array.isArray(validateSheet(kit, mapped)));
    const empty = toClassSheet(kit, { classPicks: 'x' });
    assert.deepEqual(
      [empty.level, empty.techniques, empty.choices],
      [1, [], []]
    );
  });

  await test('unpublished class: names and levels only', async () => {
    const player = await read();
    assert.deepEqual(names(player), [
      'Base Um',
      'livre-3',
      'geral-0',
      'anatomia',
    ]);
    for (const ability of player.abilities!) {
      assert.equal(ability.description, undefined);
    }
    assert.equal(player.archetype?.name, 'livre');
    assert.doesNotMatch(JSON.stringify(player.abilities), /Texto|P1/);
  });

  await test('published class: descriptions, without codes or kit', async () => {
    kit.status = 'published';
    const player = await read();
    assert.deepEqual(names(player), [
      'Base Um',
      'livre-3',
      'geral-0',
      'anatomia (Cauda)',
      'Elementos: fogo',
    ]);
    const geral = player.abilities!.find((a) => a.name === 'geral-0');
    assert.equal(geral?.description, 'Melhora o Base Um sem custo.');
    assert.deepEqual(player.talentSlots?.general, [4, 8, 12, 16, 20]);
    assert.doesNotMatch(JSON.stringify(player), /"kit"|"pending"|\bP\d/);
    kit.status = 'draft';
  });

  await test('edition 2 slots come from the kit', () => {
    const slots = talentSlotsOf({ edition: 2, kit });
    assert.deepEqual(slots.general, [4, 8, 12, 16, 20]);
    assert.deepEqual(talentSlotsOf({ edition: 2 }).general, []);
  });

  await test('no generic archetype selector for class 2.0', async () => {
    assert.deepEqual((await getArchetypeCatalog(KIT_ID)).archetypes, []);
  });

  const stored = {
    classId: KIT_ID,
    archetype: { slug: 'livre' },
    classPicks: sheet.classPicks,
  };

  await test('the player cannot write a kit archetype', async () => {
    const update = await write(stored, { archetype: { slug: 'anao' } });
    assert.ok(!('archetype' in update));
    const staff = await write(stored, { archetype: { slug: 'anao' } }, true);
    assert.deepEqual(staff.archetype, { slug: 'anao' });
  });

  await test('old classes keep the archetype write', async () => {
    const update = await write(
      { classId: OLD_ID },
      { archetype: { slug: 'x' } }
    );
    assert.deepEqual(update, { archetype: { slug: 'x' } });
  });

  await test('changing class clears picks and the kit archetype', async () => {
    const left = await write(stored, { classId: OLD_ID });
    assert.equal(left.classPicks, null);
    assert.equal(left.archetype, null);
    const none = await write(stored, { classId: null });
    assert.equal(none.classPicks, null);
    assert.equal(none.archetype, null);
    const same = await write(stored, { classId: KIT_ID });
    assert.ok(!('classPicks' in same) && !('archetype' in same));
  });

  await test('leaving a 2.0 class keeps the staff archetype', async () => {
    const update = { classId: OLD_ID, archetype: { slug: 'velho' } };
    const staff = await write(stored, { ...update }, true);
    assert.deepEqual(staff.archetype, { slug: 'velho' });
    const none = await write(
      stored,
      { classId: null, archetype: { slug: 'velho' } },
      true
    );
    assert.deepEqual(none.archetype, { slug: 'velho' });
    const echo = await write(
      stored,
      { classId: OLD_ID, archetype: { slug: 'livre' } },
      true
    );
    assert.equal(echo.archetype, null);
    const player = await write(stored, { ...update });
    assert.equal(player.archetype, null);
  });

  await test('an orphan archetype does not enter a 2.0 class', async () => {
    // The player may only pick an open class.
    kit.status = 'published';
    const orphan = { archetype: { slug: 'livre' } };
    assert.equal((await write(orphan, { classId: KIT_ID })).archetype, null);
    const staff = await write(orphan, { classId: KIT_ID }, true);
    assert.equal(staff.archetype, null);
    const sent = await write(
      orphan,
      { classId: KIT_ID, archetype: { slug: 'anao' } },
      true
    );
    assert.deepEqual(sent.archetype, { slug: 'anao' });
    kit.status = 'draft';
  });

  await test('staff swap or removal reopens the archetype choice', async () => {
    const closed = {
      ...stored,
      classPicks: { ...sheet.classPicks, retrainClosed: true },
    };
    for (const archetype of [{ slug: 'anao' }, null]) {
      const update = await write(closed, { archetype }, true);
      const picks = update.classPicks as Record<string, unknown>;
      assert.ok(!('retrainClosed' in picks));
      assert.ok(!('archetypeChosenAtLevel' in picks));
      assert.deepEqual(picks.techniques, sheet.classPicks.techniques);
    }
    const same = await write(closed, { archetype: { slug: 'livre' } }, true);
    assert.ok(!('classPicks' in same));
  });

  await test('raw picks and reserved ids never leave a public read', async () => {
    const original = { ...sheet };
    Object.assign(sheet, {
      archetype: { slug: 'cronista' },
      classPicks: {
        techniques: [{ slotLevel: 1, powerId: 'exclusiva' }],
        choices: [{ setId: 'elementos', optionId: 'fogo' }],
      },
    });
    kit.status = 'published';
    const player = (await read()) as IRead & Record<string, unknown>;
    assert.ok(!('classPicks' in player) && !('archetype' in player));
    // Exclusive technique and choice of an archetype the sheet lacks.
    assert.deepEqual(names(player), ['Base Um']);
    kit.status = 'draft';
    Object.assign(sheet, original);

    const raw = { archetype: { slug: 'cronista' }, classPicks: {} };
    const reserved = new Set(['cronista']);
    assert.deepEqual(redactPlayer(raw, false, reserved), {});
    assert.deepEqual(redactPlayer(raw, true, reserved), raw);
  });

  await test('staff cannot save over hidden Mana and spells', async () => {
    const original = { ...sheet };
    Object.assign(sheet, { archetype: { slug: 'cronista' } });
    for (const fields of [
      { mana: { current: 0, max: 0 } },
      { playerSpellcasting: { spellRefs: [] } },
    ]) {
      await assert.rejects(
        staffEditSheet(PLAYER_ID, { fields }, { username: 'x', isStaff: true }),
        /reservado/
      );
    }
    Object.assign(sheet, original);
    const hidden = { archetype: { slug: 'cronista' } };
    const shown = { archetype: { slug: 'livre' } };
    // Untouched, or on a sheet that shows them, the save goes on.
    assertHiddenPoolsUntouched({}, hidden, { name: 'x' });
    assertHiddenPoolsUntouched(shown, shown, { mana: {} });
  });

  await test('a hidden archetype leaves no name behind', () => {
    const doc = {
      novelties: [
        { key: 'arch:cronista', label: 'Cronista' },
        { key: 'tec:exclusiva', label: 'Exclusiva' },
        { key: 'lvl', label: 'nível 3' },
      ],
      levelLocks: [
        { level: 3, summary: 'Cronista, vida', reopened: { summary: 'x' } },
      ],
    };
    stripHiddenArchetype(doc);
    assert.deepEqual(
      doc.novelties.map((n) => n.key),
      ['lvl']
    );
    assert.doesNotMatch(JSON.stringify(doc), /Cronista/);
  });

  await test('public audit and history of a reserved archetype', async () => {
    const original = { ...sheet };
    const change = (path: string) => ({
      path,
      label: path,
      before: null,
      after: 4,
    });
    const taken = { ...change('archetype.slug'), after: 'cronista' };
    const row = (changes: unknown[]) => ({
      _id: 'r',
      actor: { username: 'x' },
      via: 'pending-pick',
      at: new Date(0),
      lastAt: new Date(0),
      reason: 'Arquétipo escolhido: Cronista',
      changes,
    });
    const pools = [
      change('mana.max'),
      change('playerSpellcasting.spellRefs'),
      change('level'),
    ];
    let page = [row(pools)];
    let history = [row([taken])];
    fake(SheetAuditModel, 'find', (filter: Record<string, unknown>) => {
      const q = {
        sort: () => q,
        limit: () => q,
        select: () => q,
        lean: async () => ('changes.path' in filter ? history : page),
      };
      return q;
    });
    const list = async (isStaff: boolean) =>
      (await listAudit(PLAYER_ID, { isOwner: false, isStaff })).entries[0];
    const paths = async (isStaff: boolean) =>
      (await list(isStaff)).changes.map((c) => c.path);

    // Reserved today.
    Object.assign(sheet, { archetype: { slug: 'cronista' } });
    history = [];
    assert.deepEqual(await paths(false), ['level']);
    assert.equal((await list(false)).reason, undefined);
    assert.equal((await paths(true)).length, 3);

    // Reserved before: the entry that took it is on another page.
    Object.assign(sheet, { archetype: { slug: 'livre' } });
    history = [row([taken])];
    assert.deepEqual(await paths(false), ['level']);

    // Never reserved: nothing is hidden.
    history = [];
    assert.equal((await paths(false)).length, 3);
    assert.ok((await list(false)).reason);
    page = [];

    fake(PlayerEventModel, 'find', (filter: Record<string, unknown>) => {
      const q = {
        sort: () => q,
        limit: () => q,
        select: () => q,
        lean: async () =>
          'reversalOf' in filter
            ? []
            : [
                {
                  _id: 'e',
                  kind: 'seal',
                  reason: 'Nível 3 selado: Cronista, vida',
                  level: 3,
                  at: new Date(0),
                },
              ],
      };
      return q;
    });
    Object.assign(sheet, { archetype: { slug: 'cronista' } });
    assert.equal((await getHistory(PLAYER_ID))[0].reason, 'Nível 3 selado');
    Object.assign(sheet, original);
  });

  await test('public audit hides picks and reserved ids', async () => {
    const change = (path: string, after: unknown) => ({
      path,
      label: path,
      before: null,
      after,
    });
    const row = {
      _id: 'r',
      actor: { username: 'x' },
      via: 'app-edit',
      at: new Date(0),
      lastAt: new Date(0),
      changes: [
        change('archetype.slug', 'cronista'),
        change('classPicks.choices', [{ optionId: 'texto livre' }]),
        change('level', 4),
      ],
    };
    fake(SheetAuditModel, 'find', () => ({
      sort() {
        return this;
      },
      limit() {
        return this;
      },
      select() {
        return this;
      },
      lean: async () => [row],
    }));
    const list = async (isStaff: boolean) =>
      (await listAudit(PLAYER_ID, { isOwner: false, isStaff })).entries[0]
        .changes;
    assert.deepEqual(
      (await list(false)).map((c) => c.path),
      ['level']
    );
    assert.equal((await list(true)).length, 3);
  });

  await test('kit screens: unpublished gives names and levels only', () => {
    const source = { ...sheet, classPicks: sheet.classPicks };
    const view = buildKitSheet(source, classes[KIT_ID], 'humanos')!;
    assert.deepEqual(view.stances, []);
    assert.equal(view.slots.length, 3);
    assert.doesNotMatch(JSON.stringify(view), /Texto|Melhora|\bP\d/);
    // Reserved technique: its name never leaves.
    assert.doesNotMatch(JSON.stringify(view), /geral-1/);
    assert.ok(view.slots.some((slot) => slot.state === 'gone'));
    assert.deepEqual(view.nextAbilities, []);
    assert.deepEqual(view.archetype?.later, []);
  });

  await test('kit screens: published entries and stance figures', () => {
    kit.status = 'published';
    const view = buildKitSheet(sheet, classes[KIT_ID], 'humanos')!;
    const names = view.slots.flatMap((slot) => slot.entry?.name ?? []);
    assert.deepEqual(names, ['geral-0', 'anatomia: Cauda']);
    assert.equal(view.archetype?.id, 'livre');
    assert.ok(view.archetype!.later.length);
    const bare = buildKitSheet(
      { ...sheet, classPicks: {} },
      classes[KIT_ID],
      'humanos'
    )!;
    assert.deepEqual(bare.archetype?.sets, [
      { id: 'elementos', name: 'Elementos', values: [] },
    ]);
    kit.status = 'draft';
    const text =
      'Níveis 1–8: +1 CA enquanto ativa. Níveis 9–20 (Outro): +2 CA enquanto ativa.';
    assert.equal(stanceTextAt(text, 9), '+2 CA enquanto ativa.');
    assert.equal(
      stanceValue('Soma a proficiência + metade da proficiência ao dano.', 5),
      '+8 de dano'
    );
    assert.equal(
      stanceValue('+metade da proficiência, arredondada para cima, +1.', 3),
      '+3'
    );
    assert.equal(stanceValue('Soma 1d6 ao dano.', 3), undefined);
  });

  await test('kit notes: flags are for the staff only', () => {
    const mapped = toClassSheet(kit, sheet, 'humanos');
    const owner = buildKitNotes(kit, mapped, false);
    assert.ok(!('staff' in owner));
    assert.ok(!owner.pendings.some((p) => p.to === 'tecnicas'));
    const open = buildKitNotes(kit, { ...mapped, level: 7 }, false);
    assert.ok(open.pendings.some((p) => p.to === 'tecnicas'));
    const staff = buildKitNotes(kit, mapped, true);
    assert.ok(staff.staff!.flags.some((f) => f.includes('reservada')));
    const set = kit.choiceSets.find((s) => s.id === 'elementos')!;
    const bare = { ...mapped, choices: [] };
    assert.equal(buildKitNotes(kit, bare, false).missing.elementos, 2);
    set.status = 'reserved';
    assert.ok(!('elementos' in buildKitNotes(kit, bare, false).missing));
    set.status = 'draft';
  });

  await test('a replaced class choice is not an ability', () => {
    const next: IClassKit = structuredClone(kit);
    next.status = 'published';
    const set = (id: string, name: string, extra: object) => ({
      status: 'draft' as const,
      pending: [],
      id,
      name,
      picks: [{ level: 1, count: 1 }],
      options: [{ id: 'versatil', name: 'Versátil' }],
      ...extra,
    });
    next.choiceSets.push(
      set('esgrima', 'Esgrima', {}),
      set('modalidade', 'Modalidade', {
        archetypeId: 'feral',
        replaces: 'esgrima',
      })
    );
    const given = (slug: string | null) =>
      getKitClassAbilities(
        {
          level: 3,
          archetype: slug ? { slug } : null,
          classPicks: {
            choices: [
              { setId: 'esgrima', optionId: 'versatil' },
              { setId: 'modalidade', optionId: 'versatil' },
            ],
          },
        },
        { edition: 2, kit: next }
      )
        .map((a) => a.name)
        .filter((n) => /^(Esgrima|Modalidade):/.test(n ?? ''));
    assert.deepEqual(given(null), ['Esgrima: Versátil']);
    assert.deepEqual(given('feral'), ['Modalidade: Versátil']);
  });

  console.log(`${passed} passed`);
}

main().then(() => process.exit(process.exitCode ?? 0));
