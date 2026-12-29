import 'dotenv/config';
import mongoose from 'mongoose';
import { getConnectionString } from '../lib/db';
import CharacterClassModel from '../db/classes/classes';
import SpellModel from '../db/spells/spells';

/**
 * Adds a class to `classIds` of the spells whose `access` names it (the whole
 * class, not one archetype). Only adds: texts, status and other links stay.
 *
 *   npx tsx ./scripts/linkClassSpells.ts mago-branco [--apply]
 */
async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes('--apply');
  const slug = args.find((a) => !a.startsWith('--'));
  if (!slug) throw new Error('Uso: linkClassSpells.ts <classe> [--apply]');
  await mongoose.connect(getConnectionString(), {
    autoIndex: false,
    autoCreate: false,
  });
  const klass = await CharacterClassModel.findOne({ slug })
    .select('_id')
    .lean();
  if (!klass) throw new Error(`Classe "${slug}" não existe.`);
  const listed = {
    access: { $elemMatch: { classSlug: slug, archetypeId: null } },
  };
  const missing = { ...listed, classIds: { $ne: klass._id } };
  console.log(
    `${slug}: ${await SpellModel.countDocuments(listed)} magia(s) com acesso, ${await SpellModel.countDocuments(missing)} sem vínculo.`
  );
  if (!apply) return console.log('Dry-run: nada gravado. Use --apply.');
  const { modifiedCount } = await SpellModel.updateMany(missing, {
    $addToSet: { classIds: klass._id },
  });
  console.log(`${modifiedCount} magia(s) vinculada(s).`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
