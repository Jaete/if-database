import 'dotenv/config';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { getConnectionString } from '../lib/db';
import ClassDraftModel from '../db/classDrafts/classDrafts';
import ImageModel from '../db/images/images';
import RaceModel from '../db/races/races';
import type { IClassDraftData } from '../db/classDrafts/classDraft.d';
import type { IClassKit, IKitImage } from '../db/classDrafts/classKit.d';
import {
  buildClassDoc,
  diffPaths,
  removedIds,
  type IClassOverlay,
} from '../lib/classDoc';
import { createImage } from '../services/image.service';

/**
 * Imports a class document (markdown + overlay) into `classdrafts`. Never
 * touches `classes`, sheets or progression.
 *
 *   npx tsx ./scripts/importClassDoc.ts guerreiro            # dry (default)
 *   npx tsx ./scripts/importClassDoc.ts guerreiro --apply
 *   ... --verbose   lists every pending item and ignored line
 *   ... --allow-removed-ids   lets --apply drop ids the current draft has
 *   ... --skip-images   writes `classdrafts` only; art keeps its source URL
 *                       and is uploaded by a later run without the flag
 */

const DOCS_DIR =
  process.env.CLASSES_DIR ?? path.join(__dirname, '..', 'novas-classes');
const ART_HOST = 'i.imgur.com';
const MAX_ART_BYTES = 10 * 1024 * 1024;

const sha = (text: string) => createHash('sha256').update(text).digest('hex');
const json = <T>(value: T): T => JSON.parse(JSON.stringify(value));

const imagesOf = (kit: IClassKit) =>
  [kit.image, ...kit.archetypes.map((a) => a.image)].filter(
    (image): image is IKitImage => Boolean(image)
  );

/** Takes over the uploads of the previous draft (same source, still stored). */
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
  if (protocol !== 'https:' || hostname !== ART_HOST) {
    throw new Error(`origem não permitida (${hostname})`);
  }
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length > MAX_ART_BYTES) throw new Error('passa de 10 MB');
  return buffer;
}

/** A failed image keeps its source URL and is retried on the next run. */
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

/** Lists of pieces by identity, so that an insertion is not a change. */
function byIdentity(kit: IClassKit): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(kit).map(([key, value]) => {
      const pieces = value as { ref?: string; id?: string; level?: number }[];
      const keyed =
        Array.isArray(value) &&
        pieces.every((p) => p?.id ?? p?.ref ?? p?.level);
      return [
        key,
        keyed
          ? Object.fromEntries(pieces.map((p) => [p.ref ?? p.id ?? p.level, p]))
          : value,
      ];
    })
  );
}

/** Pieces of the kit that changed, by their stable identity. */
function changedPieces(before: IClassKit | undefined, after: IClassKit) {
  if (!before) return ['(novo)'];
  return [
    ...new Set(
      diffPaths(byIdentity(before), byIdentity(after)).map((p) =>
        p.split('.').slice(0, 2).join(':')
      )
    ),
  ];
}

async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes('--apply');
  const verbose = args.includes('--verbose');
  const allowRemoved = args.includes('--allow-removed-ids');
  const skipImages = args.includes('--skip-images');
  const slug = args.find((a) => !a.startsWith('--'));
  if (!slug || !/^[a-z0-9-]+$/.test(slug)) {
    throw new Error(
      'Uso: importClassDoc.ts <classe> [--apply] [--verbose] [--allow-removed-ids] [--skip-images]'
    );
  }

  const overlayText = fs.readFileSync(
    path.join(DOCS_DIR, `${slug}.overlay.json`),
    'utf8'
  );
  const overlay = JSON.parse(overlayText) as IClassOverlay;
  const source = fs.readFileSync(
    path.join(DOCS_DIR, path.basename(overlay.document ?? '')),
    'utf8'
  );

  await mongoose.connect(getConnectionString());
  const existing = await ClassDraftModel.findOne({
    slug,
  }).lean<IClassDraftData>();
  const result = buildClassDoc(source, overlay, {
    previous: existing?.kit.powers,
  });
  const { kit, issues, counts, pendings, review, ignored } = result;

  console.log('Contagens:');
  for (const [key, value] of Object.entries(counts)) {
    const expected = overlay.expected?.[key];
    console.log(
      `  ${key}: ${value}${expected === undefined ? '' : ` (esperado ${expected})`}`
    );
  }
  for (const i of issues) {
    console.log(
      `  ${i.level === 'error' ? '✗' : '⚠'} ${i.where}${i.line ? ` (linha ${i.line})` : ''}: ${i.message}`
    );
  }
  console.log(`\nLinhas ignoradas: ${ignored.length}`);
  for (const l of ignored) {
    console.log(`  ${l.line} [${l.reason}] ${l.text.slice(0, 70)}`);
  }
  console.log(`\nPendências: ${pendings.length}`);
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

  const removed = removedIds(existing?.kit, kit);
  if (removed.length) {
    console.log(`\nIds do rascunho atual que sumiriam: ${removed.length}`);
    for (const id of removed) console.log(`  ${id}`);
    if (apply && !allowRemoved) {
      console.log(
        'Nada gravado. Se a remoção ou renomeação é intencional, repita com --allow-removed-ids.'
      );
      process.exitCode = 1;
      return;
    }
  }

  await reuseImages(kit, existing?.kit);
  const pendingUploads = imagesOf(kit).filter((i) => !i.imageId).length;
  const changed = changedPieces(existing?.kit, json(kit));
  console.log(
    `\nRascunho atual: ${existing ? `v${existing.version}` : 'nenhum'}; peças diferentes: ${changed.length}; imagens a enviar: ${pendingUploads}`
  );
  if (!apply) {
    console.log('Dry-run: nada gravado. Use --apply para gravar.');
    return;
  }

  const created: string[] = [];
  try {
    if (!skipImages) await uploadImages(kit, created);
    const stored = json(kit);
    const diff = changedPieces(existing?.kit, stored);
    const sourceHash = sha(source);
    const overlayHash = sha(overlayText);
    if (
      existing &&
      !diff.length &&
      existing.sourceHash === sourceHash &&
      existing.overlayHash === overlayHash
    ) {
      console.log('Nada mudou: rascunho mantido.');
    } else {
      const version = (existing?.version ?? 0) + 1;
      await ClassDraftModel.findOneAndUpdate(
        { slug },
        {
          $set: {
            name: stored.name,
            version,
            sourceHash,
            overlayHash,
            kit: stored,
            pendings,
            review,
          },
          $push: {
            history: {
              version,
              at: new Date(),
              docVersion: stored.docVersion,
              sourceHash,
              overlayHash,
              changed: diff,
            },
          },
        },
        { upsert: true, runValidators: true }
      );
      console.log(`Gravado em classdrafts: ${slug} v${version}.`);
    }
  } catch (error) {
    await ImageModel.deleteMany({ _id: { $in: created } });
    throw error;
  }

  const saved = await ClassDraftModel.findOne({
    slug,
  }).lean<IClassDraftData>();
  const mismatches = diffPaths(json(kit), json(saved?.kit));
  console.log(
    mismatches.length
      ? `✗ Releitura diverge em: ${mismatches.join(', ')}`
      : `Releitura confere: ${saved?.kit.powers.length} habilidades/técnicas, ${imagesOf(saved!.kit).filter((i) => i.imageId).length} imagens enviadas.`
  );
  if (mismatches.length) process.exitCode = 1;
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
