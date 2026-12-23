import 'dotenv/config';
import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

import { connectDB, disconnectDB } from '../lib/db';
import RaceModel from '../db/races/races';
import { checkMatrix, type IMatrixRace } from '../lib/hybrid/matrix';
import { getHybridRows } from '../services/hybridMatrix.service';

/**
 * Read only: matrix rows that point to no trait and traits with no
 * classification. Exits with 1 when there is any, or the matrix is empty.
 *
 *   npx tsx ./scripts/checkHybridMatrix.ts
 */
async function main() {
  await connectDB();
  const rows = await getHybridRows();
  const races = await RaceModel.find().lean<IMatrixRace[]>();
  const { orphans, unclassified } = checkMatrix(rows, races);

  console.log(
    `${rows.length} linhas na matriz · ${orphans.length} órfãs · ${unclassified.length} habilidades sem classificação`
  );
  for (const row of orphans) {
    console.log(
      `  - órfã ${row.id}: ${row.race}/${row.subrace ?? '-'}: ${row.trait}`
    );
  }
  for (const key of unclassified) {
    console.log(`  ? ${key.race}/${key.subrace ?? '-'}: ${key.name}`);
  }

  if (rows.length === 0 || orphans.length || unclassified.length) {
    process.exitCode = 1;
  }
  await disconnectDB();
}

main().catch(async (error) => {
  console.error(error);
  await disconnectDB();
  process.exit(1);
});
