/**
 * Criação dos talentos que faltam, em coleção temporária (`zz_test_talents`),
 * apagada antes e depois: a coleção `talents` de verdade nunca é tocada.
 * O plano vem de uma cópia fixa (`fixtures/missing-talents-plan.json`, 94 talentos):
 * o `talentos-a-criar.json` da raiz é regerado a cada rodada de curadoria e
 * não serve de base para contagens.
 * Roda com `ALLOW_DB_TESTS=1 npx tsx __tests__/createMissingTalents.db.test.ts`.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import mongoose, { model } from 'mongoose';
import { connectDB, disconnectDB } from '../lib/db';
import TalentDocSchema from '../db/talents/schema';
import type ITalentDoc from '../db/talents/talent.d';
import { buildPlan, type IRawMissing } from '../scripts/missingTalentsPlan';
import { runCreate, runUndo, snapshot } from '../scripts/createMissingTalents';

if (process.env.ALLOW_DB_TESTS !== '1') {
  console.error('Recusado: este teste grava no banco. Use ALLOW_DB_TESTS=1.');
  process.exit(1);
}

(async () => {
  await connectDB();
  const Temp = model<ITalentDoc>(
    'ZzTestTalents',
    TalentDocSchema,
    'zz_test_talents'
  );
  await Temp.deleteMany({});
  try {
    const plan = buildPlan(
      JSON.parse(
        readFileSync('__tests__/fixtures/missing-talents-plan.json', 'utf8')
      ) as IRawMissing[]
    );
    assert.equal(plan.length, 94);

    const dry = await runCreate(plan, Temp, new Set(), false);
    assert.equal(dry.created.length, 94);
    assert.equal((await snapshot(Temp)).total, 0, 'dry-run não grava');

    const first = await runCreate(plan, Temp, new Set(), true);
    assert.equal(first.created.length, 94);
    const snap = await snapshot(Temp);
    assert.equal(snap.total, 94);
    assert.equal(snap.grantGap, 94);
    assert.equal(
      snap.classScoped,
      plan.filter((t) => t.scope === 'class').length
    );

    const again = await runCreate(plan, Temp, new Set(), true);
    assert.equal(again.created.length, 0, 'idempotente por slug');
    const byName = await runCreate(plan, Temp, new Set(['mobilidade']), true);
    assert.equal(byName.created.length, 0);
    assert.equal((await snapshot(Temp)).total, 94);

    const doc = await Temp.findOne({
      slug: 'tiro-certeiro',
    }).lean<ITalentDoc>();
    assert.equal(doc?.source, 'grant-gap');
    assert.equal(doc?.classSlug, undefined, 'geral sem classSlug');
    const klass = await Temp.findOne({ slug: 'armeiro' }).lean<ITalentDoc>();
    assert.equal(klass?.classSlug, 'atirador');
    console.log('  ok  createMissingTalents (94 criados, idempotente)');

    // Undo: referenciado e editado são pulados; o resto é apagado.
    const used = 'tiro-certeiro';
    const edited = 'armeiro';
    await Temp.updateOne(
      { slug: edited },
      { $set: { description: 'editado pela staff' } }
    );
    const usage = async (d: ITalentDoc) =>
      d.slug === used ? 'escolhido em uma ficha' : null;
    const dryUndo = await runUndo(Temp, usage, false);
    assert.equal(dryUndo.deleted.length, 92);
    assert.equal((await snapshot(Temp)).total, 94, 'dry-run não apaga');
    const undone = await runUndo(Temp, usage, true);
    assert.deepEqual(undone.skipped.map((x) => x.why).sort(), [
      'editado pela staff',
      'escolhido em uma ficha',
    ]);
    const left = (await Temp.find({}).select('slug').lean<ITalentDoc[]>())
      .map((d) => d.slug)
      .sort();
    assert.deepEqual(left, [edited, used].sort());
    console.log('  ok  undo pula o usado e o editado');
  } finally {
    await Temp.deleteMany({});
    await mongoose.connection.dropCollection('zz_test_talents').catch(() => {});
    await disconnectDB();
  }
})().catch((e) => {
  console.error('FAIL', e);
  process.exit(1);
});
