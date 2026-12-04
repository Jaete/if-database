/**
 * A conta de combate na ficha contra o banco REAL, só em fichas temporárias
 * (`description: 'zz-combat-test'`): ajustes e CA fixada da staff, a marca
 * "usar o cálculo", a decisão de proficiência por categoria, o derivado que
 * nunca é gravado e a auditoria. Roda com `ALLOW_DB_TESTS=1 npm run
 * test:combat:db`; sem a variável, recusa. As fichas e a auditoria delas são
 * apagadas antes e depois.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import { connectDB } from '../lib/db';

if (process.env.ALLOW_DB_TESTS !== '1') {
  console.error('Recusado: este teste grava no banco. Use ALLOW_DB_TESTS=1.');
  process.exit(1);
}

let passed = 0;
const test = async (name: string, fn: () => unknown | Promise<unknown>) => {
  try {
    await fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (error) {
    console.error(`FAIL  ${name}\n`, error);
    process.exitCode = 1;
  }
};

const MARK = 'zz-combat-test';
const OWNER_ID = 987654323;
const staff = {
  username: 'staff-teste',
  forumUserId: 1,
  role: 'admin',
  isStaff: true,
  isOwner: false,
};

interface IStoredCombat {
  combat?: Record<string, unknown>;
  proficiencies?: Record<string, unknown>;
  acRules?: unknown;
}

async function main() {
  await connectDB();
  const { default: Player } = await import('../db/players/players');
  const { default: Audit } = await import('../db/sheetAudit/sheetAudits');
  const { default: CharacterClass } = await import('../db/classes/classes');
  const edit = await import('../services/sheetEdit');
  const ps = await import('../services/player.service');
  const levelUp = await import('../services/levelUp.service');
  const { pickWritablePlayerFields } =
    await import('../db/players/publicFields');

  const ids = new Set<string>();
  const cleanup = async () => {
    const found = await Player.find({ description: MARK }).select('_id').lean();
    for (const p of found) ids.add(String(p._id));
    await Audit.deleteMany({ playerId: { $in: [...ids] } });
    await Player.deleteMany({ description: MARK });
  };
  for (const sig of ['SIGINT', 'SIGTERM'] as const) {
    process.on(sig, () => void cleanup().finally(() => process.exit(130)));
  }
  await cleanup();

  const make = async (extra: Record<string, unknown> = {}) => {
    const p = await Player.create({
      slug: `zz-combat-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
      name: 'Teste Combate',
      race: 'Humano',
      gender: 'x',
      class: 'Teste',
      description: MARK,
      ownerForumUserId: OWNER_ID,
      ownerUsername: 'dona-teste',
      level: 1,
      combat: {
        hp: { value: 30, formula: '30' },
        ac: { value: 15, formula: 'couro' },
        speed: { walk: 9, note: 'a pé' },
      },
      ...extra,
    } as never);
    const id = String((p as unknown as { _id: unknown })._id);
    ids.add(id);
    return id;
  };
  const stored = async (id: string) =>
    (await Player.findById(id).lean()) as unknown as IStoredCombat;
  const baseCombat = {
    hp: { value: 30, formula: '30' },
    ac: { value: 15, formula: 'couro' },
    speed: { walk: 9, note: 'a pé' },
  };
  const putCombat = (id: string, extra: Record<string, unknown>) =>
    edit.staffEditSheet(
      id,
      { fields: { combat: { ...baseCombat, ...extra } } },
      staff
    );
  const refused = async (p: Promise<unknown>, pattern: RegExp) =>
    assert.rejects(p, (error) => {
      assert.equal((error as { name?: string }).name, 'SheetEditError');
      assert.equal((error as { status?: number }).status, 400);
      assert.match((error as Error).message, pattern);
      return true;
    });

  try {
    await test('a valid adjustment is saved with its reason', async () => {
      const id = await make();
      await putCombat(id, {
        acAdjustments: [
          { value: 2, reason: ' Bênção de Kokar ' },
          { value: -1, reason: 'Maldição' },
        ],
      });
      const { combat } = await stored(id);
      assert.deepEqual(combat?.acAdjustments, [
        { value: 2, reason: 'Bênção de Kokar' },
        { value: -1, reason: 'Maldição' },
      ]);
    });

    await test('adjustments without reason, with value 0 or 99, or 11 of them are 400', async () => {
      const id = await make();
      await refused(
        putCombat(id, { acAdjustments: [{ value: 1, reason: '  ' }] }),
        /motivo/
      );
      await refused(
        putCombat(id, { acAdjustments: [{ value: 0, reason: 'x' }] }),
        /valor/
      );
      await refused(
        putCombat(id, { acAdjustments: [{ value: 99, reason: 'x' }] }),
        /valor/
      );
      await refused(
        putCombat(id, {
          acAdjustments: Array.from({ length: 11 }, () => ({
            value: 1,
            reason: 'x',
          })),
        }),
        /no máximo/
      );
      await refused(putCombat(id, { acAdjustments: 'x' }), /formato/);
      assert.equal((await stored(id)).combat?.acAdjustments, undefined);
    });

    await test('the fixed AC is saved, validated and can be cleared', async () => {
      const id = await make();
      await putCombat(id, {
        acOverride: { value: 18, reason: 'Armadura divina' },
      });
      assert.deepEqual((await stored(id)).combat?.acOverride, {
        value: 18,
        reason: 'Armadura divina',
      });
      await refused(
        putCombat(id, { acOverride: { value: 18, reason: '' } }),
        /motivo/
      );
      await refused(
        putCombat(id, { acOverride: { value: 99, reason: 'x' } }),
        /valor/
      );
      await putCombat(id, { acOverride: null });
      assert.equal((await stored(id)).combat?.acOverride, null);
    });

    await test('"usar o cálculo" is a boolean mark; the typed AC is never erased', async () => {
      const id = await make();
      await putCombat(id, { acLegacyAck: true });
      const { combat } = await stored(id);
      assert.equal(combat?.acLegacyAck, true);
      assert.deepEqual(combat?.ac, { value: 15, formula: 'couro' });
      await refused(putCombat(id, { acLegacyAck: 'sim' }), /verdadeiro/);
    });

    await test('weapon proficiency decisions are per category and validated', async () => {
      const id = await make({
        proficiencies: { weapons: ['Espadas'], skills: [] },
      });
      await edit.staffEditSheet(
        id,
        {
          fields: {
            proficiencies: {
              weapons: ['Espadas'],
              skills: [],
              weaponOverrides: { 't17:arcos': true, 't17:facas': false },
            },
          },
        },
        staff
      );
      const { proficiencies } = await stored(id);
      assert.deepEqual(proficiencies?.weaponOverrides, {
        't17:arcos': true,
        't17:facas': false,
      });
      assert.deepEqual(proficiencies?.weapons, ['Espadas']);
      const send = (weaponOverrides: unknown) =>
        edit.staffEditSheet(
          id,
          {
            fields: {
              proficiencies: { weapons: ['Espadas'], weaponOverrides },
            },
          },
          staff
        );
      await refused(send({ 't17:arcos': 'sim' }), /verdadeiro/);
      await refused(send({ 'arcos grandes!': true }), /categoria/);
      await refused(send([true]), /formato/);
    });

    await test('resending combat keeps hp, ac and speed and drops what is derived', async () => {
      const id = await make();
      await putCombat(id, {
        acAdjustments: [{ value: 1, reason: 'Postura' }],
        acTotal: 99,
        acRules: [{ key: 'x' }],
      });
      let doc = await stored(id);
      assert.deepEqual(doc.combat?.hp, baseCombat.hp);
      assert.deepEqual(doc.combat?.ac, baseCombat.ac);
      assert.deepEqual(doc.combat?.speed, baseCombat.speed);
      assert.equal(doc.combat?.acTotal, undefined);
      assert.equal(doc.combat?.acRules, undefined);
      // O corpo sem as chaves novas (outro escritor) mantém o que estava gravado.
      await edit.staffEditSheet(
        id,
        { fields: { combat: { ...baseCombat, hp: { value: 31 } } } },
        staff
      );
      doc = await stored(id);
      assert.deepEqual(doc.combat?.acAdjustments, [
        { value: 1, reason: 'Postura' },
      ]);
      assert.equal((doc.combat?.hp as { value: number }).value, 31);
      // O derivado do topo não é gravável.
      assert.deepEqual(
        pickWritablePlayerFields({ acRules: [{ key: 'x' }] }),
        {}
      );
      await edit.staffEditSheet(
        id,
        { fields: { name: 'Outro', acRules: [{ key: 'x' }] } },
        staff
      );
      assert.equal((await stored(id)).acRules, undefined);
    });

    await test('the class AC rules are derived on read, at the top, never inside combat', async () => {
      const klass = await CharacterClass.findOne({ slug: 'dancarino' })
        .select('_id')
        .lean<{ _id: unknown }>();
      if (!klass) {
        console.log('      (sem a classe dancarino no banco: ignorado)');
        return;
      }
      const id = await make({ classId: klass._id, class: 'Dançarino' });
      const read = await ps.getPlayerById(id);
      assert.ok(read);
      assert.deepEqual(
        read.acRules?.map((r) => r.key),
        ['dancarino-bonus-ca']
      );
      assert.equal(
        (read.combat as Record<string, unknown> | undefined)?.acRules,
        undefined
      );
      assert.equal((await stored(id)).acRules, undefined);
      const plain = await make();
      assert.equal((await ps.getPlayerById(plain))?.acRules, undefined);
    });

    await test('the owner is a player on their own sheet, even as admin', async () => {
      const id = await make();
      const own = await levelUp.getAccess(id, {
        forumUserId: OWNER_ID,
        role: 'admin',
      });
      // A rota PUT recusa quem não tem poder de staff NESTA ficha (403).
      assert.equal(own.isStaff, false);
      assert.equal(own.isOwner, true);
      const other = await levelUp.getAccess(id, {
        forumUserId: 1,
        role: 'editor',
      });
      assert.equal(other.isStaff, true);
    });

    await test('the audit records the combat fields with readable labels', async () => {
      const id = await make();
      await putCombat(id, {
        acAdjustments: [{ value: 2, reason: 'Bênção' }],
        acOverride: { value: 20, reason: 'Forma de dragão' },
        acLegacyAck: true,
      });
      await edit.staffEditSheet(
        id,
        {
          fields: {
            proficiencies: { weaponOverrides: { 't17:arcos': true } },
          },
        },
        staff
      );
      const entries = await Audit.find({ playerId: id }).sort({ at: 1 }).lean();
      const changes = entries.flatMap(
        (e) =>
          e.changes as { label: string; before?: unknown; after?: unknown }[]
      );
      const by = (label: string) => changes.find((c) => c.label === label);
      assert.equal(by('Ajustes de CA')?.after, '+2 Bênção');
      assert.equal(by('CA fixada')?.after, '20 · Forma de dragão');
      assert.equal(by('CA: usar o cálculo')?.after, true);
      assert.equal(by('Proficiência de arma · arcos')?.after, true);
    });
    await test('createPlayer validates the combat fields too', async () => {
      const slug = `zz-combat-create-${Date.now()}`;
      const body = (extra: Record<string, unknown>, suffix: string) =>
        ({
          slug: `${slug}-${suffix}`,
          name: 'Criada',
          race: 'Elfo',
          gender: 'x',
          class: 'Teste',
          description: MARK,
          combat: { ...baseCombat, ...extra },
        }) as never;
      await assert.rejects(
        ps.createPlayer(
          body({ acAdjustments: [{ value: 0, reason: 'x' }] }, 'a'),
          staff
        ),
        /valor/
      );
      await assert.rejects(
        ps.createPlayer(
          body({ acOverride: { value: 99, reason: 'x' } }, 'b'),
          staff
        ),
        /CA fixada/
      );
      await assert.rejects(
        ps.createPlayer(body({ acLegacyAck: 'sim' }, 'c'), staff),
        /confirmação/
      );
      await assert.rejects(
        ps.createPlayer(
          {
            ...(body({}, 'd') as object),
            proficiencies: { weaponOverrides: { 'ARCOS!': true } },
          } as never,
          staff
        ),
        /categoria/
      );
      const made = await ps.createPlayer(
        body({ acAdjustments: [{ value: 1, reason: ' ok ' }] }, 'e'),
        staff
      );
      const id = String((made.data as unknown as { _id: unknown })._id);
      ids.add(id);
      assert.deepEqual((await stored(id)).combat?.acAdjustments, [
        { value: 1, reason: 'ok' },
      ]);
    });
  } finally {
    await cleanup();
  }
  console.log(`\n${passed} passed`);
  process.exit(process.exitCode ?? 0);
}

main().catch(async (error) => {
  console.error(error);
  process.exit(1);
});
