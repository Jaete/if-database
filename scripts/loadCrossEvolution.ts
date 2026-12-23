import 'dotenv/config';
import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

import { connectDB, disconnectDB } from '../lib/db';
import CrossEvolutionModel from '../db/crossEvolutions/crossEvolutions';
import { toPublicEvolution, type ICrossEvolution } from '../lib/crossEvolution';
import { originBySlug } from '../lib/originCities';
import { parseBonusOverride } from '../lib/raceRules';

/**
 * Creates or updates one cross-race evolution from a JSON file in `novas-racas/`
 * (outside git: the content never goes into the repository). Writes only the
 * fields that differ.
 *
 * Dry run by default (shows before/after); idempotent.
 *
 *   npx tsx ./scripts/loadCrossEvolution.ts                     # simulation
 *   npx tsx ./scripts/loadCrossEvolution.ts --apply             # writes
 *   npx tsx ./scripts/loadCrossEvolution.ts other.json --apply  # another file
 */

const DIR = process.env.RACAS_DIR ?? path.join(__dirname, '..', 'novas-racas');

async function main() {
  const apply = process.argv.includes('--apply');
  const file =
    process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'amazona.json';
  const data = JSON.parse(
    fs.readFileSync(path.join(DIR, file), 'utf8')
  ) as ICrossEvolution;

  if (!data.slug || !data.name) throw new Error('Faltam slug e name.');
  if (!data.trigger || !originBySlug(data.trigger.origin)) {
    throw new Error(`Origem desconhecida: ${data.trigger?.origin}`);
  }
  if (data.trigger.sex !== 'F' && data.trigger.sex !== 'M') {
    throw new Error(`Sexo inválido: ${data.trigger.sex}`);
  }
  if (
    data.abilityBonusOverride &&
    !parseBonusOverride(data.abilityBonusOverride)?.fixed
  ) {
    throw new Error(`Bônus inválido: ${data.abilityBonusOverride}`);
  }

  await connectDB();
  const stored = await CrossEvolutionModel.findOne({
    slug: data.slug,
  }).lean<ICrossEvolution>();

  // Absent fields come back from the database as undefined or empty.
  const flat = (doc: ICrossEvolution) =>
    JSON.parse(
      JSON.stringify({ ...toPublicEvolution(doc), trigger: doc.trigger })
    ) as Record<string, unknown>;
  const before = stored ? flat(stored) : {};
  const set: Record<string, unknown> = {};
  for (const [field, next] of Object.entries(flat(data))) {
    if (isDeepStrictEqual(before[field], next)) continue;
    set[field] = next;
    console.log(
      `\n── ${field}\n- ${JSON.stringify(before[field]) ?? '(vazio)'}\n+ ${JSON.stringify(next, null, 2)}`
    );
  }

  console.log(
    `\n${stored ? 'Atualização' : 'Registro novo'}: ${data.slug} (${Object.keys(set).length} campo(s)).`
  );
  if (Object.keys(set).length === 0) {
    console.log('Nada a gravar.');
  } else if (!apply) {
    console.log('Simulação: nada gravado. Use --apply para gravar.');
  } else {
    await CrossEvolutionModel.updateOne(
      { slug: data.slug },
      { $set: set },
      { upsert: true, runValidators: true }
    );
    console.log(`✓ Gravado: ${Object.keys(set).join(', ')}.`);
  }
  await disconnectDB();
}

main().catch(async (error) => {
  console.error(error);
  await disconnectDB();
  process.exit(1);
});
