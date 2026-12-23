import 'dotenv/config';
import dotenv from 'dotenv';
import path from 'node:path';
import type { Types } from 'mongoose';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

import { connectDB, disconnectDB } from '../lib/db';
import PlayerModel from '../db/players/players';

/**
 * Marks the sheets still being built (blank and draft) to roll their origin.
 * Submitted, returned and approved sheets stay out. Run it only after the code
 * with the origin step is deployed: a marked sheet cannot be submitted without
 * rolling.
 *
 * Dry run by default (lists the sheets); idempotent.
 *
 *   npx tsx ./scripts/markOriginRoll.ts           # simulation
 *   npx tsx ./scripts/markOriginRoll.ts --apply   # writes
 */

const FILTER = {
  status: { $in: ['blank', 'draft'] as const },
  'creation.originRoll': { $ne: true },
  originCity: { $exists: false },
};

async function main() {
  const apply = process.argv.includes('--apply');
  await connectDB();

  const sheets = await PlayerModel.find(FILTER)
    .select('name slug status')
    .lean<
      { _id: Types.ObjectId; name?: string; slug?: string; status: string }[]
    >();
  for (const s of sheets) {
    console.log(
      `- ${s.status.padEnd(5)} ${s.name || '(sem nome)'} · ${s.slug ?? String(s._id)}`
    );
  }
  console.log(`\n${sheets.length} ficha(s) a marcar.`);

  if (sheets.length === 0) {
    console.log('Nada a gravar.');
  } else if (!apply) {
    console.log('Simulação: nada gravado. Use --apply para gravar.');
  } else {
    // The filter goes again: a sheet submitted meanwhile is left alone.
    const result = await PlayerModel.updateMany(
      { ...FILTER, _id: { $in: sheets.map((s) => s._id) } },
      { $set: { 'creation.originRoll': true } }
    );
    console.log(`✓ ${result.modifiedCount} ficha(s) marcada(s).`);
  }
  await disconnectDB();
}

main().catch(async (error) => {
  console.error(error);
  await disconnectDB();
  process.exit(1);
});
