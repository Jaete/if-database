/**
 * Talentos concedidos contra o banco REAL, só com dados marcados: fichas
 * `zz-test-tg-*`, uma classe `zz-test-tg-classe`, um talento `zz-test-tg-*` e
 * as concessões numa COLEÇÃO TEMPORÁRIA (`zz_test_tg_*`). Tudo é apagado antes
 * e depois. Roda com `ALLOW_DB_TESTS=1 npm run test:talentgrants:db`.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import type { Model } from 'mongoose';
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

type Doc = Record<string, unknown>;
const CLASS_SLUG = 'zz-test-tg-classe';
const COLLECTION = `zz_test_tg_${Date.now()}`;

async function main() {
  await connectDB();
  // A coleção temporária tem de estar registrada ANTES de o serviço importar o
  // model singleton das concessões.
  const { default: GrantSchema } = await import('../db/talentGrants/schema');
  const Grants = mongoose.connection.model(
    'TalentGrant',
    GrantSchema,
    COLLECTION
  ) as unknown as Model<Doc>;
  assert.ok(Grants.collection.name.startsWith('zz_test_tg_'));

  const { default: Player } = await import('../db/players/players');
  const { default: Cls } = await import('../db/classes/classes');
  const { default: Talent } = await import('../db/talents/talents');
  const svc = await import('../services/player.service');
  const links = await import('../services/playerSheetLinks.service');
  const { pickWritablePlayerFields } =
    await import('../db/players/publicFields');
  assert.equal(
    (await import('../db/talentGrants/talentGrants')).default.collection.name,
    COLLECTION
  );

  const cleanup = async () => {
    await Player.deleteMany({ slug: /^zz-test-tg-/ });
    await Cls.deleteMany({ slug: CLASS_SLUG });
    await Talent.deleteMany({ slug: /^zz-test-tg-/ });
    await Grants.deleteMany({});
    await Grants.collection.drop().catch(() => undefined);
  };
  for (const sig of ['SIGINT', 'SIGTERM'] as const) {
    process.on(sig, () => void cleanup().finally(() => process.exit(130)));
  }
  await cleanup();

  const grant = (names: string[], extra: Doc = {}) => [
    { id: 'g1', target: { kind: 'named', names }, ...extra },
  ];
  const cls = (await Cls.create({
    name: 'Zz Test Tg Classe',
    slug: CLASS_SLUG,
    levels: [
      { level: 1, grants: [{ options: [{ name: 'Estilo Um' }] }] },
      { level: 2, grants: [{ options: [{ name: 'Estilo Dois' }] }] },
    ],
    features: [
      {
        name: 'Estilo Um',
        description: 'Recebe Saque Fantasma como talento bônus.',
      },
      {
        name: 'Estilo Dois',
        description: 'Recebe Mira Fantasma como talento bônus.',
      },
    ],
    archetypes: [
      {
        name: 'Zz Arq',
        slug: 'zz-arq',
        features: [{ name: 'Hab Arq', level: 1, description: 'Concede.' }],
      },
    ],
    talents: [
      {
        name: 'Talento Origem',
        description: 'Recebe Brinde Fantasma como talento bônus.',
      },
      {
        name: 'Exige Nome Fantasma',
        requirement: 'talento Fantasma Inexistente',
      },
      { name: 'Exige Saque', requirement: 'talento Saque Fantasma' },
      { name: 'Exige Categoria', requirement: 'três talentos de metacanto' },
    ],
  })) as unknown as { _id: unknown };
  await Talent.create({
    name: 'Zz Test Tg Alheio',
    slug: 'zz-test-tg-alheio',
    classSlug: 'outra-classe-qualquer',
    category: 'Teste',
  });
  await Grants.create([
    {
      ref: `feature:${CLASS_SLUG}:estilo-um`,
      classSlug: CLASS_SLUG,
      sourceKind: 'feature',
      sourceName: 'Estilo Um',
      grants: grant(['Saque Fantasma'], { treatAs: true }),
      sourceText: 'Recebe Saque Fantasma como talento bônus.',
    },
    {
      ref: `feature:${CLASS_SLUG}:estilo-dois`,
      classSlug: CLASS_SLUG,
      sourceKind: 'feature',
      sourceName: 'Estilo Dois',
      grants: grant(['Mira Fantasma']),
    },
    {
      ref: `arch:${CLASS_SLUG}/zz-arq:hab-arq`,
      classSlug: CLASS_SLUG,
      sourceKind: 'arch',
      sourceName: 'Hab Arq',
      grants: grant(['Fantasma Inexistente']),
    },
    {
      ref: `talent:${CLASS_SLUG}:talento-origem`,
      classSlug: CLASS_SLUG,
      sourceKind: 'talent',
      sourceName: 'Talento Origem',
      grants: grant(['Brinde Fantasma']),
      sourceText: 'Recebe Brinde Fantasma como talento bônus.',
    },
  ]);

  const stats = (v: number) => ({
    base: v,
    raceBonus: 0,
    classBonus: 0,
    total: v,
    modifier: Math.floor((v - 10) / 2),
  });
  const create = async (level: number, extra: Doc = {}) => {
    const p = (await Player.create({
      slug: `zz-test-tg-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
      name: 'Teste Temporário',
      race: 'Humano',
      gender: 'x',
      class: 'Teste',
      classId: String(cls._id),
      level,
      experience: { current: 0, nextLevel: 0 },
      proficiencyBonus: 2,
      combat: { hp: { value: 40, formula: '' }, ac: { value: 15 } },
      playerStats: {
        str: stats(12),
        dex: stats(12),
        con: stats(14),
        int: stats(12),
        wis: stats(12),
        cha: stats(12),
      },
      ownerForumUserId: 987654321,
      ownerUsername: 'dono-teste',
      talents: [],
      archetype: { features: [] },
      ...extra,
    })) as unknown as { _id: unknown };
    return String(p._id);
  };
  const read = async (id: string) =>
    (await svc.getPlayerById(id)) as unknown as Doc;
  const grantedNames = async (id: string) =>
    ((await read(id)).grantedTalents as { name: string }[] | undefined)?.map(
      (g) => g.name
    ) ?? [];
  const key = (slug: string) => `${CLASS_SLUG}:${slug}`;

  try {
    await test('ficha com a característica de nível 1 mostra o concedido', async () => {
      const id = await create(1);
      const sheet = await read(id);
      const [g] = sheet.grantedTalents as Doc[];
      assert.equal(g.name, 'Saque Fantasma');
      assert.equal(g.offCatalog, true);
      assert.equal(g.treatAs, true);
      assert.equal(g.excerpt, 'Recebe Saque Fantasma como talento bônus.');
      // Fora de `talents` e das vagas.
      assert.deepEqual(sheet.talents ?? [], []);
    });

    await test('reabrir o nível remove o concedido pela característica', async () => {
      const id = await create(2);
      assert.deepEqual(await grantedNames(id), [
        'Saque Fantasma',
        'Mira Fantasma',
      ]);
      await Player.updateOne({ _id: id }, { level: 1 });
      assert.deepEqual(await grantedNames(id), ['Saque Fantasma']);
    });

    await test('o talento de origem concede; tirá-lo remove', async () => {
      const id = await create(1, {
        talents: [
          { key: key('talento-origem'), level: 1, name: 'Talento Origem' },
        ],
      });
      assert.ok((await grantedNames(id)).includes('Brinde Fantasma'));
      await svc.updatePlayerById(id, { talents: [] }, { isStaff: true });
      assert.ok(!(await grantedNames(id)).includes('Brinde Fantasma'));
    });

    await test('a gravação genérica não grava o derivado', async () => {
      const id = await create(1);
      const body = {
        name: 'Teste Temporário',
        grantedTalents: [{ name: 'Falso', level: 1 }],
        pendingGrants: [{ id: 'x' }],
      };
      assert.equal('grantedTalents' in pickWritablePlayerFields(body), false);
      assert.equal('pendingGrants' in pickWritablePlayerFields(body), false);
      await svc.updatePlayerById(id, body, { isStaff: true });
      const raw = (await Player.findById(id).lean<Doc>())!;
      assert.equal('grantedTalents' in raw, false);
      assert.equal('pendingGrants' in raw, false);
      assert.ok(!(await grantedNames(id)).includes('Falso'));
      // Dentro de `talents` vira talento gravado: tem de passar pelo catálogo.
      await assert.rejects(
        svc.updatePlayerById(
          id,
          { talents: [{ key: 'falso', level: 1, name: 'Falso' }] },
          { isStaff: true }
        ),
        (e: Error) => e instanceof links.PlayerSheetError
      );
    });

    await test('a jogadora é recusada em talento que exige nome desconhecido; a staff passa', async () => {
      const id = await create(1);
      const talents = [
        {
          key: key('exige-nome-fantasma'),
          level: 1,
          name: 'Exige Nome Fantasma',
        },
      ];
      await assert.rejects(
        svc.updatePlayerById(id, { talents }, { isStaff: false }),
        (e: Error) =>
          e instanceof links.PlayerSheetError && /travado/.test(e.message)
      );
      await svc.updatePlayerById(id, { talents }, { isStaff: true });
      assert.equal(((await read(id)).talents as unknown[]).length, 1);
    });

    await test('o concedido (fora do catálogo) destrava o talento que o exige', async () => {
      const id = await create(1);
      await svc.updatePlayerById(
        id,
        {
          talents: [{ key: key('exige-saque'), level: 1, name: 'Exige Saque' }],
        },
        { isStaff: false }
      );
      assert.equal(((await read(id)).talents as unknown[]).length, 1);
    });

    await test('pré-requisito de categoria não trava', async () => {
      const id = await create(1);
      await svc.updatePlayerById(
        id,
        {
          talents: [
            { key: key('exige-categoria'), level: 1, name: 'Exige Categoria' },
          ],
        },
        { isStaff: false }
      );
      assert.equal(((await read(id)).talents as unknown[]).length, 1);
    });

    await test('talento de outra classe: recusado à jogadora, liberado à staff', async () => {
      const id = await create(1);
      const talents = [
        { key: 'zz-test-tg-alheio', level: 1, name: 'Zz Test Tg Alheio' },
      ];
      await assert.rejects(
        svc.updatePlayerById(id, { talents }, { isStaff: false }),
        (e: Error) =>
          e instanceof links.PlayerSheetError && /outra classe/.test(e.message)
      );
      await svc.updatePlayerById(id, { talents }, { isStaff: true });
      assert.equal(((await read(id)).talents as unknown[]).length, 1);
    });

    await test('GET /api/talents não lista talento de classe', async () => {
      await Talent.create({
        name: 'Zz Test Tg Geral',
        slug: 'zz-test-tg-geral',
        category: 'Teste',
      });
      const { GET } = await import('../app/api/talents/route');
      const body = (await (await GET()).json()) as { slug: string }[];
      const slugs = new Set(body.map((t) => t.slug));
      assert.ok(slugs.has('zz-test-tg-geral'), 'o geral aparece');
      assert.ok(!slugs.has('zz-test-tg-alheio'), 'o de classe não');
      assert.ok(body.every((t) => !(t as { classSlug?: string }).classSlug));
    });

    await test('o PATCH da jogadora não destrava o talento com o arquétipo do mesmo pedido', async () => {
      const id = await create(1);
      const talents = [
        {
          key: key('exige-nome-fantasma'),
          level: 1,
          name: 'Exige Nome Fantasma',
        },
      ];
      const archetype = { slug: 'zz-arq', features: ['Hab Arq'] };
      await assert.rejects(
        svc.updatePlayerById(id, { archetype, talents }, { isStaff: false }),
        (e: Error) =>
          e instanceof links.PlayerSheetError && /travado/.test(e.message)
      );
      // Já gravado o arquétipo, o talento passa (a concessão vem do gravado).
      await Player.updateOne({ _id: id }, { archetype });
      await svc.updatePlayerById(id, { talents }, { isStaff: false });
      assert.equal(((await read(id)).talents as unknown[]).length, 1);
      // A staff passa com os dois no mesmo pedido.
      const other = await create(1);
      await svc.updatePlayerById(
        other,
        { archetype, talents },
        { isStaff: true }
      );
    });
  } finally {
    await cleanup();
  }
  console.log(`\n${passed} teste(s) passaram.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
