import 'dotenv/config';
import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

import { connectDB, disconnectDB } from '../lib/db';
import RaceModel from '../db/races/races';
import HybridRowModel from '../db/hybridMatrix/hybridRows';
import type { IHybridRow } from '../db/hybridMatrix/hybridRow.d';
import { checkMatrix, type IMatrixRace } from '../lib/hybrid/matrix';
import {
  bindMatrix,
  countClasses,
  coverageErrors,
  parseMatrixDoc,
  type IMatrixMeta,
} from '../lib/hybrid/matrixDoc';
import { getHybridRows } from '../services/hybridMatrix.service';

/**
 * Loads the hybrid heritage matrix into its own collection. Both inputs are
 * confidential and live in the gitignored `novas-racas/`:
 *   - the matrix document (.md);
 *   - `mesticos-matriz.meta.json`, the hand-derived requirements, flags and
 *     speeds, keyed by row id.
 *
 * Dry run by default; refuses to write on any error.
 *
 *   npx tsx ./scripts/loadHybridMatrix.ts           # dry run
 *   npx tsx ./scripts/loadHybridMatrix.ts --apply
 */

const DIR = process.env.RACAS_DIR ?? path.join(__dirname, '..', 'novas-racas');
const META_FILE = 'mesticos-matriz.meta.json';
const DOC_PATTERN = /Matriz_Heranca_Hibrida.*\.md$/;

const stable = (value: unknown): string =>
  JSON.stringify(value, (_key, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v).sort(([a], [b]) => a.localeCompare(b))
        )
      : v
  );

async function main() {
  const apply = process.argv.includes('--apply');
  const docs = fs.readdirSync(DIR).filter((f) => DOC_PATTERN.test(f));
  if (docs.length !== 1) {
    throw new Error(
      `Esperava um documento da matriz em ${DIR}, há ${docs.length}.`
    );
  }
  const doc = parseMatrixDoc(fs.readFileSync(path.join(DIR, docs[0]), 'utf8'));
  const meta = JSON.parse(
    fs.readFileSync(path.join(DIR, META_FILE), 'utf8')
  ) as IMatrixMeta;

  await connectDB();
  const races = await RaceModel.find().lean<IMatrixRace[]>();
  const bound = bindMatrix(doc.rows, races, meta);
  const { orphans, unclassified } = checkMatrix(bound.rows, races);
  const errors = [...doc.errors, ...coverageErrors(doc), ...bound.errors];

  const counts = countClasses(bound.rows);
  console.log(
    `${docs[0]}\n${counts.total} linhas: ${counts.C} C, ${counts.S} S, ${counts.R} R, ${counts.A} A`
  );
  console.log(
    `com requisito: ${bound.rows.filter((r) => r.requires).length} · com marcação: ${bound.rows.filter((r) => r.flags).length} · com deslocamento: ${bound.rows.filter((r) => r.speed || r.optionSpeed).length} · com concessão: ${bound.rows.filter((r) => r.grants).length}`
  );
  console.log(
    `órfãs: ${orphans.length} · habilidades sem classificação: ${unclassified.length}`
  );
  for (const key of unclassified) {
    console.log(`  ? ${key.race}/${key.subrace ?? '-'}: ${key.name}`);
  }

  const stored = new Map(
    (await getHybridRows()).map((row) => [row.id, stable(row)])
  );
  const added = bound.rows.filter((r) => !stored.has(r.id)).length;
  const changed = bound.rows.filter(
    (r) => stored.has(r.id) && stored.get(r.id) !== stable(r)
  );
  const ids = new Set(bound.rows.map((r) => r.id));
  const removed = [...stored.keys()].filter((id) => !ids.has(id));
  console.log(
    `no banco: ${stored.size} · novas ${added} · alteradas ${changed.length} · removidas ${removed.length}`
  );
  for (const row of changed) console.log(`  ~ ${row.id}`);
  for (const id of removed) console.log(`  - ${id}`);

  if (errors.length > 0) {
    console.log(`\n${errors.length} erro(s); nada gravado.`);
    for (const error of errors) console.log(`  ✗ ${error}`);
    process.exitCode = 1;
  } else if (!apply) {
    console.log('\nSimulação: nada gravado. Use --apply para gravar.');
  } else if (added + changed.length + removed.length === 0) {
    console.log('\nNada a gravar.');
  } else {
    await HybridRowModel.init();
    // Replaced as a whole: the collection only mirrors the document.
    await HybridRowModel.db.transaction(async (session) => {
      await HybridRowModel.deleteMany({}, { session });
      await HybridRowModel.insertMany(bound.rows as IHybridRow[], {
        session,
      });
    });
    console.log(`\n✓ ${bound.rows.length} linhas gravadas.`);
  }
  await disconnectDB();
}

main().catch(async (error) => {
  console.error(error);
  await disconnectDB();
  process.exit(1);
});
