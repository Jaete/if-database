/**
 * Wipe do t17 antigo contra o banco REAL, mas só em coleções temporárias
 * (`zz_test_wipe_*`), apagadas antes e depois, junto com o diretório de backup
 * temporário. As coleções de verdade nunca são lidas nem gravadas. Roda com
 * `ALLOW_DB_TESTS=1 npm run test:item-wipe:db`; sem a variável, recusa.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';
import { sanitizeEquipment } from '../lib/sheetItems';
import { connectDB, disconnectDB } from '../lib/db';
import {
  LEGACY_CATEGORY_KEYS,
  applyRestore,
  applyWipe,
  planRestore,
  planWipe,
  formatPlan,
  readBackup,
  snapshotState,
  type IWipeCollections,
} from '../services/itemLegacyWipe';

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
const { ObjectId } = mongoose.mongo;
const { EJSON } = mongoose.mongo.BSON;
type ObjectId = InstanceType<typeof ObjectId>;
const NAMES = ['items', 'categories', 'effects', 'players', 'other'] as const;

const snapshotOf = (name: string, slot: string) => ({
  name,
  slug: name.toLowerCase(),
  kind: 'weapon',
  categoryKey: 't17:espadas',
  categoryName: 'Espadas',
  tier: null,
  enhancementBonus: null,
  price: 10,
  availability: null,
  description: null,
  icon: null,
  banner: null,
  slots: [slot],
  twoHanded: false,
  properties: [],
  weapon: null,
  armor: null,
  target: null,
  extra: {},
  packSize: null,
  effects: [],
  namedEffects: [],
  notes: [],
  contents: null,
});

async function main() {
  await connectDB();
  const db = mongoose.connection.db!;
  const col = (n: string) => db.collection(`zz_test_wipe_${n}`);
  const c: IWipeCollections = {
    items: col('items'),
    categories: col('categories'),
    effects: col('effects'),
    players: col('players'),
    others: [col('other')],
    client: mongoose.connection.getClient(),
  };
  const wipeAll = async () => {
    for (const n of NAMES) await col(n).deleteMany({});
  };
  const backupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wipe-t17-test-'));
  const cleanup = async () => {
    await wipeAll();
    fs.rmSync(backupDir, { recursive: true, force: true });
  };
  for (const sig of ['SIGINT', 'SIGTERM'] as const) {
    process.once(sig, () => void cleanup().finally(() => process.exit(1)));
  }
  await wipeAll();

  const forumSource = (topic: string, key: string) => ({
    source: 'forum',
    topic,
    post: 1,
    key,
  });
  const now = new Date('2026-12-01T10:00:00Z');
  const itemIds: ObjectId[] = [];

  const seed = async () => {
    await wipeAll();
    itemIds.length = 0;
    const cats: Doc[] = [];
    const items: Doc[] = [];
    // 19 categories, 155 items: (first 3 get 9, rest 8 → 155).
    LEGACY_CATEGORY_KEYS.forEach((key, i) => {
      const _id = new ObjectId();
      cats.push({
        _id,
        key,
        slug: key.slice(4),
        name: key,
        topic: 't17',
        kind: 'weapon',
        columns: [],
        source: forumSource('t17', key),
        curatedFields: [],
        offShop: false,
        createdAt: now,
        updatedAt: now,
      });
      const n = i < 3 ? 9 : 8;
      for (let k = 0; k < n; k++) {
        const itemId = new ObjectId();
        itemIds.push(itemId);
        const slug = `${key.slice(4)}-${k}`;
        items.push({
          _id: itemId,
          name: slug,
          slug,
          kind: 'weapon',
          categoryId: _id,
          categoryKey: key,
          categoryName: key,
          shop: 't17',
          curatedFields: key === 't17:machados' && k === 0 ? ['weapon'] : [],
          offShop: false,
          source: forumSource('t17', `${key}:${slug}`),
          createdAt: now,
          updatedAt: now,
        });
      }
    });
    // Other shops, an app item and effects: must survive.
    for (const [topic, nc, ni] of [
      ['t18', 2, 3],
      ['t20', 1, 4],
    ] as const) {
      for (let a = 0; a < nc; a++) {
        const _id = new ObjectId();
        const key = `${topic}:cat${a}`;
        cats.push({
          _id,
          key,
          slug: key,
          name: key,
          topic,
          kind: 'weapon',
          source: forumSource(topic, key),
          updatedAt: now,
        });
        for (let k = 0; k < ni; k++) {
          items.push({
            _id: new ObjectId(),
            name: `${key}-${k}`,
            slug: `${key}-${k}`,
            kind: 'weapon',
            categoryId: _id,
            categoryKey: key,
            categoryName: key,
            shop: topic,
            source: forumSource(topic, `${key}:${k}`),
            updatedAt: now,
          });
        }
      }
    }
    items.push({
      _id: new ObjectId(),
      name: 'App',
      slug: 'app-item',
      kind: 'gear',
      categoryId: new ObjectId(),
      categoryKey: 'app:x',
      categoryName: 'App',
      shop: 'app',
      source: { source: 'app', topic: 'app', post: null, key: 'app:x' },
      updatedAt: now,
    });
    await c.categories.insertMany(cats);
    await c.items.insertMany(items);
    await c.effects.insertMany(
      [1, 2, 3].map((n) => ({ _id: new ObjectId(), name: `fx${n}` }))
    );
    const copy = (id: ObjectId, slot: string) => ({
      itemId: String(id),
      snapshot: snapshotOf('Espada', slot),
      refine: 0,
    });
    await c.players.insertMany([
      {
        _id: new ObjectId(),
        equipment: {
          hand: copy(itemIds[0], 'hand'),
          inventory: [{ ...copy(itemIds[1], 'hand'), qty: 2 }],
        },
      },
      { _id: new ObjectId(), equipment: { head: 'um chapéu de texto' } },
    ]);
  };

  const cleanDir = () => {
    for (const f of fs.readdirSync(backupDir)) {
      fs.rmSync(path.join(backupDir, f), { force: true });
    }
  };

  try {
    await seed();

    await test('dry-run (planWipe) não grava e acha o conjunto', async () => {
      const before = await snapshotState(c);
      const plan = await planWipe(c);
      assert.equal(plan.locks.length, 0, plan.locks.join('; '));
      assert.equal(plan.categories.length, 19);
      assert.equal(plan.items.length, 155);
      assert.equal(await c.items.countDocuments(), 155 + 6 + 4 + 1);
      assert.deepEqual(await snapshotState(c), before);
      assert.equal(fs.readdirSync(backupDir).length, 0);
    });

    await test('Bone Axe-like aparece como curado', async () => {
      const plan = await planWipe(c);
      assert.deepEqual(
        plan.curated.map((x) => [x.slug, x.curatedFields]),
        [['machados-0', ['weapon']]]
      );
    });

    await test('fichas com cópias continuam sanitizando (prova)', async () => {
      const plan = await planWipe(c);
      assert.equal(plan.sheets.length, 1);
      assert.equal(plan.sheets[0].copies.length, 2);
      assert.equal(plan.sheets[0].proof.ok, true);
    });

    await test('contagem diferente trava', async () => {
      await c.items.deleteOne({ slug: 'arcos-0' });
      const plan = await planWipe(c);
      assert.ok(plan.locks.some((l) => l.includes('itens t17: 154')));
      await assert.rejects(applyWipe(c, plan, { backupDir }), /travado/);
      assert.equal(fs.readdirSync(backupDir).length, 0);
      const adjusted = await planWipe(c, { expectItems: 154 });
      assert.equal(adjusted.locks.length, 0, adjusted.locks.join('; '));
      await seed();
    });

    await test('columnDefs presente trava (import v2 já entrou)', async () => {
      await c.categories.updateOne(
        { key: 't17:facas' },
        { $set: { columnDefs: [{ key: 'x' }] } }
      );
      const plan = await planWipe(c);
      assert.ok(plan.locks.some((l) => l.includes('columnDefs')));
      await assert.rejects(applyWipe(c, plan, { backupDir }), /travado/);
      assert.equal(
        await c.items.countDocuments({ 'source.topic': 't17' }),
        155
      );
      await seed();
    });

    await test('categoryKey fora da lista fixa trava', async () => {
      await c.items.updateOne(
        { slug: 'arcos-0' },
        { $set: { categoryKey: 't17:novo' } }
      );
      const plan = await planWipe(c);
      assert.ok(plan.locks.some((l) => l.includes('t17:novo')));
      await seed();
    });

    await test('referência em outra coleção trava', async () => {
      await col('other').insertOne({ ref: String(itemIds[3]) });
      const plan = await planWipe(c);
      assert.equal(plan.otherRefs.length, 1);
      assert.ok(plan.locks.some((l) => l.includes('outras coleções')));
      await col('other').deleteMany({});
    });

    let backupFile = '';
    let beforeApply: Awaited<ReturnType<typeof snapshotState>>;
    await test('apply: backup, apaga só o t17 e verifica', async () => {
      cleanDir();
      beforeApply = await snapshotState(c);
      const plan = await planWipe(c);
      const result = await applyWipe(c, plan, { backupDir });
      assert.equal(result.ok, true, result.failures.join('; '));
      backupFile = result.backupFile;
      assert.ok(backupFile.startsWith(backupDir));
      assert.equal(await c.items.countDocuments({ 'source.topic': 't17' }), 0);
      assert.equal(
        await c.categories.countDocuments({ 'source.topic': 't17' }),
        0
      );
      assert.equal(await c.items.countDocuments(), 6 + 4 + 1);
      assert.equal(await c.categories.countDocuments(), 3);
      assert.equal(await c.effects.countDocuments(), 3);
      const after = await snapshotState(c);
      assert.equal(after.equipmentHash, beforeApply.equipmentHash);
      assert.equal(after.effects.idsHash, beforeApply.effects.idsHash);
      const back = readBackup(backupFile);
      assert.equal(back.categories.length, 19);
      assert.equal(back.items.length, 155);
      assert.ok(back.items[0]._id instanceof ObjectId);
      assert.ok(back.items[0].updatedAt instanceof Date);
    });

    await test('ficha de teste continua sanitizando depois do wipe', async () => {
      const sheet = await c.players.findOne({
        'equipment.hand': { $exists: true },
      });
      const eq = sheet!.equipment as Record<string, unknown>;
      const out = sanitizeEquipment(eq, eq, new Map());
      assert.deepEqual(JSON.stringify(out.hand), JSON.stringify(eq.hand));
      assert.equal((out.inventory as unknown[]).length, 1);
      const plan = await planWipe(c, { expectCategories: 0, expectItems: 0 });
      assert.equal(plan.sheets.length, 0);
    });

    await test('restore recusa se a chave já existe', async () => {
      await c.items.insertOne({
        _id: new ObjectId(),
        slug: 'arcos-0',
        source: forumSource('t17', 'novo'),
      });
      const plan = await planRestore(c, backupFile);
      assert.ok(plan.conflicts.some((x) => x.includes('arcos-0')));
      await assert.rejects(applyRestore(c, plan), /recusada/);
      await c.items.deleteOne({ slug: 'arcos-0' });
    });

    await test('restore devolve tudo igual', async () => {
      const dry = await planRestore(c, backupFile);
      assert.equal(dry.conflicts.length, 0, dry.conflicts.join('; '));
      assert.equal(await c.items.countDocuments({ 'source.topic': 't17' }), 0);
      const result = await applyRestore(c, dry);
      assert.deepEqual(result.failures, []);
      const after = await snapshotState(c);
      assert.deepEqual(after, beforeApply);
      const back = readBackup(backupFile);
      const live = await c.items
        .find({ 'source.topic': 't17' })
        .sort({ slug: 1 })
        .toArray();
      const saved = [...back.items].sort((a, b) =>
        String(a.slug).localeCompare(String(b.slug))
      );
      assert.equal(live.length, 155);
      assert.deepEqual(
        live.map((d) => [String(d._id), d.slug, d.updatedAt]),
        saved.map((d) => [String(d._id), d.slug, d.updatedAt])
      );
    });

    // ─── Hardening: failure paths (each starts from a fresh seed) ───────────
    await test('dry-run mostra o estado de transação', async () => {
      await seed();
      const on = await planWipe(c, { supportsTransactions: true });
      assert.match(formatPlan(on), /Transação: suportada/);
      const off = await planWipe(c, { supportsTransactions: false });
      assert.match(formatPlan(off), /NÃO suportada/);
    });

    await test('apply sem transação exige --allow-no-transaction', async () => {
      await seed();
      cleanDir();
      const plan = await planWipe(c, { supportsTransactions: false });
      await assert.rejects(
        applyWipe(c, plan, { backupDir }),
        /allow-no-transaction/
      );
      assert.equal(
        await c.items.countDocuments({ 'source.topic': 't17' }),
        155
      );
      assert.equal(fs.readdirSync(backupDir).length, 0);
      const ok = await applyWipe(c, plan, {
        backupDir,
        allowNoTransaction: true,
      });
      assert.equal(ok.ok, true, ok.failures.join('; '));
      assert.equal(ok.transaction, false);
    });

    await test('backup não gravável aborta sem apagar', async () => {
      await seed();
      const blocker = path.join(backupDir, 'not-a-dir');
      fs.writeFileSync(blocker, 'x');
      const plan = await planWipe(c);
      await assert.rejects(
        applyWipe(c, plan, { backupDir: path.join(blocker, 'sub') })
      );
      assert.equal(
        await c.items.countDocuments({ 'source.topic': 't17' }),
        155
      );
      assert.equal(
        await c.categories.countDocuments({ 'source.topic': 't17' }),
        19
      );
      fs.rmSync(blocker, { force: true });
    });

    await test('conteúdo mudou sem mudar updatedAt: aborta antes de apagar', async () => {
      await seed();
      cleanDir();
      const plan = await planWipe(c);
      await c.items.updateOne(
        { slug: 'arcos-1' },
        { $set: { name: 'mexido' } }
      );
      await assert.rejects(applyWipe(c, plan, { backupDir }), /novo dry-run/);
      assert.equal(
        await c.items.countDocuments({ 'source.topic': 't17' }),
        155
      );
      assert.equal(fs.readdirSync(backupDir).length, 0);
    });

    await test('falha no meio do delete devolve backup e comando de restore', async () => {
      await seed();
      cleanDir();
      const plan = await planWipe(c);
      const failing = {
        ...c,
        categories: new Proxy(c.categories, {
          get(target, prop) {
            if (prop === 'deleteMany') {
              return async () => {
                throw new Error('falha injetada');
              };
            }
            const v = Reflect.get(target, prop, target);
            return typeof v === 'function' ? v.bind(target) : v;
          },
        }),
      } as IWipeCollections;
      const result = await applyWipe(failing, plan, {
        backupDir,
        allowNoTransaction: true,
      });
      assert.equal(result.ok, false);
      assert.match(result.deleteError ?? '', /falha injetada/);
      assert.ok(result.failures.some((f) => f.includes('falha injetada')));
      assert.ok(result.backupFile.startsWith(backupDir));
      assert.ok(fs.existsSync(result.backupFile));
      assert.equal(
        result.restoreCommand,
        `npm run wipe:t17 -- --restore "${result.backupFile}" --apply`
      );
      assert.ok(result.guidance.some((g) => g.includes(result.restoreCommand)));
      assert.ok(result.guidance.some((g) => g.includes('colisão')));
      // Restore is refused while remnants collide, and works after cleanup.
      const dry = await planRestore(failing, result.backupFile);
      if (result.after && (result.after.stores.t17?.categories ?? 0) > 0) {
        assert.ok(dry.conflicts.length > 0);
        await c.items.deleteMany({ 'source.topic': 't17' });
        await c.categories.deleteMany({ 'source.topic': 't17' });
      }
      const again = await planRestore(c, result.backupFile);
      assert.deepEqual(again.conflicts, []);
      assert.deepEqual((await applyRestore(c, again)).failures, []);
    });

    await test('restore em dry-run não grava', async () => {
      await seed();
      cleanDir();
      const plan = await planWipe(c);
      const done = await applyWipe(c, plan, { backupDir });
      assert.equal(done.ok, true, done.failures.join('; '));
      const before = await snapshotState(c);
      const dry = await planRestore(c, done.backupFile);
      assert.deepEqual(dry.conflicts, []);
      assert.deepEqual(await snapshotState(c), before);
      assert.equal(await c.items.countDocuments({ 'source.topic': 't17' }), 0);
    });

    await test('restore recusa arquivo fora do escopo', async () => {
      await seed();
      cleanDir();
      const plan = await planWipe(c);
      const done = await applyWipe(c, plan, { backupDir });
      const bad = readBackup(done.backupFile);
      const stranger = {
        ...bad.items[0],
        source: forumSource('t18', 'outra'),
      };
      const file = path.join(backupDir, 'forged.json');
      fs.writeFileSync(
        file,
        EJSON.stringify(
          { ...bad, items: [stranger, ...bad.items.slice(1)] } as never,
          undefined,
          2,
          { relaxed: false }
        )
      );
      const dry = await planRestore(c, file);
      assert.ok(dry.conflicts.some((x) => x.includes('fora do escopo')));
      await assert.rejects(applyRestore(c, dry), /recusada/);
      assert.equal(await c.items.countDocuments({ 'source.topic': 't17' }), 0);

      const lying = path.join(backupDir, 'lying.json');
      fs.writeFileSync(
        lying,
        EJSON.stringify(
          { ...bad, counts: { categories: 1, items: 1 } } as never,
          undefined,
          2,
          { relaxed: false }
        )
      );
      assert.ok((await planRestore(c, lying)).conflicts.length > 0);
    });

    // ─── Shops mode (t18/t20 here; the seed's t17 must survive) ──────────────
    const SHOPS = ['t18', 't20'];
    const EXPECT = {
      t18: { categories: 2, items: 6 },
      t20: { categories: 1, items: 4 },
    };
    const shopPlan = (extra: Record<string, unknown> = {}) =>
      planWipe(c, { shops: SHOPS, expectShops: EXPECT, ...extra });
    const shopCopy = async (topic: string, withSnapshot = true) => {
      const item = await c.items.findOne({ 'source.topic': topic });
      await c.players.insertOne({
        _id: new ObjectId(),
        equipment: {
          hand: {
            itemId: String(item!._id),
            ...(withSnapshot ? { snapshot: snapshotOf('Lança', 'hand') } : {}),
            refine: 0,
          },
        },
      });
    };

    await test('shops: sem contagem esperada padrão a loja trava', async () => {
      await seed();
      const plan = await planWipe(c, { shops: SHOPS });
      assert.ok(plan.locks.some((l) => l.includes('categorias t18: 2')));
      assert.ok(plan.locks.some((l) => l.includes('itens t20: 4')));
      await assert.rejects(applyWipe(c, plan, { backupDir }), /travado/);
    });

    await test('shops: loja sem contagem conhecida e t17 são recusados', async () => {
      const unknown = await planWipe(c, { shops: ['t99'] });
      assert.ok(unknown.locks.some((l) => l.includes('sem contagem esperada')));
      const t17 = await planWipe(c, { shops: ['t17'] });
      assert.ok(t17.locks.some((l) => l.includes('inválida')));
      const dup = await planWipe(c, { shops: ['t18', 't18'] });
      assert.ok(dup.locks.some((l) => l.includes('repetida')));
    });

    await test('shops: dry-run não grava, lista curadas e fichas', async () => {
      await seed();
      await c.items.updateOne(
        { slug: 't20:cat0-0' },
        { $set: { curatedFields: ['weapon'] } }
      );
      await shopCopy('t20');
      const before = await snapshotState(c);
      const plan = await shopPlan();
      assert.equal(plan.locks.length, 0, plan.locks.join('; '));
      assert.equal(plan.categories.length, 3);
      assert.equal(plan.items.length, 10);
      assert.equal(plan.sheets.length, 1);
      assert.equal(plan.sheets[0].proof.ok, true);
      assert.deepEqual(
        plan.curated.map((x) => x.slug),
        ['t20:cat0-0']
      );
      const text = formatPlan(plan);
      assert.match(text, /Lojas t18, t20: 3 categorias, 10 itens/);
      assert.match(text, /t18: 2 categorias\/6 itens \(esperado 2\/6\)/);
      assert.deepEqual(await snapshotState(c), before);
    });

    await test('shops: cópia sem retrato trava', async () => {
      await shopCopy('t18', false);
      const plan = await shopPlan();
      assert.ok(plan.locks.some((l) => l.includes('sem retrato')));
      await c.players.deleteOne({
        'equipment.hand.snapshot': { $exists: false },
      });
    });

    await test('shops: columnDefs e item não-fórum travam', async () => {
      await c.categories.updateOne(
        { key: 't20:cat0' },
        { $set: { columnDefs: [{ key: 'x' }] } }
      );
      assert.ok((await shopPlan()).locks.some((l) => l.includes('columnDefs')));
      await c.categories.updateOne(
        { key: 't20:cat0' },
        { $unset: { columnDefs: '' } }
      );
      await c.items.updateOne(
        { slug: 't18:cat0-0' },
        { $set: { 'source.source': 'app' } }
      );
      assert.ok(
        (await shopPlan()).locks.some((l) => l.includes('não é do fórum'))
      );
      await c.items.updateOne(
        { slug: 't18:cat0-0' },
        { $set: { 'source.source': 'forum' } }
      );
    });

    await test('shops: item de outra origem na loja alvo (shop) trava', async () => {
      const _id = new ObjectId();
      await c.items.insertOne({
        _id,
        slug: 'intruso',
        shop: 't20',
        categoryKey: 'app:x',
        source: { source: 'app', topic: 'app', post: null, key: 'app:i' },
      });
      assert.ok((await shopPlan()).locks.some((l) => l.includes('intruso')));
      await c.items.deleteOne({ _id });
    });

    await test('shops: referência em outra coleção trava, sheetaudits não', async () => {
      const t20 = await c.items.findOne({ 'source.topic': 't20' });
      await col('other').insertOne({ ref: String(t20!._id) });
      const plan = await shopPlan();
      assert.equal(plan.otherRefs.length, 1);
      assert.ok(plan.locks.some((l) => l.includes('outras coleções')));
      await col('other').deleteMany({});
    });

    let shopsBackup = '';
    let shopsBefore: Awaited<ReturnType<typeof snapshotState>>;
    await test('shops: apply apaga só as lojas, mantém app, efeitos, t17 e fichas', async () => {
      await seed();
      await shopCopy('t20');
      await c.categories.insertOne({
        _id: new ObjectId(),
        key: 'app:cat',
        source: { source: 'app', topic: 'app', post: null, key: 'app:cat' },
      });
      cleanDir();
      shopsBefore = await snapshotState(c);
      const plan = await shopPlan();
      const result = await applyWipe(c, plan, { backupDir });
      assert.equal(result.ok, true, result.failures.join('; '));
      shopsBackup = result.backupFile;
      assert.match(path.basename(shopsBackup), /^items-shops-t18-t20-/);
      assert.match(result.restoreCommand, /^npm run wipe:shops -- --restore/);
      for (const t of SHOPS) {
        assert.equal(await c.items.countDocuments({ 'source.topic': t }), 0);
        assert.equal(
          await c.categories.countDocuments({ 'source.topic': t }),
          0
        );
      }
      assert.equal(
        await c.items.countDocuments({ 'source.topic': 't17' }),
        155
      );
      assert.equal(await c.items.countDocuments({ shop: 'app' }), 1);
      assert.equal(await c.categories.countDocuments({ key: 'app:cat' }), 1);
      const after = await snapshotState(c);
      assert.equal(after.equipmentHash, shopsBefore.equipmentHash);
      assert.equal(after.effects.idsHash, shopsBefore.effects.idsHash);
      assert.equal(after.effects.count, 3);
      const back = readBackup(shopsBackup);
      assert.deepEqual(back.topics, SHOPS);
      assert.equal(back.items.length, 10);
      assert.equal(back.categories.length, 3);
    });

    await test('shops: restore devolve tudo igual e recusa colisão', async () => {
      await c.items.insertOne({
        _id: new ObjectId(),
        slug: 't18:cat0-0',
        source: forumSource('t18', 'novo'),
      });
      const clash = await planRestore(c, shopsBackup);
      assert.ok(clash.conflicts.some((x) => x.includes('t18:cat0-0')));
      await assert.rejects(applyRestore(c, clash), /recusada/);
      await c.items.deleteOne({ slug: 't18:cat0-0' });
      const dry = await planRestore(c, shopsBackup);
      assert.deepEqual(dry.conflicts, []);
      const done = await applyRestore(c, dry);
      assert.deepEqual(done.failures, []);
      assert.deepEqual(await snapshotState(c), shopsBefore);
    });

    await test('shops: restore recusa arquivo com tópico fora de --shops', async () => {
      const bad = readBackup(shopsBackup);
      const wipe = await shopPlan();
      await applyWipe(c, wipe, { backupDir });
      const forged = path.join(backupDir, 'forged-shops.json');
      fs.writeFileSync(
        forged,
        EJSON.stringify(
          {
            ...bad,
            items: [
              { ...bad.items[0], source: forumSource('t17', 'x') },
              ...bad.items.slice(1),
            ],
          } as never,
          undefined,
          2,
          { relaxed: false }
        )
      );
      const dry = await planRestore(c, forged);
      assert.ok(dry.conflicts.some((x) => x.includes('fora do escopo')));
      const noT17 = path.join(backupDir, 'bad-topics.json');
      fs.writeFileSync(
        noT17,
        EJSON.stringify({ ...bad, topics: ['t17'] } as never, undefined, 2, {
          relaxed: false,
        })
      );
      await assert.rejects(planRestore(c, noT17), /inválido/);
    });

    await test('shops: contagem ajustada por loja (--expect) destrava só aquele número', async () => {
      await seed();
      await c.items.deleteOne({ slug: 't18:cat0-0' });
      assert.ok(
        (await shopPlan()).locks.some((l) => l.includes('itens t18: 5'))
      );
      const ok = await shopPlan({
        expectShops: { ...EXPECT, t18: { categories: 2, items: 5 } },
      });
      assert.deepEqual(ok.locks, []);
    });
  } finally {
    await cleanup();
    await disconnectDB();
  }
  console.log(`\n${passed} testes ok`);
}

main().catch(async (error) => {
  console.error(error);
  process.exitCode = 1;
  await disconnectDB();
});
