/**
 * Adds marks (paragraphs, lists, bold) to spell and class texts that have
 * none, from a list of operations, so the words cannot change by accident.
 *
 *   npx tsx --env-file=.env scripts/formatTexts.ts dump <dir>
 *   npx tsx --env-file=.env scripts/formatTexts.ts apply <dir> [--apply]
 *
 * `dump` writes `lote-N.json` ([{id, text}]) and `exemplos.json`. `apply` reads
 * `ops-*.json` from the same folder: [{id, breaks?, bullets?, bold?, swaps?}],
 * each entry a snippet of the text. `swaps` are the only change of words and
 * are all listed in the output. Dry by default.
 */
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { EJSON } from 'bson';
import type { IClassKit } from '../db/classes/classKit.d';
import CharacterClassModel from '../db/classes/classes';
import SpellModel from '../db/spells/spells';
import { getConnectionString } from '../lib/db';
import { documentValue } from '../lib/classKitEdits';
import { batchKitEdits } from '../lib/classKitEdits/batch';
import { normalize } from '../lib/gameText/normalize';

const BACKUPS = path.join(__dirname, '..', 'novas-classes', 'backups');
const NEW_CLASSES = ['clerigo', 'cavaleiro-das-trevas'];
const LOT_CHARS = 100_000;
const MARKED = /\*\*|^\s*(?:- |#{2,3} |\|)/m;

interface IText {
  id: string;
  text: string;
}

interface IOps {
  id: string;
  breaks?: string[];
  bullets?: string[];
  bold?: string[];
  swaps?: { de: string; para: string }[];
}

const db = () => mongoose.connection.db!;

/** `<slug>|<target>|<field>` of every formattable text of a class. */
function classTexts(slug: string, kit: IClassKit): IText[] {
  const keys = [
    { target: 'class', field: 'presentation' },
    { target: 'class', field: 'rules' },
    ...kit.archetypes.map((a) => ({
      target: `archetype:${a.id}`,
      field: 'description',
    })),
    ...kit.powers.map((p) => ({
      target: `power:${p.id}`,
      field: 'description',
    })),
  ];
  const all = NEW_CLASSES.includes(slug);
  return keys.flatMap((key) => {
    const text = documentValue(kit, key) ?? '';
    const wanted = all
      ? text.length > 120
      : text.length > 350 && !MARKED.test(text) && !text.includes('\n\n');
    return wanted ? [{ id: `${slug}|${key.target}|${key.field}`, text }] : [];
  });
}

async function dump(dir: string) {
  const texts: IText[] = [];
  const classes = await db()
    .collection('classes')
    .find({ edition: 2 })
    .toArray();
  for (const klass of classes) {
    texts.push(...classTexts(klass.slug, klass.kit as IClassKit));
  }
  const spells = await db()
    .collection('spells')
    .find({})
    .sort({ slug: 1 })
    .toArray();
  for (const spell of spells) {
    const text = String(spell.description ?? '');
    if (text.length > 160 && !MARKED.test(text)) {
      texts.push({ id: `spell|${spell.slug}`, text });
    }
  }

  fs.mkdirSync(dir, { recursive: true });
  let lot: IText[] = [];
  let size = 0;
  let count = 0;
  const flush = () => {
    if (!lot.length) return;
    count += 1;
    fs.writeFileSync(
      path.join(dir, `lote-${count}.json`),
      JSON.stringify(lot, null, 1)
    );
    console.log(`lote-${count}.json: ${lot.length} textos, ${size} caracteres`);
    lot = [];
    size = 0;
  };
  for (const text of texts) {
    lot.push(text);
    size += text.text.length;
    if (size >= LOT_CHARS) flush();
  }
  flush();
  const examples = spells
    .map((s) => String(s.description ?? ''))
    .filter((t) => MARKED.test(t) && t.length > 400)
    .slice(0, 5);
  fs.writeFileSync(
    path.join(dir, 'exemplos.json'),
    JSON.stringify(examples, null, 1)
  );
}

/** The words and signs of a text, without marks and spacing. */
const bare = (text: string) =>
  text
    .replace(/\*\*/g, '')
    .replace(/^\s*(?:#{2,3}|-)\s+/gm, '')
    .replace(/\s+/g, '');

/** The formatted text, or why the operations do not fit it. */
function format(text: string, ops: IOps): { value: string } | { why: string } {
  let out = text;
  for (const { de, para } of ops.swaps ?? []) {
    if (!out.includes(de)) return { why: `troca sem trecho: "${de}"` };
    out = out.split(de).join(para);
  }
  const base = bare(out);
  const marks = [
    ...(ops.breaks ?? []).map((at) => ({ at, mark: '\n\n' })),
    ...(ops.bullets ?? []).map((at) => ({ at, mark: '\n- ' })),
  ];
  for (const { at, mark } of marks) {
    const i = out.indexOf(at);
    if (i < 0) return { why: `trecho não encontrado: "${at}"` };
    const head = out.slice(0, i).replace(/[ \t\n]+$/, '');
    out = head ? head + mark + out.slice(i) : mark.trimStart() + out;
  }
  // A list needs a blank line before its first item and after its last.
  const lines = out.split('\n');
  const item = (line?: string) => !!line && /^- /.test(line);
  out = lines
    .flatMap((line, i) => {
      const before = item(line) && lines[i - 1] && !item(lines[i - 1]);
      const after = !item(line) && line && item(lines[i - 1]);
      return before || after ? ['', line] : [line];
    })
    .join('\n');
  for (const snippet of ops.bold ?? []) {
    const parts = out.split('**');
    // Even parts are outside bold.
    const at = parts.findIndex((p, i) => i % 2 === 0 && p.includes(snippet));
    if (at < 0) return { why: `negrito não encontrado: "${snippet}"` };
    parts[at] = parts[at].replace(snippet, () => `**${snippet}**`);
    out = parts.join('**');
  }
  const value = normalize(out).trim();
  return bare(value) === base
    ? { value }
    : { why: 'as palavras mudariam com a formatação' };
}

async function apply(dir: string, write: boolean) {
  const ops = new Map<string, IOps>();
  for (const file of fs
    .readdirSync(dir)
    .filter((f) => /^ops-.*\.json$/.test(f))) {
    for (const entry of JSON.parse(
      fs.readFileSync(path.join(dir, file), 'utf8')
    ) as IOps[]) {
      ops.set(entry.id, entry);
    }
  }
  const dumped = fs
    .readdirSync(dir)
    .filter((f) => /^lote-\d+\.json$/.test(f))
    .flatMap(
      (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as IText[]
    );
  console.log(
    `${dumped.length} textos; ${ops.size} com operações; sem operação: ${dumped.filter((t) => !ops.has(t.id)).length}`
  );

  const failures: string[] = [];
  const swaps: string[] = [];
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const planned = new Map<string, string>();
  for (const { id, text } of dumped) {
    const entry = ops.get(id);
    if (!entry) continue;
    const result = format(text, entry);
    if ('why' in result) {
      failures.push(`${id}: ${result.why}`);
      continue;
    }
    for (const s of entry.swaps ?? []) {
      swaps.push(`${id}: "${s.de}" → "${s.para}"`);
    }
    if (result.value !== text) planned.set(id, result.value);
  }

  const spells = await db().collection('spells').find({}).toArray();
  const originals = new Map(dumped.map((t) => [t.id, t.text]));
  const spellWrites = spells.filter((s) => {
    const id = `spell|${s.slug}`;
    return planned.has(id) && s.description === originals.get(id);
  });
  console.log(`magias a gravar: ${spellWrites.length}`);
  if (write && spellWrites.length) {
    fs.mkdirSync(BACKUPS, { recursive: true });
    fs.writeFileSync(
      path.join(BACKUPS, `spells-text-${stamp}.json`),
      EJSON.stringify({ spells: spellWrites }, { relaxed: false }, 2)
    );
    await SpellModel.bulkWrite(
      spellWrites.map((s) => ({
        updateOne: {
          filter: { _id: s._id, description: s.description },
          update: { $set: { description: planned.get(`spell|${s.slug}`)! } },
        },
      }))
    );
    console.log('magias gravadas.');
  }

  const classes = await db()
    .collection('classes')
    .find({ edition: 2 })
    .toArray();
  for (const stored of classes) {
    const kit = stored.kit as IClassKit;
    const requests = [...planned]
      .filter(([id]) => id.startsWith(`${stored.slug}|`))
      .map(([id, value]) => {
        const [, target, field] = id.split('|');
        return { id, target, field, value };
      })
      .filter((r) => documentValue(kit, r) === originals.get(r.id));
    if (!requests.length) continue;
    const result = batchKitEdits(
      { ...stored, kit } as Parameters<typeof batchKitEdits>[0],
      requests,
      'formatação'
    );
    console.log(
      `${stored.slug}: ${result.saved.length} textos a gravar; falhas: ${result.failed.length}`
    );
    failures.push(...result.failed.map((f) => `${f.request.id}: ${f.message}`));
    if (!write || !result.write || result.failed.length) continue;
    fs.mkdirSync(BACKUPS, { recursive: true });
    fs.writeFileSync(
      path.join(BACKUPS, `${stored.slug}-text-${stamp}.json`),
      EJSON.stringify(
        { [`classes/${stored.slug}`]: stored },
        { relaxed: false },
        2
      )
    );
    const { set, unset } = result.write;
    const { matchedCount } = await CharacterClassModel.updateOne(
      { _id: stored._id, kitRev: stored.kitRev ?? null },
      {
        $set: set,
        ...(Object.keys(unset).length ? { $unset: unset } : {}),
      },
      { runValidators: true }
    );
    console.log(
      matchedCount
        ? `${stored.slug}: gravado.`
        : `${stored.slug}: mudou, repita.`
    );
  }

  console.log(`\nTrocas de texto (${swaps.length}):\n${swaps.join('\n')}`);
  console.log(`\nFalhas (${failures.length}):\n${failures.join('\n')}`);
  if (!write) console.log('\nDry-run: nada gravado.');
}

async function main() {
  const [command, dir, ...flags] = process.argv.slice(2);
  if (!dir || !['dump', 'apply'].includes(command)) {
    throw new Error('Uso: formatTexts.ts dump|apply <pasta> [--apply]');
  }
  await mongoose.connect(getConnectionString());
  if (command === 'dump') await dump(dir);
  else await apply(dir, flags.includes('--apply'));
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
