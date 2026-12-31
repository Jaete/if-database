// Writes a class document into `classes`. Only `scripts/importClassDoc.ts` and
// its database test call it; the caller connects first.
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import CharacterClassModel from '../db/classes/classes';
import ImageModel from '../db/images/images';
import PlayerModel from '../db/players/players';
import CitizenModel from '../db/citizens/citizens';
import TalentModel from '../db/talents/talents';
import TalentGrantModel from '../db/talentGrants/talentGrants';
import type { IClassKit, IKitImage } from '../db/classes/classKit.d';
import type { IKitEdit } from '../db/classes/class.d';
import {
  classSlug,
  normalizeClassName,
  parseClassRoles,
} from '../db/l10n/classes';
import { diffPaths } from '../lib/classDoc';
import { missingTables } from '../lib/classKitEdits';
import { plainValue } from '../lib/classKitEdits/bound';
import { planKitPublish } from '../lib/classKitEdits/publish';
import { keepCardChanges } from '../lib/classPublish';

export interface IClassImportConfig {
  /** Legacy class of another slug, kept and marked as superseded. */
  replaces?: string;
  /** May take over the edition 1 class of the same slug, with `replace`. */
  replacesSameSlug?: boolean;
}

export interface IClassImportOptions {
  apply: boolean;
  /** Opens the class for new sheets. */
  open?: boolean;
  replace?: boolean;
  backupDir: string;
  /** Sends the art without an `imageId`; only called when about to write. */
  upload?: (kit: IClassKit) => Promise<void>;
}

const { EJSON, ObjectId } = mongoose.mongo.BSON;
const CLOSED_REASON = 'sendo preparada';
const HIDDEN = '+kitBase +kitEdits';

type Doc = Record<string, unknown>;

const json = <T>(value: T): T =>
  value === undefined ? value : JSON.parse(JSON.stringify(value));

const preview = (value: unknown) => {
  const text = JSON.stringify(value) ?? '(ausente)';
  return text.length > 160 ? `${text.slice(0, 157)}...` : text;
};

export const imagesOf = (kit: IClassKit) =>
  [kit.image, ...kit.archetypes.map((a) => a.image)].filter(
    (image): image is IKitImage => Boolean(image)
  );

/** What the screens and the sheet need and the document has to bring. */
function missingParts(kit: IClassKit, slug: string) {
  const problems: string[] = [];
  if (classSlug(kit.name) !== slug || kit.slug !== slug) {
    problems.push(`nome/slug do documento não batem com "${slug}"`);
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
    ['imagem da classe', kit.image],
  ];
  for (const [label, value] of required) {
    if (!value) problems.push(`falta ${label}`);
  }
  return problems;
}

/** Art that should be stored and is not. A dry run has not uploaded yet. */
async function missingImages(kit: IClassKit, apply: boolean) {
  const problems: string[] = [];
  for (const image of imagesOf(kit)) {
    if (!image.imageId && !apply) continue;
    if (!image.imageId || !(await ImageModel.exists({ _id: image.imageId }))) {
      problems.push(`imagem não enviada: ${image.alt}`);
    }
  }
  return problems;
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
const changedPieces = (before: IClassKit, after: IClassKit) => [
  ...new Set(
    diffPaths(byIdentity(before), byIdentity(after)).map((p) =>
      p.split('.').slice(0, 2).join(':')
    )
  ),
];

/** Extended JSON, so that ids and dates survive a restore. */
function backup(dir: string, label: string, documents: Doc) {
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const file = path.join(dir, `import-${label}-${stamp}.json`);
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

const editsOf = (document?: Doc | null) =>
  (document?.kitEdits as IKitEdit[] | undefined) ?? [];

const editName = (edit: IKitEdit) => `${edit.target} ${edit.field}`;

/** What the import does to each on-screen edit. */
function printEdits(
  plan: ReturnType<typeof planKitPublish<IKitEdit>>,
  total: number
) {
  console.log(`\nEdições feitas na tela: ${total}`);
  for (const { edit, fate, before, after } of plan.report) {
    const label = `  ${editName(edit)} (${edit.by})`;
    const typed = plainValue(edit, edit.value);
    if (fate === 'kept') console.log(`${label}: mantida`);
    else if (fate === 'changed') {
      console.log(
        `${label}: O DOCUMENTO MUDOU este campo (${preview(before)} -> ${preview(after)} -> tela ${preview(typed)}); a edição continua valendo`
      );
    } else if (fate === 'same') {
      console.log(
        `${label}: igual ao documento; descartada no --apply (${preview(after)})`
      );
    } else {
      console.log(
        `⚠ ${label}: órfã, a peça ou a lista editada não está mais no documento; fica guardada e não é aplicada (${preview(typed)})`
      );
      continue;
    }
    for (const marker of missingTables(plan.kit, edit.target, edit.value)) {
      console.log(`⚠   o texto da tela cita ${marker}, que não existe mais`);
    }
  }
}

/** Current edits that restoring `target` over `current` would erase. */
const lostEdits = (current: Doc | null, target: Doc) =>
  editsOf(current).filter(
    (edit) =>
      !editsOf(target).some(
        (e) =>
          e.target === edit.target &&
          e.field === edit.field &&
          e.value === edit.value
      )
  );

/** One write: the class is never missing and nothing of edition 1 stays. */
async function replaceLegacy(existing: Doc, slug: string, fields: Doc) {
  const next = new CharacterClassModel({
    ...fields,
    _id: existing._id,
    slug,
    aliases: [],
    playerCount: 0,
    // Uploaded in the app, never part of the document.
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

/** Writes back the `classes` documents of a backup file. */
export async function restoreClass(
  slug: string,
  file: string,
  { apply, backupDir }: { apply: boolean; backupDir: string }
) {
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
    const lost = lostEdits(
      await CharacterClassModel.findOne({ slug: document.slug })
        .select(HIDDEN)
        .lean<Doc>(),
      document
    );
    if (lost.length) {
      console.log(
        `⚠ A cópia não tem ${lost.length} edição(ões) de tela atuais, que serão apagadas: ${lost.map(editName).join(', ')}`
      );
    }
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
  console.log(
    `Cópia do estado atual: ${backup(backupDir, `restore-${slug}`, before)}`
  );
  for (const document of writes) {
    const current = before[`classes/${String(document.slug)}`] as Doc | null;
    const rev = current?.kitRev as number | undefined;
    const { matchedCount, upsertedCount } =
      await CharacterClassModel.collection.replaceOne(
        {
          _id: document._id as never,
          ...(current ? { kitRev: (rev ?? null) as never } : {}),
        },
        // The revision only moves forward, also across a restore.
        rev === undefined ? document : { ...document, kitRev: rev + 1 },
        { upsert: !current }
      );
    if (!matchedCount && !upsertedCount) {
      throw new Error(
        `classes/${String(document.slug)} mudou no meio do caminho: não restaurada.`
      );
    }
    console.log(`classes/${String(document.slug)} restaurada.`);
  }
}

/**
 * Prints what the kit changes in the class and, with `apply`, writes it.
 * On-screen edits (`kitEdits`, and card fields changed on the class itself) win
 * over the document. A new class, or one taking over an edition 1 class, is created
 * CLOSED for new sheets; a 2.0 class keeps what is stored unless `open`.
 * Returns false when refused or when the read back does not match.
 */
export async function importClassKit(
  slug: string,
  draftKit: IClassKit,
  config: IClassImportConfig,
  { apply, open, replace, backupDir, upload }: IClassImportOptions
): Promise<boolean> {
  const refuse = (problems: string[]) => {
    for (const p of problems) console.log(`✗ ${p}`);
    console.log('Nada gravado.');
    return false;
  };
  const problems = missingParts(draftKit, slug);
  const existing = await CharacterClassModel.findOne({ slug })
    .select(HIDDEN)
    .lean<Doc>();
  const legacy = !!existing && existing.edition !== 2;
  const replacing = legacy && !!replace && !!config.replacesSameSlug;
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
  if (problems.length) return refuse(problems);

  const pendingUploads = imagesOf(draftKit).filter((i) => !i.imageId).length;
  console.log(`\nImagens a enviar: ${pendingUploads}`);
  if (apply && pendingUploads) await upload?.(draftKit);
  const unsent = await missingImages(draftKit, apply);
  if (unsent.length) return refuse(unsent);

  // A replaced class hands nothing over: it is written like a new one.
  const kept = replacing ? null : existing;
  const edits = editsOf(kept);
  const plan = planKitPublish(draftKit, {
    kitBase: kept?.kitBase as IClassKit | undefined,
    kitEdits: edits,
    isUnique: kept?.isUnique as boolean | undefined,
  });
  const { base: kit, fields } = plan;
  // Uniqueness is decided in the app, so a replaced class keeps being unique.
  if (replacing && existing.isUnique) fields.isUnique = true;
  const fromDocument = { ...fields };
  const storedKit = kept?.kit as IClassKit | undefined;
  const onCard =
    kept && storedKit ? keepCardChanges(fields, kept, storedKit) : [];
  const selectable = open ? true : kept ? kept.selectable : false;
  if (selectable !== undefined) fields.selectable = selectable;
  if (!kept && !open) fields.unavailableReason = CLOSED_REASON;
  const unsetReason = !!open && kept?.unavailableReason !== undefined;

  const changed = Object.keys(fields).filter(
    (key) => diffPaths(json(existing?.[key]), fields[key]).length
  );
  // The document may change under the edits without changing what is shown.
  const editsChanged =
    edits.length > 0 &&
    (plan.edits.length !== edits.length ||
      diffPaths(json(kept?.kitBase), json(kit)).length > 0);

  console.log(
    `\nclasses/${slug}: ${
      !existing
        ? 'CRIAR'
        : replacing
          ? `SUBSTITUIR a edição 1 (_id ${String(existing._id)}, mantido)`
          : changed.length || unsetReason || editsChanged
            ? `ATUALIZAR (_id ${String(existing._id)})`
            : 'sem mudanças'
    }`
  );
  if (!existing) console.log(`  slug: "${slug}"; playerCount: 0; aliases: []`);
  for (const key of onCard) {
    // Subfields of `proficiencies` are too long to compare here.
    const values =
      key in fromDocument
        ? ` (${preview(fields[key])}; o documento diz ${preview(fromDocument[key])})`
        : '';
    console.log(`  ${key}: mantido como está na tela${values}`);
  }
  for (const key of changed) {
    if (key === 'kit') continue;
    console.log(
      `  ${key}: ${existing ? `${preview(existing[key])} -> ` : ''}${preview(fields[key])}`
    );
  }
  if (unsetReason) console.log('  unavailableReason: removido');
  if (edits.length) printEdits(plan, edits.length);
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
      `  kit: status ${draftKit.status} -> ${kit.status}; docVersion ${kit.docVersion}`
    );
    // The document before the screen edits, to compare like with like.
    const before = (kept?.kitBase ?? kept?.kit) as IClassKit | undefined;
    if (before) {
      const pieces = changedPieces(before, json(kit));
      console.log(
        `    peças diferentes do documento gravado: ${pieces.length}${pieces.length ? ` (${pieces.join(', ')})` : ''}`
      );
    }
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
    '\nOutras coleções (fichas, magias, talentos): nenhuma escrita; images só recebe arte nova.'
  );

  const dropped = kit.roles.filter((r) => !parseClassRoles(r).length);
  console.log(
    `\nSem origem no documento, ficam como estão: hpAtFirstLevel, hpPerLevel.${
      dropped.length
        ? `\nFunções sem papel no card: ${dropped.join(', ')}.`
        : ''
    }`
  );
  console.log(
    fields.selectable !== false
      ? '\nA classe fica ABERTA para fichas novas.'
      : '\nA classe fica FECHADA para jogadores (staff não é barrada). Depois do deploy: --apply --open.'
  );

  const writeClass =
    !existing || changed.length > 0 || unsetReason || editsChanged;
  const writeOld = Object.keys(oldSet).length > 0;
  if (!apply) {
    console.log('\nDry-run: nada gravado. Use --apply para gravar.');
    return true;
  }
  if (!writeClass && !writeOld) {
    console.log('\nNada mudou: nada gravado.');
    return true;
  }

  console.log(
    `\nCópia de segurança: ${backup(backupDir, slug, {
      [`classes/${slug}`]: existing,
      ...(config.replaces ? { [`classes/${config.replaces}`]: old } : {}),
    })}`
  );
  if (writeClass) {
    if (!existing) {
      await CharacterClassModel.create({ ...fields, slug, aliases: [] });
    } else if (replacing) {
      await replaceLegacy(existing, slug, fields);
    } else {
      const rev = existing.kitRev as number | undefined;
      const unset = {
        ...(unsetReason ? { unavailableReason: '' } : {}),
        ...(edits.length && !plan.edits.length
          ? { kitBase: '', kitEdits: '' }
          : {}),
      };
      // An edit saved on screen since the read bumps `kitRev`: write nothing.
      const { matchedCount } = await CharacterClassModel.updateOne(
        { slug, kitRev: rev ?? null },
        {
          $set: {
            ...Object.fromEntries(changed.map((key) => [key, fields[key]])),
            ...(plan.edits.length
              ? { kitBase: kit, kitEdits: plan.edits }
              : {}),
            ...(edits.length ? { kitRev: (rev ?? 0) + 1 } : {}),
          },
          ...(Object.keys(unset).length ? { $unset: unset } : {}),
        },
        { runValidators: true }
      );
      if (!matchedCount) {
        throw new Error(
          `classes/${slug} mudou no meio do caminho: nada gravado nela. Rode de novo.`
        );
      }
    }
  }
  if (writeOld) {
    await CharacterClassModel.updateOne(
      { slug: config.replaces },
      { $set: oldSet },
      { runValidators: true }
    );
  }

  const saved = json(
    await CharacterClassModel.findOne({ slug }).select(HIDDEN).lean<Doc>()
  );
  const expected: Doc = {
    ...fields,
    ...(plan.edits.length
      ? { kitBase: json(kit), kitEdits: json(plan.edits) }
      : {}),
  };
  const mismatches = Object.keys(expected).flatMap((key) =>
    diffPaths(expected[key], saved?.[key]).map((p) => `${key}.${p}`)
  );
  console.log(
    mismatches.length
      ? `✗ Releitura diverge em: ${mismatches.slice(0, 20).join(', ')}`
      : `Releitura confere: classes/${slug} (_id ${String(saved?._id)}).`
  );
  return !mismatches.length;
}
