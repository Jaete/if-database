import 'dotenv/config';
import { readFile, writeFile } from 'fs/promises';
import mongoose from 'mongoose';
import path from 'path';
import { connectDB } from '../lib/db';
import ImageModel from '../db/images/images';
import { createImage } from '../services/image.service';

// Uploads the forum skin artwork into the `images` collection. Idempotent:
// names already recorded in forum-images.json (and still in the DB) are kept.
const SOURCE_DIR =
  process.env.FORUM_IMAGES_DIR ??
  '/tmp/claude-1000/s/867703734484/scratchpad/site/img';
const NAMES = ['book', 'sykar', 'festival', 'footer', 'logo'];
const OUT = path.join(__dirname, 'forum-images.json');
const PROD = 'https://if-database.onrender.com';

async function main() {
  await connectDB();
  console.log(`Banco: ${mongoose.connection.name}`);

  let map: Record<string, string> = {};
  try {
    map = JSON.parse(await readFile(OUT, 'utf8'));
  } catch {}

  for (const name of NAMES) {
    if (map[name] && (await ImageModel.exists({ _id: map[name] }))) continue;
    const buffer = await readFile(path.join(SOURCE_DIR, `${name}.webp`));
    // Large maxSide: the art is already small; withoutEnlargement keeps size.
    const { id } = await createImage(buffer, 'jaete', { maxSide: 4000 });
    map[name] = id;
  }

  await writeFile(OUT, JSON.stringify(map, null, 2) + '\n');
  for (const [name, id] of Object.entries(map)) {
    console.log(`${name} -> ${id} -> ${PROD}/api/images/${id}`);
  }
  await mongoose.disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
