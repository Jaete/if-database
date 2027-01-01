/**
 * Re-import protection against the REAL database, with `zz-import-*` records
 * removed before and after. `ALLOW_DB_TESTS=1 npx tsx __tests__/deityImport.db.test.ts`
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import Deity from '../db/deities/deities';
import type IDeity from '../db/deities/deity';
import DeificOrder from '../db/deificOrders/deificOrders';
import type IDeificOrder from '../db/deificOrders/deificOrder';
import { getConnectionString } from '../lib/db';
import { saveImportedOrder } from '../services/deificOrder.service';
import { saveImportedDeity } from '../services/deity.service';

if (process.env.ALLOW_DB_TESTS !== '1') {
  console.error('Recusado: este teste grava no banco. Use ALLOW_DB_TESTS=1.');
  process.exit(1);
}

const slug = 'zz-import-deity';

const deity = (summary = 'Deusa do teste.'): IDeity => ({
  slug,
  name: 'Zz Teste',
  summary,
  category: 'novo',
  sections: [{ key: 'historia', title: 'História', text: 'Texto.' }],
  titles: [],
  portfolio: [],
  allies: { text: '', refs: [] },
  rivals: { text: '', refs: [] },
  divineTrait: {
    name: 'Traço',
    text: 'Sabor.',
    effect: 'Efeito.',
    legacy: true,
    needsReview: true,
  },
  domains: [],
  subdomains: [],
  favoriteWeapons: [],
});

const order = (presentation = 'Ordem.'): IDeificOrder => ({
  slug: 'zz-import-order',
  name: 'Zz Ordem',
  deitySlug: slug,
  classSlug: 'clerigo',
  presentation,
  grantedSpells: [],
  aspects: [],
});

const clean = async () => {
  await Deity.deleteMany({ slug });
  await DeificOrder.deleteMany({ deitySlug: slug });
};

const summaryNow = async () => (await Deity.findOne({ slug }))?.summary;

let failed = 0;
const test = async (name: string, fn: () => Promise<void>) => {
  try {
    await clean();
    await fn();
    console.log(`  ✓ ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`  ✗ ${name}\n`, error);
  }
};

async function main() {
  await mongoose.connect(getConnectionString());

  await test('creates, repeats and follows a changed source', async () => {
    assert.equal((await saveImportedDeity(deity())).result, 'created');
    assert.equal((await saveImportedDeity(deity())).result, 'unchanged');
    assert.equal((await saveImportedDeity(deity('Novo.'))).result, 'updated');
    assert.equal(await summaryNow(), 'Novo.');
  });

  await test('keeps an edited record unless forced', async () => {
    await saveImportedDeity(deity());
    await Deity.updateOne({ slug }, { $set: { summary: 'Editado.' } });
    assert.equal((await saveImportedDeity(deity())).result, 'kept');
    assert.equal(await summaryNow(), 'Editado.');
    const forced = await saveImportedDeity(deity(), { force: true });
    assert.equal(forced.result, 'updated');
    assert.equal(await summaryNow(), 'Deusa do teste.');
  });

  await test('keeps an approved Divine Trait', async () => {
    await saveImportedDeity(deity());
    await Deity.updateOne(
      { slug },
      { $set: { 'divineTrait.needsReview': false } }
    );
    const again = await saveImportedDeity(deity('Novo.'));
    assert.equal(again.result, 'kept');
    assert.match(again.reason ?? '', /aprovado/);
    const stored = await Deity.findOne({ slug });
    assert.equal(stored?.divineTrait?.needsReview, false);
  });

  await test('a record without hash is adopted only if equal', async () => {
    await Deity.create(deity());
    assert.equal((await saveImportedDeity(deity('Novo.'))).result, 'kept');
    assert.equal((await saveImportedDeity(deity())).result, 'unchanged');
    assert.equal((await saveImportedDeity(deity('Novo.'))).result, 'updated');
  });

  await test('a dry run writes nothing', async () => {
    const preview = await saveImportedDeity(deity(), { dryRun: true });
    assert.equal(preview.result, 'created');
    assert.equal(await Deity.countDocuments({ slug }), 0);
  });

  await test('keeps an edited order unless forced', async () => {
    assert.equal((await saveImportedOrder(order())).result, 'created');
    await DeificOrder.updateOne(
      { deitySlug: slug },
      { $set: { presentation: 'Editada.' } }
    );
    assert.equal((await saveImportedOrder(order())).result, 'kept');
    const forced = await saveImportedOrder(order(), { force: true });
    assert.equal(forced.result, 'updated');
  });

  await clean();
  await mongoose.disconnect();
  if (failed) process.exit(1);
}

main().catch(async (error) => {
  console.error(error);
  await mongoose.disconnect();
  process.exit(1);
});
