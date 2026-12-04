/**
 * Cria os talentos que faltam no catálogo (`talentos-a-criar.json`).
 *
 * Dry-run por padrão: mostra antes e depois e reescreve a prévia
 * `talentos-a-criar-preview.md`. Só grava com `--apply`.
 * Idempotente: nome (ou slug) já existente é pulado. Tudo o que cria leva
 * `source: 'grant-gap'`; para desfazer: `--undo` (também dry-run sem --apply).
 * Roda com `npx tsx scripts/createMissingTalents.ts [--apply|--undo]`.
 * `--class=<slug>` restringe aos talentos concedidos por origens daquela classe.
 * `--scope=class|general` restringe a um escopo.
 * `--only="Nome, Outro"` restringe a nomes exatos.
 */
import 'dotenv/config';
import { readFileSync, writeFileSync } from 'node:fs';
import type { Model } from 'mongoose';
import { connectDB, disconnectDB } from '../lib/db';
import TalentModel from '../db/talents/talents';
import ClassModel from '../db/classes/classes';
import PlayerModel from '../db/players/players';
import TalentGrantModel from '../db/talentGrants/talentGrants';
import type ITalentDoc from '../db/talents/talent.d';
import { talentNameKey } from '../lib/talentLock';
import {
  SOURCE_TAG,
  buildPlan,
  renderPreview,
  type IPlannedTalent,
  type IRawMissing,
} from './missingTalentsPlan';

export interface IRunResult {
  created: string[];
  skipped: { name: string; why: string }[];
}

/** Grava (ou só conta, sem `apply`) o plano no model recebido. */
export async function runCreate(
  plan: IPlannedTalent[],
  model: Model<ITalentDoc>,
  knownNames: Set<string>,
  apply: boolean
): Promise<IRunResult> {
  const slugs = new Set(
    (await model.find({}).select('slug').lean<ITalentDoc[]>()).map(
      (d) => d.slug
    )
  );
  const result: IRunResult = { created: [], skipped: [] };
  for (const t of plan) {
    if (knownNames.has(talentNameKey(t.name))) {
      result.skipped.push({ name: t.name, why: 'nome já existe' });
      continue;
    }
    if (slugs.has(t.slug)) {
      result.skipped.push({ name: t.name, why: 'slug já existe' });
      continue;
    }
    if (apply) {
      await model.updateOne(
        { slug: t.slug },
        {
          $setOnInsert: {
            name: t.name,
            slug: t.slug,
            source: SOURCE_TAG,
            ...(t.category ? { category: t.category } : {}),
            ...(t.classSlug ? { classSlug: t.classSlug } : {}),
            ...(t.prerequisites ? { prerequisites: t.prerequisites } : {}),
            ...(t.description ? { description: t.description } : {}),
          },
        },
        { upsert: true }
      );
    }
    slugs.add(t.slug);
    knownNames.add(talentNameKey(t.name));
    result.created.push(t.name);
  }
  return result;
}

/** Por que o documento NÃO pode ser apagado (ou null = pode). */
export type UsageCheck = (doc: ITalentDoc) => Promise<string | null>;

/** O uso de verdade: ficha que o escolheu ou concessão que o cita. */
export const realUsage: UsageCheck = async (doc) => {
  if (await PlayerModel.exists({ 'talents.key': doc.slug })) {
    return 'escolhido em uma ficha';
  }
  if (await TalentGrantModel.exists({ ref: `general:${doc.slug}` })) {
    return 'tem concessão em talentgrants';
  }
  return null;
};

/**
 * Desfaz a criação, com cuidado: só apaga o `grant-gap` que ninguém usa nem
 * editou. Referenciado por ficha/concessão, ou com `updatedAt` diferente de
 * `createdAt` (a staff mexeu), é pulado e listado.
 */
export async function runUndo(
  model: Model<ITalentDoc>,
  usage: UsageCheck,
  apply: boolean
): Promise<{ deleted: string[]; skipped: { name: string; why: string }[] }> {
  const docs = await model
    .find({ source: SOURCE_TAG })
    .select('name slug createdAt updatedAt')
    .lean<(ITalentDoc & { createdAt?: Date; updatedAt?: Date })[]>();
  const result: {
    deleted: string[];
    skipped: { name: string; why: string }[];
  } = { deleted: [], skipped: [] };
  const slugs: string[] = [];
  for (const doc of docs) {
    const edited =
      !!doc.createdAt &&
      !!doc.updatedAt &&
      new Date(doc.updatedAt).getTime() !== new Date(doc.createdAt).getTime();
    const why = edited ? 'editado pela staff' : await usage(doc);
    if (why) {
      result.skipped.push({ name: doc.name, why });
      continue;
    }
    slugs.push(doc.slug);
    result.deleted.push(doc.name);
  }
  if (apply && slugs.length > 0) {
    // O filtro repete a marca: nada que deixou de ser lacuna é apagado.
    await model.deleteMany({ slug: { $in: slugs }, source: SOURCE_TAG });
  }
  return result;
}

export async function snapshot(model: Model<ITalentDoc>) {
  const [total, classScoped, gap] = await Promise.all([
    model.countDocuments({}),
    model.countDocuments({ classSlug: { $nin: [null, ''] } }),
    model.countDocuments({ source: SOURCE_TAG }),
  ]);
  return { total, classScoped, grantGap: gap };
}

async function main() {
  const apply = process.argv.includes('--apply');
  const undo = process.argv.includes('--undo');
  await connectDB();

  console.log(`Modo: ${apply ? 'APPLY' : 'DRY-RUN'}${undo ? ' (undo)' : ''}`);
  console.log('Antes: ', await snapshot(TalentModel));

  if (undo) {
    const undone = await runUndo(TalentModel, realUsage, apply);
    console.log(
      `${apply ? 'Apagados' : 'A apagar'}: ${undone.deleted.length}; pulados: ${undone.skipped.length}`
    );
    for (const x of undone.skipped)
      console.log(`  pulado: ${x.name} (${x.why})`);
    console.log('Depois:', await snapshot(TalentModel));
    await disconnectDB();
    return;
  }

  const all = JSON.parse(
    readFileSync('talentos-a-criar.json', 'utf8')
  ) as IRawMissing[];
  // `--class=atirador`: só os talentos que alguma origem DESSA classe concede,
  // para curar uma classe por vez. O filtro é pela `ref` da origem
  // (`talent:<slug>:…`, `feature:<slug>:…`, `arch:<slug>/…`) e não pelo rótulo,
  // que é texto livre e não distingue a classe do arquétipo de mesmo nome.
  const onlyClass = process.argv
    .find((a) => a.startsWith('--class='))
    ?.slice('--class='.length);
  const raw = onlyClass
    ? all.filter((t) =>
        t.grantedBy.some((g) =>
          new RegExp(`^(talent|feature|arch|cat):${onlyClass}[:/]`).test(g.ref)
        )
      )
    : all;
  if (onlyClass) {
    console.log(
      `Filtro --class=${onlyClass}: ${raw.length} de ${all.length} talento(s).`
    );
    if (raw.length === 0) throw new Error(`Nada concedido por "${onlyClass}".`);
  }
  // `--scope=class` / `--scope=general`: criar só um dos dois escopos. Os
  // gerais são compartilhados por várias classes, então é comum querer os de
  // classe primeiro e deixar os gerais para quando as outras forem remapeadas.
  const onlyScope = process.argv
    .find((a) => a.startsWith('--scope='))
    ?.slice('--scope='.length);
  if (onlyScope && onlyScope !== 'class' && onlyScope !== 'general') {
    throw new Error('--scope aceita "class" ou "general".');
  }
  // `--only="Nome, Outro"`: exatamente estes, para destravar um caso pontual
  // sem arrastar a leva inteira junto.
  const onlyNames = process.argv
    .find((a) => a.startsWith('--only='))
    ?.slice('--only='.length)
    .split(',')
    .map((n) => n.trim())
    .filter(Boolean);
  const full = buildPlan(raw);
  let plan = onlyScope ? full.filter((t) => t.scope === onlyScope) : full;
  if (onlyNames?.length) {
    const wanted = new Set(onlyNames.map(talentNameKey));
    plan = plan.filter((t) => wanted.has(talentNameKey(t.name)));
    const missing = onlyNames.filter(
      (n) => !plan.some((t) => talentNameKey(t.name) === talentNameKey(n))
    );
    if (missing.length) {
      throw new Error(`Fora do plano: ${missing.join(', ')}.`);
    }
    console.log(`Filtro --only: ${plan.length} talento(s).`);
  }
  if (onlyScope) {
    console.log(
      `Filtro --scope=${onlyScope}: ${plan.length} de ${full.length} talento(s).`
    );
  }

  const known = new Set<string>();
  for (const d of await TalentModel.find({})
    .select('name')
    .lean<ITalentDoc[]>())
    known.add(talentNameKey(d.name));
  for (const c of await ClassModel.find({})
    .select('talents.name')
    .lean<{ talents?: { name: string }[] }[]>())
    for (const t of c.talents ?? []) known.add(talentNameKey(t.name));

  const result = await runCreate(plan, TalentModel, known, apply);
  console.log(
    `${apply ? 'Criados' : 'A criar'}: ${result.created.length}; pulados: ${result.skipped.length}`
  );
  for (const s of result.skipped) console.log(`  pulado: ${s.name} (${s.why})`);
  // Filtrado, a prévia vai para um arquivo próprio: não pode sobrescrever a
  // prévia completa com um recorte.
  const previewFile = onlyNames?.length
    ? `talentos-a-criar-avulsos-preview.md`
    : onlyClass || onlyScope
      ? `talentos-a-criar${onlyClass ? `-${onlyClass}` : ''}${onlyScope ? `-${onlyScope}` : ''}-preview.md`
      : 'talentos-a-criar-preview.md';
  if (!apply) writeFileSync(previewFile, renderPreview(plan));
  const after = await snapshot(TalentModel);
  console.log(
    apply ? 'Depois:' : 'Depois (projetado, nada gravado):',
    apply
      ? after
      : {
          total: after.total + result.created.length,
          classScoped:
            after.classScoped +
            plan.filter(
              (t) => t.scope === 'class' && result.created.includes(t.name)
            ).length,
          grantGap: after.grantGap + result.created.length,
        }
  );
  if (!apply) console.log(`Prévia: ${previewFile}`);
  await disconnectDB();
}

if (process.argv[1]?.endsWith('createMissingTalents.ts')) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
