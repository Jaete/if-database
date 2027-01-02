import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { getConnectionString } from '../lib/db';
import CharacterClassModel from '../db/classes/classes';
import ImageModel from '../db/images/images';
import RaceModel from '../db/races/races';
import type { IClassKit } from '../db/classes/classKit.d';
import { buildClassDoc, removedIds, type IClassOverlay } from '../lib/classDoc';
import { ACTIVATION_NAMES } from '../lib/classDoc/activation';
import {
  imagesOf,
  importClassKit,
  restoreClass,
  type IClassImportConfig,
} from '../services/classImport.service';
import {
  createImage,
  deleteUnreferencedImages,
} from '../services/image.service';

/**
 * Imports a class document (markdown + overlay) straight into `classes`, the
 * only source of truth of a class. Never touches sheets or progression.
 *
 *   npx tsx ./scripts/importClassDoc.ts guerreiro            # dry (default)
 *   npx tsx ./scripts/importClassDoc.ts guerreiro --apply
 *   npx tsx ./scripts/importClassDoc.ts guerreiro --apply --open
 *   npx tsx ./scripts/importClassDoc.ts cavaleiro --replace [--apply]
 *   npx tsx ./scripts/importClassDoc.ts cavaleiro --restore <file> [--apply]
 *   ... --verbose             lists every pending item and ignored line
 *   ... --allow-removed-ids   lets --apply drop ids the class has
 *
 * `--replace` swaps an edition 1 class of the same slug for the 2.0 one, in a
 * single write that keeps `_id`, `slug` and `createdAt`; it is refused while
 * any sheet is linked to the old class. `--restore` writes back the `classes`
 * documents of a backup file.
 */

/** The classes --apply may write; any other document is dry run only. */
const IMPORTABLE: Record<string, IClassImportConfig> = {
  guerreiro: { replaces: 'guerreiros' },
  cavaleiro: { replacesSameSlug: true },
  espadachim: { replacesSameSlug: true },
  monge: { replacesSameSlug: true },
  atirador: { replacesSameSlug: true },
  arqueiro: { replacesSameSlug: true },
  berserker: { replacesSameSlug: true },
  'mago-branco': { replacesSameSlug: true },
  druida: { replacesSameSlug: true },
  bardo: { replacesSameSlug: true },
  invocador: { replacesSameSlug: true },
  necromante: { replacesSameSlug: true },
  'cavaleiro-das-trevas': { replacesSameSlug: true },
  clerigo: { replacesSameSlug: true },
  'mago-negro': { replacesSameSlug: true },
  'mago-do-tempo': { replacesSameSlug: true },
};

const DOCS_DIR =
  process.env.CLASSES_DIR ?? path.join(__dirname, '..', 'novas-classes');
const BACKUP_DIR = path.join(__dirname, '..', 'novas-classes', 'backups');
const FLAGS = [
  '--apply',
  '--open',
  '--replace',
  '--verbose',
  '--allow-removed-ids',
];
const ART_HOSTS = ['i.imgur.com', 'i.ibb.co'];
const MAX_ART_BYTES = 10 * 1024 * 1024;

/** Takes over the uploads of the stored class (same source, still stored). */
async function reuseImages(kit: IClassKit, previous?: IClassKit) {
  const stored = new Map(
    (previous ? imagesOf(previous) : [])
      .filter((i) => i.imageId)
      .map((i) => [i.sourceUrl, i])
  );
  for (const image of imagesOf(kit)) {
    const old = stored.get(image.sourceUrl);
    if (old?.imageId && (await ImageModel.exists({ _id: old.imageId }))) {
      image.imageId = old.imageId;
      image.url = old.url;
    }
  }
}

async function download(url: string) {
  const { protocol, hostname } = new URL(url);
  if (protocol !== 'https:' || !ART_HOSTS.includes(hostname)) {
    throw new Error(`origem não permitida (${hostname})`);
  }
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length > MAX_ART_BYTES) throw new Error('passa de 10 MB');
  return buffer;
}

/** A failed image keeps its source URL, and the import is then refused. */
async function uploadImages(kit: IClassKit, created: string[]) {
  for (const image of imagesOf(kit).filter((i) => !i.imageId)) {
    try {
      // Shown at about 715px wide: twice that for dense screens, never cropped.
      const { id } = await createImage(
        await download(image.sourceUrl),
        'jaete',
        { maxSide: 1440, quality: 80 }
      );
      created.push(id);
      image.imageId = id;
      image.url = `/api/images/${id}`;
    } catch (error) {
      console.log(`  ⚠ imagem ${image.alt}: ${String(error)}`);
    }
  }
}

/**
 * The selector art is a field of the class, not of the kit, and may be changed
 * on screen: it is only sent when the class has none.
 */
async function sendCardImage(slug: string, url: string, apply: boolean) {
  const stored = await CharacterClassModel.findOne({ slug })
    .select('cardImage')
    .lean<{ cardImage?: string }>();
  if (stored?.cardImage) {
    console.log(`\nArte do card: mantida (${stored.cardImage}).`);
    return;
  }
  console.log(`\nArte do card: ${apply ? 'enviar' : 'será enviada'} (${url}).`);
  if (!apply) return;
  const { id } = await createImage(await download(url), 'jaete', {
    maxSide: 1440,
    quality: 80,
  });
  try {
    await CharacterClassModel.updateOne(
      { slug },
      { $set: { cardImage: `/api/images/${id}` } },
      { runValidators: true }
    );
    console.log(`Arte do card gravada: /api/images/${id}.`);
  } finally {
    await deleteUnreferencedImages([id]);
  }
}

async function checkRaces(kit: IClassKit) {
  const races = await RaceModel.find()
    .select('slug subraces.slug')
    .lean<{ slug: string; subraces?: { slug: string }[] }[]>();
  const requirements = [...kit.archetypes, ...kit.powers].flatMap(
    (p) => p.requires ?? []
  );
  return requirements.flatMap((r) =>
    r.kind !== 'race'
      ? []
      : r.anyOf
          .filter(({ race, subrace }) => {
            const found = races.find((x) => x.slug === race);
            return (
              !found ||
              (subrace && !found.subraces?.some((s) => s.slug === subrace))
            );
          })
          .map(({ race, subrace }) => `${race}/${subrace ?? ''}`)
  );
}

async function main() {
  const args = process.argv.slice(2);
  const restoreAt = args.indexOf('--restore');
  const restoreFile = restoreAt < 0 ? undefined : args.splice(restoreAt, 2)[1];
  const apply = args.includes('--apply');
  const verbose = args.includes('--verbose');
  const slug = args.find((a) => !a.startsWith('--'));
  const unknownFlag = args.some(
    (a) => a.startsWith('--') && !FLAGS.includes(a)
  );
  if (
    !slug ||
    !/^[a-z0-9-]+$/.test(slug) ||
    unknownFlag ||
    (restoreAt >= 0 && !restoreFile)
  ) {
    throw new Error(
      'Uso: importClassDoc.ts <classe> [--apply] [--open] [--replace] [--verbose] [--allow-removed-ids] [--restore <arquivo>]'
    );
  }
  const config = IMPORTABLE[slug];
  if (apply && !config) {
    throw new Error(
      `--apply só vale para: ${Object.keys(IMPORTABLE).join(', ')}.`
    );
  }

  await mongoose.connect(getConnectionString(), {
    autoIndex: false,
    autoCreate: false,
  });
  if (restoreFile) {
    return restoreClass(slug, restoreFile, { apply, backupDir: BACKUP_DIR });
  }

  const overlay = JSON.parse(
    fs.readFileSync(path.join(DOCS_DIR, `${slug}.overlay.json`), 'utf8')
  ) as IClassOverlay;
  const source = fs.readFileSync(
    path.join(DOCS_DIR, path.basename(overlay.document ?? '')),
    'utf8'
  );

  const stored = await CharacterClassModel.findOne({ slug })
    .select('+kitBase')
    .lean<{ edition?: number; kit?: IClassKit; kitBase?: IClassKit }>();
  // The document as last imported, without the screen edits.
  const previous =
    stored?.edition === 2 ? (stored.kitBase ?? stored.kit) : undefined;
  if (overlay.cardImage) {
    const { url, quote } = overlay.cardImage;
    if (!source.includes(quote) || !source.includes(url)) {
      throw new Error('cardImage: trecho ou endereço fora do documento.');
    }
  }
  const result = buildClassDoc(source, overlay, { previous: previous?.powers });
  const { kit, issues, counts, pendings, review, ignored, unclassified } =
    result;
  const { limitHints } = result;

  console.log('Contagens:');
  for (const [key, value] of Object.entries(counts)) {
    if (key.startsWith('activation:')) continue;
    const expected = overlay.expected?.[key];
    console.log(
      `  ${key}: ${value}${expected === undefined ? '' : ` (esperado ${expected})`}`
    );
  }
  console.log('\nAtivação:');
  const groups: Record<string, string> = {
    ...ACTIVATION_NAMES,
    alternative: 'Alternativas ("ou")',
    parts: 'Componentes separados ("e")',
    variable: 'Variável',
    feature: 'Característica (não é ativação)',
    none: 'Sem ativação definida',
  };
  for (const [group, label] of Object.entries(groups)) {
    console.log(`  ${label}: ${counts[`activation:${group}`] ?? 0}`);
  }
  console.log(
    `\nSem ativação definida: ${unclassified.length} (ref | id | nome | rótulo | motivo)`
  );
  for (const u of unclassified) {
    console.log(
      `  ${u.target} | ${u.id} | ${u.name} | ${u.label ?? '—'} | ${u.text}`
    );
  }
  console.log(
    `\nTexto com limite e sem "limits": ${limitHints.length} (ref | id | nome | trecho)`
  );
  for (const h of limitHints) {
    console.log(`  ${h.target} | ${h.id} | ${h.name} | ${h.excerpt}`);
  }
  for (const i of issues) {
    console.log(
      `  ${i.level === 'error' ? '✗' : '⚠'} ${i.where}${i.line ? ` (linha ${i.line})` : ''}: ${i.message}`
    );
  }
  console.log(`\nLinhas ignoradas: ${ignored.length}`);
  if (verbose) {
    for (const l of ignored) {
      console.log(`  ${l.line} [${l.reason}] ${l.text.slice(0, 70)}`);
    }
  }
  console.log(`\nPendências do documento (não bloqueiam): ${pendings.length}`);
  const byText = new Map<string, string[]>();
  for (const p of pendings) {
    byText.set(p.text, [...(byText.get(p.text) ?? []), p.target]);
  }
  for (const [text, targets] of byText) {
    console.log(`  ${verbose ? targets.join(', ') : targets.length}: ${text}`);
  }
  console.log(`\nRevisão editorial: ${review.length}`);
  for (const r of review) console.log(`  ${r.target}: ${r.excerpt}`);

  if (!kit || kit.slug !== slug || issues.some((i) => i.level === 'error')) {
    console.log('\nCom erros: nada gravado.');
    process.exitCode = 1;
    return;
  }
  const unknown = await checkRaces(kit);
  if (unknown.length) {
    console.log(`\nRaças inexistentes no banco: ${unknown.join(', ')}`);
    process.exitCode = 1;
    return;
  }

  const removed = removedIds(previous, kit);
  if (removed.length) {
    console.log(`\nIds da classe que sumiriam: ${removed.length}`);
    for (const id of removed) console.log(`  ${id}`);
    if (apply && !args.includes('--allow-removed-ids')) {
      console.log(
        'Nada gravado. Se a remoção ou renomeação é intencional, repita com --allow-removed-ids.'
      );
      process.exitCode = 1;
      return;
    }
  }

  await reuseImages(kit, previous);
  const created: string[] = [];
  try {
    const done = await importClassKit(slug, kit, config ?? {}, {
      apply,
      open: args.includes('--open'),
      replace: args.includes('--replace'),
      backupDir: BACKUP_DIR,
      upload: (draft) => uploadImages(draft, created),
    });
    if (!done) process.exitCode = 1;
    else if (overlay.cardImage) {
      await sendCardImage(slug, overlay.cardImage.url, apply);
    }
  } finally {
    // Only what no document ended up using goes.
    await deleteUnreferencedImages(created);
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
