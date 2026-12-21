import 'dotenv/config';
import { readdir, readFile, writeFile } from 'fs/promises';
import mongoose from 'mongoose';
import path from 'path';
import { connectDB } from '../lib/db';
import ImageModel from '../db/images/images';
import { createImage } from '../services/image.service';

// Downloads the race art (Imgur) listed in novas-racas/*.md, converts it to
// WebP and stores it in the `images` collection. The art has an embedded frame
// and title, so it is never cropped: big maxSide, high quality.
// Flags: --dry (no writes), --force (redo ids already in the map).
const DOCS_DIR = path.join(__dirname, '..', 'novas-racas');
const OUT = path.join(__dirname, 'data', 'race-art.json');
const EXPECTED = 46;
const ID_RE = /[A-Z]{3}-(?:[A-Z]{3}-)?IM\d\d/;
const URL_RE = /https:\/\/i\.imgur\.com\/[A-Za-z0-9]+\.\w+/;

type Entry = { url: string; imageId: string; width: number; height: number };
const dry = process.argv.includes('--dry');
const force = process.argv.includes('--force');

async function readSources() {
  const sources = new Map<string, string>();
  const files = (await readdir(DOCS_DIR)).filter((f) => f.endsWith('.md'));
  for (const file of files.sort()) {
    const text = await readFile(path.join(DOCS_DIR, file), 'utf8');
    for (const line of text.split('\n')) {
      if (!line.trimStart().startsWith('|')) continue;
      const id = line.match(ID_RE)?.[0];
      const url = line.match(URL_RE)?.[0];
      if (!id || !url) continue;
      if (sources.has(id) && sources.get(id) !== url) {
        throw new Error(`${id} aparece com duas URLs diferentes`);
      }
      sources.set(id, url);
    }
  }
  if (sources.size !== EXPECTED) {
    throw new Error(`Esperava ${EXPECTED} imagens, achei ${sources.size}`);
  }
  return sources;
}

async function download(url: string) {
  let lastError: unknown;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (error) {
      lastError = error;
      await new Promise((r) => setTimeout(r, 1000 * attempt));
    }
  }
  throw new Error(`Falha ao baixar ${url}: ${String(lastError)}`);
}

async function main() {
  const sources = await readSources();
  console.log(`${sources.size} imagens encontradas nos documentos.`);
  if (!dry) await connectDB();

  let map: Record<string, Entry> = {};
  try {
    map = JSON.parse(await readFile(OUT, 'utf8'));
  } catch {}

  let totalOriginal = 0;
  let totalWebp = 0;
  const problems: string[] = [];

  for (const [id, url] of sources) {
    try {
      if (
        !dry &&
        !force &&
        map[id] &&
        (await ImageModel.exists({ _id: map[id].imageId }))
      ) {
        console.log(`${id} já gravada, pulando`);
        continue;
      }
      const original = await download(url);
      let line: string;
      if (dry) {
        const sharp = (await import('sharp')).default;
        const { data, info } = await sharp(original)
          .rotate()
          .resize({
            width: 2000,
            height: 2000,
            fit: 'inside',
            withoutEnlargement: true,
          })
          .webp({ quality: 90 })
          .toBuffer({ resolveWithObject: true });
        totalWebp += data.length;
        line = `${info.width}x${info.height} webp ${data.length}`;
      } else {
        const r = await createImage(original, 'jaete', {
          maxSide: 2000,
          quality: 90,
        });
        map[id] = { url, imageId: r.id, width: r.width, height: r.height };
        await writeFile(OUT, JSON.stringify(map, null, 2) + '\n');
        totalWebp += r.bytes;
        line = `${r.width}x${r.height} webp ${r.bytes} -> /api/images/${r.id}`;
      }
      totalOriginal += original.length;
      console.log(`${id}: ${line} (original ${original.length})`);
    } catch (error) {
      problems.push(`${id}: ${String(error)}`);
    }
  }

  const mb = (n: number) => (n / 1024 / 1024).toFixed(2);
  console.log(
    `\nOriginal ${mb(totalOriginal)} MB -> WebP ${mb(totalWebp)} MB${dry ? ' (dry, nada gravado)' : ''}`
  );
  if (problems.length) {
    console.error(`\nProblemas:\n${problems.join('\n')}`);
    process.exitCode = 1;
  }
  if (!dry) await mongoose.disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
