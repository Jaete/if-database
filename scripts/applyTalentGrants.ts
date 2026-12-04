/**
 * Grava as DEFINIÇÕES de talentos concedidos (coleção `talentgrants`) a partir
 * do que `lib/talentGrantParse.ts` lê dos textos das classes, dos talentos
 * gerais e das raças.
 *
 *   npx tsx scripts/applyTalentGrants.ts                 # dry-run (padrão)
 *   npx tsx scripts/applyTalentGrants.ts --apply         # grava na coleção real
 *   npx tsx scripts/applyTalentGrants.ts --class=atirador # só uma classe
 *   npx tsx scripts/applyTalentGrants.ts --collection=zz_test_x --apply
 *
 * - Dry-run por padrão: SÓ LEITURA, mostra antes e depois e não grava nada.
 * - Idempotente: rodar de novo sem mudar os textos não muda nada.
 * - NUNCA sobrescreve documento com `curated: true` (editado à mão pela staff).
 * - Confiança alta e média viram a concessão lida; baixa entra como TEXTO LIVRE
 *   (`free`), para a staff definir. `reviewed` só a staff marca.
 * - Não apaga nada: definições cuja origem sumiu do texto só são listadas.
 * - `--collection=` grava noutra coleção (só nomes `zz_test_*` aceitam --apply).
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import type { Model } from 'mongoose';
import { connectDB } from '../lib/db';
import type ICharacterClass from '../db/classes/class.d';
import type ITalentDoc from '../db/talents/talent.d';
import type { ITalentGrantDoc } from '../db/talentGrants/talentGrant.d';
import TalentGrantSchema from '../db/talentGrants/schema';
import type { ITalentGrant } from '../lib/talentGrants';
import { describeGrantTarget } from '../lib/grantedTalents';
import { parseTalentGrants } from '../lib/talentGrantParse';
import type { IParsedGrant } from '../lib/talentGrantParse';
import { buildOrigins } from './talentGrantOrigins';
import type { IOrigin, IRaceDoc } from './talentGrantOrigins';

type Definition = Pick<
  ITalentGrantDoc,
  'ref' | 'classSlug' | 'sourceKind' | 'sourceName' | 'sourceLevel' | 'grants'
> & { sourceText?: string };

const args = process.argv.slice(2);
const APPLY = args.includes('--apply');
const COLLECTION = args
  .find((a) => a.startsWith('--collection='))
  ?.slice('--collection='.length);
/** `--class=atirador`: só as origens dessa classe, para curar uma por vez. */
const ONLY_CLASS = args
  .find((a) => a.startsWith('--class='))
  ?.slice('--class='.length);

const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();
const MAX_TEXT = 700;

/** Baixa confiança: o que o leitor viu vira texto livre para a staff definir. */
const asFree = (g: ITalentGrant): ITalentGrant => ({
  ...g,
  target: { kind: 'free', label: describeGrantTarget(g.target, g.count) },
  fallback: undefined,
  onRepeat: undefined,
});

/** Sem chaves `undefined`: o Mongo as descarta, e a comparação precisa bater. */
const clean = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const bareName = (o: IOrigin) => o.name.split(' / ').pop() ?? o.name;

function definitionOf(origin: IOrigin, parsed: IParsedGrant[]): Definition {
  const excerpts = [...new Set(parsed.map((p) => oneLine(p.excerpt)))].join(
    ' '
  );
  return clean({
    ref: origin.ref,
    ...(origin.classSlug ? { classSlug: origin.classSlug } : {}),
    sourceKind: origin.kind,
    sourceName: bareName(origin),
    ...(origin.level ? { sourceLevel: origin.level } : {}),
    grants: parsed.map((p) =>
      p.confidence === 'baixa' ? asFree(p.grant) : p.grant
    ),
    sourceText:
      excerpts.length > MAX_TEXT
        ? `${excerpts.slice(0, MAX_TEXT - 3)}...`
        : excerpts,
  });
}

const sameDefinition = (a: Definition, b: Definition) =>
  JSON.stringify([
    a.classSlug ?? null,
    a.sourceKind,
    a.sourceName,
    a.sourceLevel ?? null,
    a.grants,
    a.sourceText ?? '',
  ]) ===
  JSON.stringify([
    b.classSlug ?? null,
    b.sourceKind,
    b.sourceName,
    b.sourceLevel ?? null,
    b.grants,
    b.sourceText ?? '',
  ]);

const summary = (d: Definition) =>
  d.grants.map((g) => `${g.id}: ${describeGrantTarget(g.target, g.count)}`);

async function main() {
  if (COLLECTION && APPLY && !COLLECTION.startsWith('zz_test_')) {
    throw new Error('--apply com --collection só aceita coleções zz_test_*.');
  }
  await connectDB();
  const { default: Cls } = await import('../db/classes/classes');
  const { default: Talent } = await import('../db/talents/talents');
  const { default: Race } = await import('../db/races/races');
  const Grants: Model<ITalentGrantDoc> = COLLECTION
    ? (mongoose.connection.model(
        'TalentGrantApply',
        TalentGrantSchema,
        COLLECTION
      ) as unknown as Model<ITalentGrantDoc>)
    : ((await import('../db/talentGrants/talentGrants'))
        .default as Model<ITalentGrantDoc>);

  // Só leitura das fontes.
  const classes = await Cls.find({})
    .select('name slug aliases talents features archetypes levels catalogs')
    .sort({ name: 1 })
    .lean<ICharacterClass[]>();
  const general = await Talent.find({}).lean<ITalentDoc[]>();
  const races = await Race.find({}).lean<IRaceDoc[]>();

  const allOrigins = buildOrigins(classes, general, races);
  const origins = ONLY_CLASS
    ? allOrigins.filter((o) => o.classSlug === ONLY_CLASS)
    : allOrigins;
  if (ONLY_CLASS && origins.length === 0) {
    throw new Error(`Nenhuma origem para a classe "${ONLY_CLASS}".`);
  }
  const allTalentNames = [
    ...classes.flatMap((c) => (c.talents ?? []).map((t) => t.name)),
    ...general.map((t) => t.name),
  ];
  const classRefs = classes.map((c) => ({
    name: c.name,
    slug: c.slug,
    aliases: c.aliases,
  }));

  const wanted = new Map<string, Definition>();
  const byConfidence = { alta: 0, media: 0, baixa: 0 };
  for (const origin of origins) {
    const { grants } = parseTalentGrants(origin.text, {
      kind: origin.kind,
      selfName: bareName(origin),
      classSlug: origin.classSlug,
      knownNames: allTalentNames,
      classes: classRefs,
    });
    if (grants.length === 0) continue;
    for (const g of grants) byConfidence[g.confidence] += 1;
    wanted.set(origin.ref, definitionOf(origin, grants));
  }

  const existing = new Map(
    (
      await Grants.find(ONLY_CLASS ? { classSlug: ONLY_CLASS } : {})
        .select(
          'ref classSlug sourceKind sourceName sourceLevel grants sourceText curated -_id'
        )
        .lean<(Definition & { curated?: boolean })[]>()
    ).map((d) => [d.ref, d])
  );

  const create: Definition[] = [];
  const update: { before: Definition; after: Definition }[] = [];
  const curatedKept: string[] = [];
  let unchanged = 0;
  for (const [ref, after] of wanted) {
    const before = existing.get(ref);
    if (!before) create.push(after);
    else if (before.curated) curatedKept.push(ref);
    else if (sameDefinition(clean(before), after)) unchanged += 1;
    else update.push({ before: clean(before), after });
  }
  const stale = [...existing.keys()].filter((r) => !wanted.has(r));

  console.log(
    `${APPLY ? 'APLICANDO' : 'DRY-RUN (nada será gravado)'} em "${Grants.collection.name}"` +
      (ONLY_CLASS ? ` — só a classe "${ONLY_CLASS}"` : '')
  );
  console.log(
    `Origens lidas: ${origins.length}; com concessão: ${wanted.size}; ` +
      `concessões: alta ${byConfidence.alta}, média ${byConfidence.media}, baixa ${byConfidence.baixa} (baixa vira texto livre)`
  );
  console.log(
    `Antes: ${existing.size} documento(s). Depois: ${existing.size + create.length}.`
  );
  console.log(
    `A criar: ${create.length}; a atualizar: ${update.length}; ` +
      `iguais: ${unchanged}; curados (mantidos): ${curatedKept.length}; ` +
      `sem origem no texto (mantidos): ${stale.length}`
  );
  for (const d of create)
    console.log(`  + ${d.ref}\n      ${summary(d).join(' | ')}`);
  for (const { before, after } of update) {
    console.log(
      `  ~ ${after.ref}\n      antes:  ${summary(before).join(' | ')}\n      depois: ${summary(after).join(' | ')}`
    );
  }
  for (const ref of curatedKept) console.log(`  = curado, intocado: ${ref}`);
  for (const ref of stale) console.log(`  ? sem origem no texto: ${ref}`);

  if (!APPLY) {
    console.log('\nNada foi gravado. Use --apply para gravar.');
    return;
  }

  const ops = [...create, ...update.map((u) => u.after)].map((d) => ({
    updateOne: {
      // `curated: { $ne: true }` na busca: uma curadoria feita entre a leitura
      // e a escrita nunca é sobrescrita.
      filter: { ref: d.ref, curated: { $ne: true } },
      update: {
        $set: clean({
          classSlug: d.classSlug,
          sourceKind: d.sourceKind,
          sourceName: d.sourceName,
          sourceLevel: d.sourceLevel,
          grants: d.grants,
          sourceText: d.sourceText,
        }),
        $setOnInsert: { curated: false, reviewed: false },
      },
      upsert: true,
    },
  }));
  if (ops.length > 0) {
    await Grants.bulkWrite(ops, { ordered: false });
  }
  console.log(`\nGravado: ${ops.length} documento(s).`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
