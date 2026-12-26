import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { getConnectionString } from '../lib/db';
import ClassDraftModel from '../db/classDrafts/classDrafts';
import CharacterClassModel from '../db/classes/classes';
import ImageModel from '../db/images/images';
import PlayerModel from '../db/players/players';
import CitizenModel from '../db/citizens/citizens';
import TalentModel from '../db/talents/talents';
import TalentGrantModel from '../db/talentGrants/talentGrants';
import type { IClassDraftData } from '../db/classDrafts/classDraft.d';
import type { IClassKit } from '../db/classDrafts/classKit.d';
import {
  classSlug,
  normalizeClassName,
  parseClassRoles,
} from '../db/l10n/classes';
import { diffPaths } from '../lib/classDoc';

/**
 * Publishes a class draft into `classes` as an edition 2 class.
 *
 *   npx tsx ./scripts/publishClass.ts guerreiro                  # dry (default)
 *   npx tsx ./scripts/publishClass.ts guerreiro --apply
 *   npx tsx ./scripts/publishClass.ts guerreiro --apply --open
 *   npx tsx ./scripts/publishClass.ts cavaleiro --replace        # dry
 *   npx tsx ./scripts/publishClass.ts cavaleiro --replace --apply
 *   npx tsx ./scripts/publishClass.ts cavaleiro --restore <file> [--apply]
 *
 * `--replace` swaps an edition 1 class of the same slug for the 2.0 one, in a
 * single write that keeps `_id`, `slug` and `createdAt`; it is refused while
 * any sheet is linked to the old class. `--restore` writes back the `classes`
 * documents of a backup file.
 *
 * A new class is created CLOSED for new sheets: the database is shared with the
 * deployed site, which may not yet know how to build a sheet of a 2.0 class.
 * `--open` opens it; without it a rerun keeps whatever is stored.
 */

interface IPublishConfig {
  minVersion: number;
  /** Legacy class of another slug, kept and marked as superseded. */
  replaces?: string;
  /** May take over the edition 1 class of the same slug, with `--replace`. */
  replacesSameSlug?: boolean;
}

const PUBLISHABLE: Record<string, IPublishConfig> = {
  guerreiro: { minVersion: 7, replaces: 'guerreiros' },
  cavaleiro: { minVersion: 4, replacesSameSlug: true },
};
const { EJSON, ObjectId } = mongoose.mongo.BSON;
const CLOSED_REASON = 'sendo preparada';
const BACKUP_DIR = path.join(__dirname, '..', 'novas-classes', 'backups');

type Doc = Record<string, unknown>;

const json = <T>(value: T): T =>
  value === undefined ? value : JSON.parse(JSON.stringify(value));

const preview = (value: unknown) => {
  const text = JSON.stringify(value) ?? '(ausente)';
  return text.length > 160 ? `${text.slice(0, 157)}...` : text;
};

/** Every piece leaves `draft`; `pending` and `reserved` ones stay as they are. */
function publishedKit(kit: IClassKit): IClassKit {
  const publish = <T extends { status: string }>(list: T[]) =>
    list.map((p) =>
      p.status === 'draft' ? { ...p, status: 'published' as const } : p
    );
  return {
    ...kit,
    status: 'published',
    archetypes: publish(kit.archetypes),
    powers: publish(kit.powers),
    progression: publish(kit.progression),
    stances: publish(kit.stances),
    choiceSets: publish(kit.choiceSets),
    resources: publish(kit.resources),
  } as IClassKit;
}

/** The class document fields, all taken from the draft. */
function classFields(kit: IClassKit): Doc {
  const info = (label: string) =>
    kit.info.find((i) => i.label === label && !i.pending.length)?.value;
  const armor = info('Proficiências em armaduras');
  const shields = info('Proficiências em escudos');
  const summary = kit.identity?.split(/(?<=\.)\s/)[0];
  return json({
    name: kit.name,
    edition: 2,
    description: kit.description.join('\n\n'),
    shortDescription:
      summary && summary.charAt(0).toUpperCase() + summary.slice(1),
    roles: parseClassRoles(kit.roles.join(',')),
    image: kit.image?.url,
    hitDie: kit.hitDie,
    proficiencies: {
      armor: [armor, shields && `Escudos: ${shields}`]
        .filter(Boolean)
        .join('. '),
      weapons: info('Proficiências em armas'),
      savingThrows: info('Salvaguardas'),
      skills: info('Perícias'),
    },
    isSpellcaster: false,
    isUnique: false,
    kit,
  });
}

/** What the screens and the sheet need and the draft would have to bring. */
async function problemsOf(draft: IClassDraftData, minVersion: number) {
  const { kit } = draft;
  const problems: string[] = [];
  if (draft.version < minVersion) {
    problems.push(
      `rascunho v${draft.version}; é preciso v${minVersion} ou maior`
    );
  }
  if (classSlug(kit.name) !== draft.slug || kit.slug !== draft.slug) {
    problems.push(`nome/slug do kit não batem com "${draft.slug}"`);
  }
  const required: [string, unknown][] = [
    ['dado de vida', kit.hitDie],
    ['dado de energia', kit.energyDie],
    ['nível do arquétipo', kit.archetypeLevel],
    ['dados de criação', kit.creation],
    ['descrição', kit.description.length],
    ['progressão', kit.progression.length],
    ['arquétipos', kit.archetypes.length],
    ['habilidades', kit.powers.length],
    ['imagem da classe', kit.image?.imageId],
  ];
  for (const [label, value] of required) {
    if (!value) problems.push(`falta ${label}`);
  }
  for (const image of [kit.image, ...kit.archetypes.map((a) => a.image)]) {
    if (!image) continue;
    if (!image.imageId || !(await ImageModel.exists({ _id: image.imageId }))) {
      problems.push(`imagem não enviada: ${image.alt}`);
    }
  }
  return problems;
}

/** Extended JSON, so that ids and dates survive a restore. */
function backup(label: string, documents: Doc) {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const file = path.join(BACKUP_DIR, `publish-${label}-${stamp}.json`);
  fs.writeFileSync(
    file,
    EJSON.stringify(documents, undefined, 2, { relaxed: false }),
    { flag: 'wx' }
  );
  return file;
}

/** Sheets pointing at the class, or naming it without any link. */
async function linkedSheets(klass: Doc): Promise<string[]> {
  const names = new Set(
    [klass.name, ...((klass.aliases as string[] | undefined) ?? [])].map(
      (name) => normalizeClassName(String(name))
    )
  );
  const found: string[] = [];
  for (const [label, model] of [
    ['jogador', PlayerModel],
    ['cidadão', CitizenModel],
  ] as const) {
    const sheets = await (model as mongoose.Model<unknown>)
      .find()
      .select('slug class classId')
      .lean<{ slug: string; class?: string; classId?: unknown }[]>();
    for (const sheet of sheets) {
      const linked = sheet.classId
        ? String(sheet.classId) === String(klass._id)
        : !!sheet.class && names.has(normalizeClassName(sheet.class));
      if (linked) found.push(`${label} ${sheet.slug}`);
    }
  }
  return found;
}

const sheetsProblem = (sheets: string[]) =>
  `${sheets.length} ficha(s) ligada(s) à classe: ${sheets.slice(0, 10).join(', ')}`;

/** One write: the class is never missing and nothing of edition 1 stays. */
async function replaceLegacy(existing: Doc, slug: string, fields: Doc) {
  const next = new CharacterClassModel({
    ...fields,
    _id: existing._id,
    slug,
    aliases: [],
    playerCount: 0,
    // Uploaded in the app, never part of the draft.
    cardImage: existing.cardImage,
  });
  await next.validate();
  const sheets = await linkedSheets(existing);
  if (sheets.length) throw new Error(sheetsProblem(sheets));
  const { matchedCount } = await CharacterClassModel.collection.replaceOne(
    { _id: existing._id as never, edition: { $ne: 2 } },
    {
      ...next.toObject(),
      createdAt: existing.createdAt ?? new Date(),
      updatedAt: new Date(),
      __v: 0,
    }
  );
  if (!matchedCount) {
    throw new Error(`classes/${slug} mudou no meio do caminho: nada gravado.`);
  }
}

async function restore(slug: string, file: string, apply: boolean) {
  const data = EJSON.parse(fs.readFileSync(file, 'utf8')) as Record<
    string,
    Doc | null
  >;
  if (!(`classes/${slug}` in data)) {
    throw new Error(`A cópia não tem classes/${slug}.`);
  }
  const writes: Doc[] = [];
  for (const [key, document] of Object.entries(data)) {
    if (!key.startsWith('classes/') || key === 'classes/undefined') continue;
    if (!document) {
      console.log(`${key}: não existia na cópia; nada é removido.`);
      continue;
    }
    if (
      !(document._id instanceof ObjectId) ||
      `classes/${String(document.slug)}` !== key
    ) {
      throw new Error(
        `${key}: documento sem _id/slug válidos (cópia antiga, em JSON simples?).`
      );
    }
    writes.push(document);
  }

  const current = await CharacterClassModel.findOne({ slug }).lean<Doc>();
  const target = data[`classes/${slug}`];
  if (current?.edition === 2 && target && target.edition !== 2) {
    const sheets = await linkedSheets(current);
    if (sheets.length) throw new Error(sheetsProblem(sheets));
  }
  for (const document of writes) {
    console.log(
      `classes/${String(document.slug)}: RESTAURAR (_id ${String(document._id)}, edição ${document.edition ?? 1})`
    );
  }
  if (!apply) {
    console.log('\nDry-run: nada gravado. Use --apply para gravar.');
    return;
  }

  const before: Doc = {};
  for (const document of writes) {
    before[`classes/${String(document.slug)}`] =
      await CharacterClassModel.collection.findOne({
        _id: document._id as never,
      });
  }
  console.log(`Cópia do estado atual: ${backup(`restore-${slug}`, before)}`);
  for (const document of writes) {
    await CharacterClassModel.collection.replaceOne(
      { _id: document._id as never },
      document,
      { upsert: true }
    );
    console.log(`classes/${String(document.slug)} restaurada.`);
  }
}

async function main() {
  const args = process.argv.slice(2);
  const restoreAt = args.indexOf('--restore');
  const restoreFile = restoreAt < 0 ? undefined : args.splice(restoreAt, 2)[1];
  const apply = args.includes('--apply');
  const open = args.includes('--open');
  const replace = args.includes('--replace');
  const slug = args.find((a) => !a.startsWith('--'));
  const config = slug ? PUBLISHABLE[slug] : undefined;
  const unknown = args.filter(
    (a) => a.startsWith('--') && !['--apply', '--open', '--replace'].includes(a)
  );
  if (!slug || !config || unknown.length || (restoreAt >= 0 && !restoreFile)) {
    throw new Error(
      `Uso: publishClass.ts <${Object.keys(PUBLISHABLE).join('|')}> [--apply] [--open] [--replace] [--restore <arquivo>]`
    );
  }

  await mongoose.connect(getConnectionString(), { autoIndex: false });
  if (restoreFile) return restore(slug, restoreFile, apply);
  const draft = await ClassDraftModel.findOne({ slug }).lean<IClassDraftData>();
  if (!draft) throw new Error(`Não há rascunho "${slug}" em classdrafts.`);
  const problems = await problemsOf(draft, config.minVersion);
  const existing = await CharacterClassModel.findOne({ slug }).lean<Doc>();
  const legacy = !!existing && existing.edition !== 2;
  const replacing = legacy && replace && !!config.replacesSameSlug;
  if (legacy) {
    if (!config.replacesSameSlug) {
      problems.push(`já existe uma classe "${slug}" de edição 1`);
    } else {
      if (!replace) {
        problems.push(
          `já existe uma classe "${slug}" de edição 1; para substituí-la, --replace`
        );
      }
      const sheets = await linkedSheets(existing);
      console.log(`Fichas ligadas à classe antiga: ${sheets.length}`);
      if (sheets.length) problems.push(sheetsProblem(sheets));
    }
  }
  console.log(`Rascunho: classdrafts/${slug} v${draft.version}`);
  if (problems.length) {
    for (const p of problems) console.log(`✗ ${p}`);
    console.log('Nada gravado.');
    process.exitCode = 1;
    return;
  }

  const kit = publishedKit(draft.kit);
  const fields = classFields(kit);
  // A replaced class hands nothing over: it is published like a new one.
  const kept = replacing ? null : existing;
  const selectable = open ? true : kept ? kept.selectable : false;
  if (selectable !== undefined) fields.selectable = selectable;
  if (!kept && !open) fields.unavailableReason = CLOSED_REASON;
  const unsetReason = open && kept?.unavailableReason !== undefined;

  const changed = Object.keys(fields).filter(
    (key) => diffPaths(json(existing?.[key]), fields[key]).length
  );

  console.log(
    `\nclasses/${slug}: ${
      !existing
        ? 'CRIAR'
        : replacing
          ? `SUBSTITUIR a edição 1 (_id ${String(existing._id)}, mantido)`
          : changed.length || unsetReason
            ? `ATUALIZAR (_id ${String(existing._id)})`
            : 'sem mudanças'
    }`
  );
  if (!existing) console.log(`  slug: "${slug}"; playerCount: 0; aliases: []`);
  for (const key of changed) {
    if (key === 'kit') continue;
    console.log(
      `  ${key}: ${existing ? `${preview(existing[key])} -> ` : ''}${preview(fields[key])}`
    );
  }
  if (unsetReason) console.log('  unavailableReason: removido');
  if (replacing) {
    const gone = Object.keys(existing!).filter(
      (key) =>
        !(key in fields) &&
        ![
          '_id',
          'slug',
          'createdAt',
          'updatedAt',
          '__v',
          'playerCount',
        ].includes(key)
    );
    console.log(
      `  campos da edição 1 que somem ou zeram: ${gone
        .map((key) => {
          const value = existing![key];
          return Array.isArray(value) ? `${key} (${value.length})` : key;
        })
        .join(', ')}`
    );
    console.log(
      `  fora de classes, continuam com classSlug "${slug}": ${await TalentModel.countDocuments(
        { classSlug: slug }
      )} talento(s), ${await TalentGrantModel.countDocuments({
        classSlug: slug,
      })} concessão(ões).`
    );
  }
  if (changed.includes('kit')) {
    const count = (list: { status: string }[]) => {
      const byStatus: Record<string, number> = {};
      for (const p of list) byStatus[p.status] = (byStatus[p.status] ?? 0) + 1;
      return preview(byStatus);
    };
    console.log(
      `  kit: status ${draft.kit.status} -> ${kit.status}; docVersion ${kit.docVersion}`
    );
    for (const key of [
      'archetypes',
      'powers',
      'progression',
      'stances',
      'choiceSets',
      'resources',
    ] as const) {
      console.log(`    ${key}: ${kit[key].length} ${count(kit[key])}`);
    }
    for (const piece of [...kit.archetypes, ...kit.choiceSets]) {
      if (piece.status !== 'published') {
        console.log(`    continua ${piece.status}: ${piece.id}`);
      }
    }
  }

  const old = config.replaces
    ? await CharacterClassModel.findOne({ slug: config.replaces }).lean<Doc>()
    : null;
  const oldSet: Doc = {};
  if (old) {
    if (old.supersededBy !== slug) oldSet.supersededBy = slug;
    const aliases = (old.aliases as string[] | undefined) ?? [];
    const others = aliases.filter((a) => classSlug(a) !== slug);
    if (others.length !== aliases.length) oldSet.aliases = others;
  }
  console.log(
    `\nclasses/${config.replaces ?? '-'}: ${Object.keys(oldSet).length ? 'ATUALIZAR' : 'sem mudanças'}`
  );
  for (const [key, value] of Object.entries(oldSet)) {
    console.log(`  ${key}: ${preview(old![key])} -> ${preview(value)}`);
  }
  console.log(
    '\nOutras coleções (images, classdrafts, fichas, magias, talentos): nenhuma escrita.'
  );

  console.log('\nPendências do rascunho (não bloqueiam):');
  for (const p of draft.pendings) console.log(`  ${p.target}: ${p.text}`);
  const dropped = kit.roles.filter((r) => !parseClassRoles(r).length);
  console.log(
    `\nSem origem no rascunho, ficam ausentes: hpAtFirstLevel, hpPerLevel, proficiencies.tools.${
      dropped.length
        ? `\nFunções sem papel no card: ${dropped.join(', ')}.`
        : ''
    }`
  );
  const finalSelectable = fields.selectable !== false;
  console.log(
    finalSelectable
      ? '\nA classe fica ABERTA para fichas novas.'
      : '\nA classe fica FECHADA para jogadores (staff não é barrada). Depois do deploy: --apply --open.'
  );

  const writeClass = !existing || changed.length > 0 || unsetReason;
  const writeOld = Object.keys(oldSet).length > 0;
  if (!apply) {
    console.log('\nDry-run: nada gravado. Use --apply para gravar.');
    return;
  }
  if (!writeClass && !writeOld) {
    console.log('\nNada mudou: nada gravado.');
    return;
  }

  console.log(
    `\nCópia de segurança: ${backup(slug, {
      [`classes/${slug}`]: existing,
      ...(config.replaces ? { [`classes/${config.replaces}`]: old } : {}),
      [`classdrafts/${slug}`]: draft,
    })}`
  );
  if (writeClass) {
    if (!existing) {
      await CharacterClassModel.create({ ...fields, slug, aliases: [] });
    } else if (replacing) {
      await replaceLegacy(existing, slug, fields);
    } else {
      await CharacterClassModel.updateOne(
        { slug },
        {
          $set: Object.fromEntries(changed.map((key) => [key, fields[key]])),
          ...(unsetReason ? { $unset: { unavailableReason: '' } } : {}),
        },
        { runValidators: true }
      );
    }
  }
  if (writeOld) {
    await CharacterClassModel.updateOne(
      { slug: config.replaces },
      { $set: oldSet },
      { runValidators: true }
    );
  }

  const saved = json(await CharacterClassModel.findOne({ slug }).lean<Doc>());
  const mismatches = Object.keys(fields).flatMap((key) =>
    diffPaths(fields[key], saved?.[key]).map((p) => `${key}.${p}`)
  );
  console.log(
    mismatches.length
      ? `✗ Releitura diverge em: ${mismatches.slice(0, 20).join(', ')}`
      : `Releitura confere: classes/${slug} (_id ${String(saved?._id)}).`
  );
  if (mismatches.length) process.exitCode = 1;
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
