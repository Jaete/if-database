import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { getConnectionString } from '../lib/db';
import ClassDraftModel from '../db/classDrafts/classDrafts';
import CharacterClassModel from '../db/classes/classes';
import ImageModel from '../db/images/images';
import type { IClassDraftData } from '../db/classDrafts/classDraft.d';
import type { IClassKit } from '../db/classDrafts/classKit.d';
import { classSlug, parseClassRoles } from '../db/l10n/classes';
import { diffPaths } from '../lib/classDoc';

/**
 * Publishes a class draft into `classes` as an edition 2 class.
 *
 *   npx tsx ./scripts/publishClass.ts guerreiro                  # dry (default)
 *   npx tsx ./scripts/publishClass.ts guerreiro --apply
 *   npx tsx ./scripts/publishClass.ts guerreiro --apply --open
 *
 * A new class is created CLOSED for new sheets: the database is shared with the
 * deployed site, which may not yet know how to build a sheet of a 2.0 class.
 * `--open` opens it; without it a rerun keeps whatever is stored.
 */

const PUBLISHABLE: Record<string, { minVersion: number; replaces?: string }> = {
  guerreiro: { minVersion: 7, replaces: 'guerreiros' },
};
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

function backup(slug: string, documents: Doc) {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const file = path.join(BACKUP_DIR, `publish-${slug}-${stamp}.json`);
  fs.writeFileSync(file, JSON.stringify(documents, null, 2), { flag: 'wx' });
  return file;
}

async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes('--apply');
  const open = args.includes('--open');
  const slug = args.find((a) => !a.startsWith('--'));
  const config = slug ? PUBLISHABLE[slug] : undefined;
  const unknown = args.filter(
    (a) => a.startsWith('--') && a !== '--apply' && a !== '--open'
  );
  if (!slug || !config || unknown.length) {
    throw new Error(
      `Uso: publishClass.ts <${Object.keys(PUBLISHABLE).join('|')}> [--apply] [--open]`
    );
  }

  await mongoose.connect(getConnectionString(), { autoIndex: false });
  const draft = await ClassDraftModel.findOne({ slug }).lean<IClassDraftData>();
  if (!draft) throw new Error(`Não há rascunho "${slug}" em classdrafts.`);
  const problems = await problemsOf(draft, config.minVersion);
  const existing = await CharacterClassModel.findOne({ slug }).lean<Doc>();
  if (existing && existing.edition !== 2) {
    problems.push(`já existe uma classe "${slug}" de edição 1`);
  }
  if (problems.length) {
    for (const p of problems) console.log(`✗ ${p}`);
    console.log('Nada gravado.');
    process.exitCode = 1;
    return;
  }

  const kit = publishedKit(draft.kit);
  const fields = classFields(kit);
  const selectable = open ? true : existing ? existing.selectable : false;
  if (selectable !== undefined) fields.selectable = selectable;
  if (!existing && !open) fields.unavailableReason = CLOSED_REASON;
  const unsetReason = open && existing?.unavailableReason !== undefined;

  const changed = Object.keys(fields).filter(
    (key) => diffPaths(json(existing?.[key]), fields[key]).length
  );

  console.log(`Rascunho: classdrafts/${slug} v${draft.version}`);
  console.log(
    `\nclasses/${slug}: ${
      !existing
        ? 'CRIAR'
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
    const kept = aliases.filter((a) => classSlug(a) !== slug);
    if (kept.length !== aliases.length) oldSet.aliases = kept;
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
      [`classes/${config.replaces}`]: old,
      [`classdrafts/${slug}`]: draft,
    })}`
  );
  if (writeClass) {
    if (!existing) {
      await CharacterClassModel.create({ ...fields, slug, aliases: [] });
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
