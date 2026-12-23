import 'dotenv/config';
import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

import { connectDB, disconnectDB } from '../lib/db';
import RaceModel from '../db/races/races';
import type { IRaceChoiceRule } from '../db/races/race.d';

/**
 * Replaces the mixed race texts with the ones in
 * `novas-racas/mesticos-textos.json` (outside git). Only touches the texts and
 * the choice rules; the stored point budget is kept and the old `count` goes.
 *
 * Dry run by default (shows before/after); idempotent.
 *
 *   npx tsx ./scripts/updateMesticoTexts.ts           # simulation
 *   npx tsx ./scripts/updateMesticoTexts.ts --apply   # writes
 */

const SLUG = 'mesticos';
const DIR = process.env.RACAS_DIR ?? path.join(__dirname, '..', 'novas-racas');
const FILE = 'mesticos-textos.json';
const TEXT_FIELDS = [
  'summary',
  'history',
  'physical',
  'alignment',
  'speed',
] as const;

type TTexts = Partial<Record<(typeof TEXT_FIELDS)[number], string>> & {
  choiceRules: Pick<IRaceChoiceRule, 'kind' | 'name' | 'description'>[];
};

async function main() {
  const apply = process.argv.includes('--apply');
  const texts = JSON.parse(
    fs.readFileSync(path.join(DIR, FILE), 'utf8')
  ) as TTexts;

  await connectDB();
  const race = await RaceModel.findOne({ slug: SLUG }).lean();
  if (!race) throw new Error(`Raça "${SLUG}" não encontrada.`);

  const stored = (race.choiceRules ?? []) as IRaceChoiceRule[];
  const kinds = (rules: { kind: string }[]) =>
    rules
      .map((r) => r.kind)
      .sort()
      .join(', ');
  // The rules themselves decide what the race is: only their texts change.
  if (kinds(stored) !== kinds(texts.choiceRules)) {
    throw new Error(
      `Regras no banco (${kinds(stored)}) diferem das do arquivo (${kinds(texts.choiceRules)}).`
    );
  }
  const choiceRules = texts.choiceRules.map((rule) => {
    const points = stored.find((r) => r.kind === rule.kind)?.points;
    return { ...rule, ...(points ? { points } : {}) };
  });

  const set: Record<string, unknown> = {};
  for (const field of TEXT_FIELDS) {
    const next = texts[field];
    if (next === undefined || next === race[field]) continue;
    set[field] = next;
    console.log(`\n── ${field}\n- ${race[field] ?? '(vazio)'}\n+ ${next}`);
  }
  if (!isDeepStrictEqual(stored, choiceRules)) {
    set.choiceRules = choiceRules;
    console.log(
      `\n── choiceRules (antes)\n${JSON.stringify(stored, null, 2)}\n── choiceRules (depois)\n${JSON.stringify(choiceRules, null, 2)}`
    );
  }

  if (Object.keys(set).length === 0) {
    console.log('Nada a gravar.');
  } else if (!apply) {
    console.log('\nSimulação: nada gravado. Use --apply para gravar.');
  } else {
    await RaceModel.updateOne(
      { slug: SLUG },
      { $set: set },
      { runValidators: true }
    );
    console.log(`\n✓ Gravado: ${Object.keys(set).join(', ')}.`);
  }
  await disconnectDB();
}

main().catch(async (error) => {
  console.error(error);
  await disconnectDB();
  process.exit(1);
});
