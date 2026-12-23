import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { getConnectionString } from '../lib/db';
import RaceModel from '../db/races/races';
import {
  buildRaceDoc,
  DEFAULT_IMAGE_FOCUS,
  type IArtEntry,
  type IRaceDocResult,
} from '../lib/raceDoc';
import { fold } from '../lib/raceDoc/text';
import { keepSubraceCrests } from '../lib/raceCrest';
import {
  deleteUnreferencedImages,
  uploadedImageIds,
} from '../services/image.service';
import { removeRace } from '../services/race.service';
import { RACE_CREATION_CHOICES } from './data/raceCreationChoices';

/**
 * Cadastro racial 2.0: lê os 7 documentos de `novas-racas/` e grava as raças
 * (Humanos, Elfos, Anões, Orcs, Fadas, Draconatos, Centauros) como cadastro
 * gerenciado.
 *
 * O parser (lib/raceDoc) lê o template dos documentos (regular, mas tolerante)
 * e IGNORA tudo o que é administrativo: orientações de implantação, navegação,
 * conferências, registro de desenvolvimento futuro. As tabelas de "Conferência"
 * servem de checagem automática (habilidades exclusivas por sub-raça, imagens).
 * Este script só traz o que é do CLI: arquivos, tabelas fixas dos 7 documentos,
 * diff e gravação no banco.
 *
 *   npx tsx ./scripts/importRacasV2.ts                 # dry (padrão)
 *   npx tsx ./scripts/importRacasV2.ts --only=elfos,orcs
 *   npx tsx ./scripts/importRacasV2.ts --apply
 */

const DOCS_DIR =
  process.env.RACAS_DIR ?? path.join(__dirname, '..', 'novas-racas');
const ART_FILE = path.join(__dirname, 'data', 'race-art.json');

/** Quantas sub-raças/evoluções cada documento deve trazer. */
const EXPECTED: Record<string, { subraces: number; evolutions: number }> = {
  humanos: { subraces: 5, evolutions: 0 },
  elfos: { subraces: 6, evolutions: 2 },
  anoes: { subraces: 5, evolutions: 0 },
  orcs: { subraces: 5, evolutions: 0 },
  fadas: { subraces: 6, evolutions: 0 },
  draconatos: { subraces: 5, evolutions: 0 },
  centauros: { subraces: 5, evolutions: 0 },
};

/** Slugs já existentes que o novo nome herda (fichas apontam para eles). */
const PRESERVED_SLUGS: Record<string, string> = {
  meridianos: 'humanos-comuns',
  silvanos: 'elfos-comuns',
  thirirl: 'infantaria',
  aethrakar: 'anciao',
};

// Traits whose text says the rules are regulated later (Fase 08 / posteriormente).
const PENDING_BY_TEXT = new Set(['Sangue Rúnico', 'Renascimento Eterno']);

/** Result of the parser, in the shape the report below prints. */
interface IBuildResult {
  data: NonNullable<IRaceDocResult['data']>;
  warnings: string[];
  errors: string[];
  images: IRaceDocResult['images'];
}

function buildRace(
  docKey: string,
  text: string,
  art: Record<string, IArtEntry>
): IBuildResult {
  const result = buildRaceDoc(text, {
    expected: EXPECTED[docKey],
    preservedSlugs: PRESERVED_SLUGS,
    choices: RACE_CREATION_CHOICES[docKey] ?? {},
    art,
    pendingByName: PENDING_BY_TEXT,
    // Fadas: the base traits do not pass to sheets of a sub-race.
    baseOnlyEmpty: docKey === 'fadas',
  });
  if (!result.data) {
    throw new Error(
      `${docKey}: ${result.issues.map((i) => i.message).join(' ')}`
    );
  }
  const printable = (level: 'error' | 'warning') =>
    result.issues
      .filter((i) => i.level === level)
      .map(
        (i) => `${i.where}: ${i.message}${i.line ? ` (linha ${i.line})` : ''}`
      );
  const warnings = printable('warning');
  if (result.data.slug !== docKey)
    warnings.push(
      `slug da raça "${result.data.slug}" difere da chave "${docKey}".`
    );
  return {
    data: result.data,
    warnings,
    errors: printable('error'),
    images: result.images,
  };
}

// ── Banco: diff, aplicação ───────────────────────────────

type TDoc = Record<string, unknown>;

const SCALARS = [
  'name',
  'access',
  'rarity',
  'epithet',
  'aka',
  'height',
  'maturity',
  'longevity',
  'size',
  'speed',
  'age',
  'alignment',
  'languages',
  'languagesOverride',
  'abilityScoreIncrease',
  'abilityBonusOverride',
  'creationGrants',
  'familyLineExamples',
  'managed',
  'sourceUrl',
] as const;

const LONG = ['history', 'behavior', 'physical'] as const;

const show = (v: unknown) => {
  if (v === undefined || v === null || v === '') return '∅';
  const s = String(v).replace(/\s+/g, ' ');
  return s.length > 70 ? `${s.slice(0, 67)}…` : s;
};

function diffProfile(before: TDoc | undefined, after: TDoc, label: string) {
  const lines: string[] = [];
  const cleared: string[] = [];
  for (const key of [...SCALARS, ...LONG]) {
    const b = before?.[key];
    const a = after[key];
    if (JSON.stringify(b ?? null) === JSON.stringify(a ?? null)) continue;
    if (b && !a) cleared.push(`${label}.${key}`);
    if ((LONG as readonly string[]).includes(key)) {
      lines.push(
        `${label}.${key}: ${String(b ?? '').length} → ${String(a ?? '').length} caracteres`
      );
    } else {
      lines.push(`${label}.${key}: ${show(b)} → ${show(a)}`);
    }
  }
  return { lines, cleared };
}

function imageIds(doc?: TDoc | null) {
  if (!doc) return new Set<string>();
  const subs = (doc.subraces as TDoc[] | undefined) ?? [];
  const evos = (doc.evolutions as TDoc[] | undefined) ?? [];
  const urls = [
    doc.crest as string | undefined,
    ...((doc.images as { url?: string }[] | undefined) ?? []).map((i) => i.url),
    ...[...subs, ...evos].map(
      (s) => (s.image as { url?: string } | undefined)?.url
    ),
    ...subs.map((s) => s.crest as string | undefined),
  ];
  return uploadedImageIds(urls);
}

type TImage = { url?: string; focus?: string };

/**
 * The parser gives every image the default focus. A replace would wipe the
 * focus the staff set by hand, so an image whose url is unchanged keeps the
 * stored one (cover by position; sub-race and evolution by slug).
 */
function keepFocus(doc: TDoc, existing?: TDoc | null) {
  let kept = 0;
  let fresh = 0;
  const reuse = (next: TImage | undefined, old: TImage | undefined) => {
    if (!next) return next;
    if (old && old.url === next.url && old.focus) {
      kept += 1;
      return { ...next, focus: old.focus };
    }
    fresh += 1;
    return { ...next, focus: next.focus ?? DEFAULT_IMAGE_FOCUS };
  };
  const oldBySlug = (key: 'subraces' | 'evolutions') =>
    new Map(
      ((existing?.[key] as TDoc[] | undefined) ?? []).map((s) => [
        s.slug as string,
        s.image as TImage | undefined,
      ])
    );
  const oldSubs = oldBySlug('subraces');
  const oldEvos = oldBySlug('evolutions');
  const oldCovers = (existing?.images as TImage[] | undefined) ?? [];
  const withImage = (
    list: TDoc[] | undefined,
    old: Map<string, TImage | undefined>
  ) =>
    list?.map((s) => ({
      ...s,
      ...(s.image
        ? { image: reuse(s.image as TImage, old.get(s.slug as string)) }
        : {}),
    }));
  const next: TDoc = { ...doc };
  next.images = ((doc.images as TImage[] | undefined) ?? []).map((img, i) =>
    reuse(img, oldCovers[i])
  );
  next.subraces = withImage(doc.subraces as TDoc[], oldSubs);
  if (doc.evolutions)
    next.evolutions = withImage(doc.evolutions as TDoc[], oldEvos);
  return { doc: next, kept, fresh };
}

async function main() {
  const apply = process.argv.includes('--apply');
  if (apply && process.argv.includes('--dry')) {
    throw new Error('Use --dry OU --apply, não os dois.');
  }
  const only = process.argv
    .find((a) => a.startsWith('--only='))
    ?.slice('--only='.length)
    .split(',')
    .map((s) => fold(s))
    .filter(Boolean);

  const artLoaded = fs.existsSync(ART_FILE);
  const art: Record<string, IArtEntry> = artLoaded
    ? JSON.parse(fs.readFileSync(ART_FILE, 'utf8'))
    : {};
  console.log(
    artLoaded
      ? `Imagens: ${Object.keys(art).length} entradas em race-art.json.`
      : 'Imagens ainda não enviadas (scripts/data/race-art.json não existe): usando as URLs diretas do documento como fallback.'
  );

  const files = fs
    .readdirSync(DOCS_DIR)
    .filter((f) => f.endsWith('.md'))
    .map((f) => {
      const m = /^IF_2\.0_([^_]+)_Cadastro/.exec(f);
      return { file: f, key: m ? fold(m[1]) : '' };
    })
    .filter((f) => EXPECTED[f.key]);
  const missing = Object.keys(EXPECTED).filter(
    (k) => !files.some((f) => f.key === k)
  );
  if (missing.length)
    throw new Error(`Documentos ausentes: ${missing.join(', ')}.`);
  const selected = files.filter((f) => !only || only.includes(f.key));
  if (selected.length === 0)
    throw new Error('--only não casou com nenhuma raça.');

  const uri = getConnectionString();
  if (!uri) throw new Error('Conexão com o banco não configurada no .env.');
  await mongoose.connect(uri);

  const players = mongoose.connection.collection('players');
  const citizens = mongoose.connection.collection('citizens');
  let failed = 0;
  const allWarnings: string[] = [];

  const builds = selected.map(({ file, key }) => ({
    key,
    built: buildRace(
      key,
      fs.readFileSync(path.join(DOCS_DIR, file), 'utf8'),
      art
    ),
  }));
  const withErrors = builds.filter((b) => b.built.errors.length > 0);
  if (apply && withErrors.length > 0) {
    for (const { key, built } of withErrors) {
      console.log(`${key}:`);
      for (const e of built.errors) console.log(`  ✗ ${e}`);
    }
    throw new Error('Há erros no parser; nada foi gravado. Rode o --dry.');
  }

  for (const { built } of builds) {
    const { data } = built;
    const existing = await RaceModel.findOne({ slug: data.slug }).lean<TDoc>();
    const focused = keepFocus({ ...data }, existing);
    const doc: TDoc = focused.doc;
    const subs = data.subraces;

    console.log(
      `\n${'═'.repeat(70)}\n${data.name} (${data.slug}) — ${existing ? 'atualizada' : 'criada'}`
    );
    console.log(
      `  acesso ${data.access} · raridade ${data.rarity ?? '—'} · tamanho ${data.size ?? '—'} · deslocamento ${data.speed ?? '—'}`
    );
    console.log(
      `  habilidades comuns: ${data.traits.length} (${data.traits.map((t) => t.name).join(', ')})`
    );
    console.log(
      `  baseOnlyTraits: ${data.baseOnlyTraits ? data.baseOnlyTraits.length : '—'} · override ${data.abilityBonusOverride} · grants ${data.creationGrants ?? '—'}`
    );
    if (data.lineages)
      console.log(
        `  linhagens (${data.lineages.length}): ${data.lineages.map((l) => `${l.name}/${l.element}`).join(', ')}`
      );
    if (data.notes?.length)
      console.log(`  notas da raça: ${data.notes.length}`);
    console.log(`  capa: ${data.images[0]?.url ?? '—'}`);
    console.log(`  sub-raças (${subs.length}):`);
    for (const s of subs) {
      console.log(
        `    · ${s.name} [${s.slug}] apt ${s.abilityBonusOverride ?? '(herda)'} | desl. ${s.speed ?? '(herda)'} | ${s.traits.length} hab. (${s.traits.map((t) => t.name).join(', ')}) | ${s.image?.url ?? 'sem imagem'}${s.availability ? ` | sexo ${s.availability.sex}` : ''}`
      );
    }
    if (data.evolutions?.length) {
      console.log(`  evoluções (${data.evolutions.length}):`);
      for (const e of data.evolutions) {
        console.log(
          `    · ${e.name} [${e.slug}] acesso ${e.access} (${e.rarity ?? '—'}) | ${e.traits.length} hab. (${e.traits.map((t) => `${t.name}${t.options ? `[${t.options.length} opções]` : ''}`).join(', ')}) | ${e.image?.url ?? 'sem imagem'}`
        );
      }
    }
    const upload = built.images.filter((i) => i.via === 'upload').length;
    const fallback = built.images.filter((i) => i.via === 'fallback').length;
    console.log(
      `  imagens: ${upload} via upload, ${fallback} via URL do documento (fallback)`
    );

    // Diff do banco
    const diff = diffProfile(existing ?? undefined, doc, 'raça');
    const cleared = [...diff.cleared];
    const lines = [...diff.lines];
    const oldSubs = new Map(
      ((existing?.subraces as TDoc[] | undefined) ?? []).map((s) => [
        s.slug as string,
        s,
      ])
    );
    for (const s of subs) {
      const d = diffProfile(
        oldSubs.get(s.slug),
        s as unknown as TDoc,
        `sub:${s.slug}`
      );
      lines.push(...(oldSubs.has(s.slug) ? d.lines : [`sub:${s.slug}: NOVA`]));
      cleared.push(...d.cleared);
    }
    const gone = [...oldSubs.keys()].filter(
      (slug) => !subs.some((s) => s.slug === slug)
    );
    if (gone.length) lines.push(`sub-raças removidas: ${gone.join(', ')}`);
    console.log('  diff (escalares):');
    for (const l of lines) console.log(`    ${l}`);
    console.log(
      `  campos limpos: ${cleared.length ? cleared.join(', ') : 'nenhum'}`
    );

    // Fichas apontando para sub-raça que some
    if (existing) {
      const orphan = [
        ...(await players
          .find({ raceId: existing._id })
          .project({ slug: 1, name: 1, raceChoice: 1 })
          .toArray()),
        ...(await citizens
          .find({ raceId: existing._id })
          .project({ slug: 1, name: 1, raceChoice: 1 })
          .toArray()),
      ].filter((p) => {
        const sub = (p.raceChoice as { subrace?: string } | undefined)?.subrace;
        return sub && !subs.some((s) => s.slug === sub);
      });
      if (orphan.length)
        console.log(
          `  fichas com sub-raça removida: ${orphan.map((p) => `${p.slug} (${(p.raceChoice as { subrace?: string }).subrace})`).join(', ')}`
        );
    }

    // Validação de schema
    try {
      await new RaceModel({ ...doc, importedAt: new Date() }).validate();
    } catch (error) {
      built.errors.push(
        `schema: ${error instanceof Error ? error.message : String(error)}`
      );
    }
    if (process.argv.includes('--show')) {
      // Image focus is resolved at write time (kept from the database).
      console.log(
        JSON.stringify(data, (k, v) => (k === 'focus' ? undefined : v), 1)
      );
    }

    if (built.warnings.length) {
      console.log('  avisos do parser:');
      for (const w of built.warnings) console.log(`    ⚠ ${w}`);
      allWarnings.push(...built.warnings.map((w) => `${data.name}: ${w}`));
    } else {
      console.log('  avisos do parser: nenhum');
    }
    if (built.errors.length) {
      failed += 1;
      console.log('  ERROS:');
      for (const e of built.errors) console.log(`    ✗ ${e}`);
      continue;
    }

    // Elfos: ficha do Elfo Estelar antigo é religada à evolução.
    let relink: { id: unknown; slug: string }[] = [];
    let oldEstelar: TDoc | null = null;
    if (data.slug === 'elfos') {
      oldEstelar = await RaceModel.findOne({
        slug: 'elfo-estelar',
      }).lean<TDoc>();
      if (oldEstelar) {
        relink = (
          await players
            .find({ raceId: oldEstelar._id })
            .project({ slug: 1 })
            .toArray()
        ).map((p) => ({ id: p._id, slug: String(p.slug) }));
        console.log(
          `  religar fichas: ${relink.map((r) => r.slug).join(', ') || 'nenhuma'} → raceId elfos, raceChoice {evolution:'elfo-estelar'}; remover raça antiga elfo-estelar`
        );
      } else {
        console.log('  raça antiga elfo-estelar: não existe (nada a religar).');
      }
    }

    if (!apply) continue;

    // ── Gravação
    const before = existing
      ? await RaceModel.findOne({ slug: data.slug })
          .select('_id createdAt summary images crest subraces evolutions')
          .lean<TDoc>()
      : null;
    const summary = existing?.summary;
    const replaced = await RaceModel.findOneAndReplace(
      { slug: data.slug },
      {
        ...doc,
        ...(summary ? { summary } : {}),
        ...(before?.crest ? { crest: before.crest } : {}),
        subraces: keepSubraceCrests(
          doc.subraces as { slug: string }[],
          before?.subraces as { slug: string; crest?: string }[] | undefined
        ),
        importedAt: new Date(),
        ...(before ? { createdAt: before.createdAt } : {}),
      },
      { upsert: true, runValidators: true, returnDocument: 'after' }
    );
    const keep = imageIds(replaced?.toObject() as TDoc);
    await deleteUnreferencedImages(
      [...imageIds(before)].filter((id) => !keep.has(id))
    );
    console.log(
      `  ✓ gravada. Foco das imagens: ${focused.kept} mantido(s) do banco, ${focused.fresh} com o padrão ${DEFAULT_IMAGE_FOCUS}.`
    );

    if (data.slug === 'elfos' && oldEstelar && replaced) {
      // Players store raceId as ObjectId (db/players/schema.ts). Citizens have
      // no race today (raceId is a string there), so only players are relinked.
      for (const r of relink) {
        await players.updateOne(
          { _id: r.id as never },
          {
            $set: {
              raceId: replaced._id,
              race: data.name,
              raceChoice: { evolution: 'elfo-estelar' },
            },
          }
        );
      }
      const removed = await removeRace('elfo-estelar');
      console.log(
        `  ✓ ${relink.length} ficha(s) religada(s); raça antiga elfo-estelar ${removed.success ? 'removida' : 'NÃO removida'}.`
      );
    }
  }

  console.log(`\n${'═'.repeat(70)}`);
  console.log(`Avisos do parser: ${allWarnings.length}`);
  for (const w of allWarnings) console.log(`  ⚠ ${w}`);
  if (failed)
    console.log(
      `\n${failed} raça(s) com erro; nada além das corretas foi gravado.`
    );
  console.log(
    apply
      ? '\nGravação concluída.'
      : '\nDry-run: nada gravado. Use --apply para gravar.'
  );
  await mongoose.disconnect();
  if (failed) process.exit(1);
}

main().catch(async (error) => {
  console.error(error);
  await mongoose.disconnect();
  process.exit(1);
});
