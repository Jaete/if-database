/**
 * Prévia dos talentos CONCEDIDOS: SÓ LEITURA (apenas `find`; o banco do .env é
 * a produção). Lê as classes (talentos, características, arquétipos, listas de
 * escolha), os talentos gerais, as raças e as fichas; classifica o que cada
 * origem concede com `lib/talentGrantParse.ts` e escreve:
 *   - talentos-concessoes-preview.md   (a prévia para revisão)
 *   - talentos-a-criar.json            (talentos concedidos que não existem; NÃO criados)
 * Roda com `npm run preview:talentgrants`.
 */
import 'dotenv/config';
import { writeFileSync } from 'node:fs';
import { connectDB } from '../lib/db';
import type ICharacterClass from '../db/classes/class.d';
import type { IClassFeature } from '../db/classes/class.d';
import type ITalentDoc from '../db/talents/talent.d';
import { classSlug as slugOf } from '../db/l10n/classes';
import { archetypeFeatureLevel } from '../lib/archetypeFeatureLevel';
import {
  archSourceRef,
  catalogSourceRef,
  featureSourceRef,
  generalSourceRef,
  talentSourceRef,
} from '../lib/talentGrants';
import type { GrantTarget, ITalentGrant } from '../lib/talentGrants';
import { normalizeMarks, parseTalentGrants } from '../lib/talentGrantParse';
import type {
  ExcludeReason,
  GrantConfidence,
  IExcludedGrant,
  IParsedGrant,
  OriginKind,
} from '../lib/talentGrantParse';
import {
  buildKnownTalentNames,
  nameTokens,
  parseTalentRequirement,
  talentNameKey,
} from '../lib/talentLock';
import {
  classNameVariants,
  talentRequirementText,
} from '../lib/talentRequirement';
import { classTalentOptions } from '../services/talentCatalog';

interface IRaceTraitDoc {
  name?: string;
  description?: string;
}
interface IRaceDoc {
  name: string;
  slug: string;
  traits?: IRaceTraitDoc[];
  subraces?: { name: string; slug: string; traits?: IRaceTraitDoc[] }[];
}
interface IPlayerDoc {
  name?: string;
  status?: string;
  class?: string;
  classId?: unknown;
  level?: number;
  talents?: { key?: string; level?: number; name?: string; source?: string }[];
  archetype?: { slug?: string; features?: string[] };
  catalogPicks?: { catalog: string; item: string; level: number }[];
}

/** Uma origem com texto, pronta para o leitor. */
interface IOrigin {
  ref: string;
  kind: OriginKind;
  /** Rótulo legível do tipo. */
  kindLabel: string;
  name: string;
  /** Classe dona (nome), ou "Geral" / "Raça". */
  owner: string;
  classSlug?: string;
  level?: number;
  text: string;
}

interface IFound {
  origin: IOrigin;
  parsed: IParsedGrant;
}
interface IMissed {
  origin: IOrigin;
  excerpt: string;
}

const KIND_LABEL: Record<OriginKind, string> = {
  talent: 'talento de classe',
  feature: 'característica de classe',
  arch: 'característica de arquétipo',
  cat: 'item de lista de escolha',
  general: 'talento geral',
  race: 'característica de raça',
};
const CONF_LABEL: Record<GrantConfidence, string> = {
  alta: 'alta',
  media: 'média',
  baixa: 'baixa',
};
const EXCLUDE_LABEL: Record<ExcludeReason, string> = {
  beneficios: 'ganha os benefícios do talento (não concede o talento)',
  'aliado-montaria-familiar': 'talento do aliado, da montaria ou do familiar',
  self: 'concessão de si mesmo',
  'progressao-da-classe': 'progressão normal de talentos da classe',
  'lista-sem-nomes': 'lista anunciada sem nomes legíveis',
  'sem-concessao-anterior': 'alternativa "se já possui" sem concessão acima',
};

const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();
const code = (s: string) => `\`${oneLine(s).replace(/`/g, "'")}\``;

// "talento de artilharia Passo do X" → "Passo do X" (mesmo palpite do relatório
// de pré-requisitos).
const guessName = (piece: string) =>
  piece
    .replace(/^.*?\btalentos?\b/i, '')
    .replace(/\s+antes de\b.*$/i, '')
    .trim()
    .replace(/^ou\s+\S+(?:\s+de\s+classe)?\s+/i, '')
    .replace(/^(?:de|do|da)\s+\S+\s+(?=\S+\s+\S)/i, '')
    .replace(/^(?:avançados?|temporal|de\s+\S+)\s+(?=\S)/i, '');

/** Os nomes que um alvo cita (inclui alternativas e o que ganha ao repetir). */
function targetNames(target: GrantTarget | undefined): string[] {
  if (!target) return [];
  if (target.kind === 'named' || target.kind === 'oneOf') return target.names;
  if (target.kind === 'requires') return [target.name];
  return [];
}
function grantNames(grant: ITalentGrant): string[] {
  return [
    ...targetNames(grant.target),
    ...targetNames(grant.fallback),
    ...targetNames(grant.onRepeat),
  ];
}

const describeTarget = (t: GrantTarget): string => {
  switch (t.kind) {
    case 'named':
      return `fixo: ${t.names.join(' + ')}`;
    case 'oneOf':
      return `escolha de um: ${t.names.join(' | ')}${
        t.includeFrom ? ` (+ ${t.includeFrom.join(', ')})` : ''
      }`;
    case 'category':
      return `categoria: ${t.category}`;
    case 'requires':
      return `talento que exija ${t.name}${t.orSelf ? ' (ou o próprio)' : ''}`;
    case 'classList':
      return `talento da classe ${t.classSlug}`;
    case 'free':
      return `livre: ${t.label}`;
  }
};

async function main() {
  await connectDB();
  const { default: Cls } = await import('../db/classes/classes');
  const { default: Talent } = await import('../db/talents/talents');
  const { default: Race } = await import('../db/races/races');
  const { default: Player } = await import('../db/players/players');

  // Só leitura: tudo abaixo é `find`.
  const classes = await Cls.find({})
    .select('name slug aliases talents features archetypes levels catalogs')
    .sort({ name: 1 })
    .lean<ICharacterClass[]>();
  const general = await Talent.find({})
    .sort({ category: 1, name: 1 })
    .lean<ITalentDoc[]>();
  const races = await Race.find({}).lean<IRaceDoc[]>();
  const players = await Player.find({})
    .select('name status class classId level talents archetype catalogPicks')
    .lean<IPlayerDoc[]>();

  // ---- índice de nomes de talento e de característica
  interface IPlace {
    label: string;
    scope: 'class' | 'general';
    classSlug?: string;
    category?: string;
    prerequisites?: string;
    description?: string;
  }
  const talentAt = new Map<string, IPlace[]>();
  const featureAt = new Map<string, string[]>();
  const addTalent = (name: string, place: IPlace) => {
    const keys = new Set([talentNameKey(name)]);
    // "Pontaria: Saque Rápido" também é citado só por "Saque Rápido".
    if (name.includes(':')) keys.add(talentNameKey(name.split(':').pop()!));
    for (const k of keys) {
      if (!k) continue;
      talentAt.set(k, [...(talentAt.get(k) ?? []), place]);
    }
  };
  const addFeature = (name: string, label: string) => {
    const k = talentNameKey(name);
    if (k) featureAt.set(k, [...(featureAt.get(k) ?? []), label]);
  };
  const allTalentNames: string[] = [];
  const classByName = new Map(classes.map((c) => [c.name, c]));
  for (const c of classes) {
    for (const t of c.talents ?? []) {
      addTalent(t.name, {
        label: `talento da classe ${c.name}`,
        scope: 'class',
        classSlug: c.slug,
        category: c.name,
        prerequisites: talentRequirementText(t),
        description: t.description,
      });
      allTalentNames.push(t.name);
    }
    for (const f of c.features ?? [])
      addFeature(f.name, `característica da classe ${c.name}`);
    for (const a of c.archetypes ?? [])
      for (const f of a.features ?? [])
        addFeature(f.name, `habilidade do arquétipo ${a.name} (${c.name})`);
  }
  for (const t of general) {
    addTalent(t.name, {
      label: `talento geral (${t.category ?? 'sem categoria'})`,
      scope: 'general',
      category: t.category,
      prerequisites: t.prerequisites,
      description: t.benefit,
    });
    allTalentNames.push(t.name);
  }
  const classRefs = classes.map((c) => ({
    name: c.name,
    slug: c.slug,
    aliases: c.aliases,
  }));

  // ---- as origens
  const origins: IOrigin[] = [];
  const featureLevelOf = (c: ICharacterClass, f: IClassFeature) => {
    if (typeof f.level === 'number' && f.level > 0) return f.level;
    const key = talentNameKey(f.name);
    const row = (c.levels ?? []).find((l) =>
      (l.features ?? []).some((n) => talentNameKey(n) === key)
    );
    return row?.level;
  };
  for (const c of classes) {
    const options = classTalentOptions(c);
    (c.talents ?? []).forEach((t, i) => {
      const text = [t.description, t.requirement && `Requer ${t.requirement}`]
        .filter(Boolean)
        .join('\n');
      if (!text) return;
      origins.push({
        ref: talentSourceRef(
          c.slug,
          options[i]?.key.split(':')[1] ?? slugOf(t.name)
        ),
        kind: 'talent',
        kindLabel: KIND_LABEL.talent,
        name: t.name,
        owner: c.name,
        classSlug: c.slug,
        level: t.level,
        text,
      });
    });
    for (const f of c.features ?? []) {
      if (!f.description) continue;
      origins.push({
        ref: featureSourceRef(c.slug, slugOf(f.name)),
        kind: 'feature',
        kindLabel: KIND_LABEL.feature,
        name: f.name,
        owner: c.name,
        classSlug: c.slug,
        level: featureLevelOf(c, f),
        text: f.description,
      });
    }
    for (const a of c.archetypes ?? []) {
      for (const f of a.features ?? []) {
        if (!f.description) continue;
        origins.push({
          ref: archSourceRef(c.slug, a.slug, slugOf(f.name)),
          kind: 'arch',
          kindLabel: KIND_LABEL.arch,
          name: `${a.name} / ${f.name}`,
          owner: c.name,
          classSlug: c.slug,
          level: archetypeFeatureLevel(f) ?? undefined,
          text: f.description,
        });
      }
    }
    for (const k of c.catalogs ?? []) {
      for (const item of k.items ?? []) {
        if (!item.description) continue;
        origins.push({
          ref: catalogSourceRef(c.slug, k.slug, slugOf(item.name)),
          kind: 'cat',
          kindLabel: KIND_LABEL.cat,
          name: `${k.name} / ${item.name}`,
          owner: c.name,
          classSlug: c.slug,
          text: item.description,
        });
      }
    }
  }
  for (const t of general) {
    const text = [t.benefit, t.special, t.description]
      .filter(Boolean)
      .join('\n');
    if (!text) continue;
    origins.push({
      ref: generalSourceRef(t.slug),
      kind: 'general',
      kindLabel: KIND_LABEL.general,
      name: `${t.name} (${t.category ?? '—'})`,
      owner: 'Talentos gerais',
      text,
    });
  }
  for (const r of races) {
    const traits: { label: string; slug: string; trait: IRaceTraitDoc }[] = [
      ...(r.traits ?? []).map((t) => ({
        label: r.name,
        slug: r.slug,
        trait: t,
      })),
      ...(r.subraces ?? []).flatMap((s) =>
        (s.traits ?? []).map((t) => ({
          label: `${r.name} / ${s.name}`,
          slug: `${r.slug}/${s.slug}`,
          trait: t,
        }))
      ),
    ];
    for (const { label, slug, trait } of traits) {
      if (!trait.description) continue;
      origins.push({
        ref: `race:${slug}:${slugOf(trait.name ?? 'traco')}`,
        kind: 'race',
        kindLabel: KIND_LABEL.race,
        name: `${label} / ${trait.name ?? '—'}`,
        owner: 'Raças',
        text: trait.description,
      });
    }
  }

  // ---- leitura
  const found: IFound[] = [];
  const excluded: { origin: IOrigin; item: IExcludedGrant }[] = [];
  const missed: IMissed[] = [];
  const bareName = (o: IOrigin) => o.name.split(' / ').pop() ?? o.name;
  for (const origin of origins) {
    const result = parseTalentGrants(origin.text, {
      kind: origin.kind,
      selfName: bareName(origin),
      classSlug: origin.classSlug,
      knownNames: allTalentNames,
      classes: classRefs,
    });
    for (const parsed of result.grants) found.push({ origin, parsed });
    for (const item of result.excluded) excluded.push({ origin, item });
    // Frases que falam de "talento bônus" e não geraram nada: possível perda.
    const covered = new Set([
      ...result.grants.map((g) => g.excerpt),
      ...result.excluded.map((e) => e.excerpt),
    ]);
    for (const sentence of origin.text.split(/(?<=[.!?])\s+|\n+/)) {
      const s = normalizeMarks(sentence).trim();
      if (
        /talentos?\s+(?:b[ôo]nus|adicion(?:al|ais)|extras?)\b|como\s+(?:um\s+)?talento\s+b[ôo]nus|como\s+b[ôo]nus\s*(?:[.,;]|$)/i.test(
          s
        ) &&
        !/\ba cada\b|montaria|aliado|chocobo|famil/i.test(s) &&
        // Alternativa, flag de pré-requisito e "o recebe": o leitor os anexa à concessão.
        !(
          result.grants.length > 0 &&
          (/^(?:se|caso)\b/i.test(s) ||
            /pr[eé]-?requisitos/i.test(s) ||
            /^(?:ela|ele|você)\s+o\s+recebe/i.test(s))
        ) &&
        ![...covered].some(
          (c) => c.startsWith(s.slice(0, 60)) || s.startsWith(c.slice(0, 60))
        )
      )
        missed.push({
          origin,
          excerpt: s.length > 280 ? `${s.slice(0, 277)}...` : s,
        });
    }
  }

  // ---- onde cada nome alvo existe
  const resolve = (name: string) => {
    const key = talentNameKey(name);
    const places = talentAt.get(key) ?? [];
    const features = featureAt.get(key) ?? [];
    return { places, features };
  };
  const existsLabel = (name: string) => {
    const { places, features } = resolve(name);
    if (places.length)
      return `existe: ${[...new Set(places.map((p) => p.label))].join('; ')}`;
    if (features.length)
      return `NÃO existe como talento (só como ${[...new Set(features)].slice(0, 2).join('; ')})`;
    return 'NÃO existe no catálogo';
  };

  // ---- relatório
  const out: string[] = [];
  const uniqueNames = new Map<string, { name: string; by: Set<string> }>();
  for (const { origin, parsed } of found) {
    for (const n of grantNames(parsed.grant)) {
      const k = talentNameKey(n);
      const entry = uniqueNames.get(k) ?? { name: n, by: new Set<string>() };
      entry.by.add(`${origin.owner}: ${bareName(origin)}`);
      uniqueNames.set(k, entry);
    }
  }
  const existingNames = [...uniqueNames.entries()].filter(
    ([, v]) => resolve(v.name).places.length > 0
  );
  const missingNames = [...uniqueNames.entries()].filter(
    ([, v]) => resolve(v.name).places.length === 0
  );

  // contagens
  const byKind: Record<string, number> = {};
  const byConf: Record<string, number> = {};
  const byOrigin: Record<string, number> = {};
  for (const { origin, parsed } of found) {
    byKind[parsed.grant.target.kind] =
      (byKind[parsed.grant.target.kind] ?? 0) + 1;
    byConf[parsed.confidence] = (byConf[parsed.confidence] ?? 0) + 1;
    byOrigin[origin.kind] = (byOrigin[origin.kind] ?? 0) + 1;
  }
  const originsWith = new Set(found.map((f) => f.origin.ref)).size;
  const rowsOf = (m: Record<string, number>, label?: (k: string) => string) =>
    Object.entries(m)
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `- ${label ? label(k) : k}: **${v}**`);

  out.push(
    '# Talentos concedidos: prévia de leitura',
    '',
    'Gerado por `scripts/previewTalentGrants.ts` (SOMENTE LEITURA: nada foi gravado). Nada aqui é aplicado; é para revisão.',
    '',
    '## Resumo',
    '',
    `- Origens lidas: **${origins.length}**; com concessão: **${originsWith}**`,
    `- Concessões lidas: **${found.length}**`,
    `- Trechos descartados como falso positivo: **${excluded.length}**`,
    `- Trechos com "talento bônus" que o leitor NÃO leu: **${missed.length}**`,
    `- Nomes de talento alvo distintos: **${uniqueNames.size}** (existem como talento: **${existingNames.length}**; NÃO existem: **${missingNames.length}**)`,
    '',
    '**Por tipo de alvo**',
    '',
    ...rowsOf(byKind),
    '',
    '**Por confiança**',
    '',
    ...rowsOf(byConf, (k) => CONF_LABEL[k as GrantConfidence]),
    '',
    '**Por tipo de origem**',
    '',
    ...rowsOf(byOrigin, (k) => KIND_LABEL[k as OriginKind]),
    ''
  );

  // ---- por classe
  const ownerOrder = [
    ...classes.map((c) => c.name),
    'Talentos gerais',
    'Raças',
  ];
  for (const owner of ownerOrder) {
    const items = found.filter((f) => f.origin.owner === owner);
    const dropped = excluded.filter((e) => e.origin.owner === owner);
    if (!items.length && !dropped.length) continue;
    out.push(`## ${owner}`, '');
    const refs = [...new Set(items.map((f) => f.origin.ref))];
    for (const ref of refs) {
      const group = items.filter((f) => f.origin.ref === ref);
      const o = group[0].origin;
      out.push(
        `### ${o.name}`,
        '',
        `- Tipo: ${KIND_LABEL[o.kind]} · Nível: ${o.level ?? '—'} · Origem: ${code(o.ref)}`
      );
      for (const { parsed } of group) {
        const g = parsed.grant;
        const flags = [
          g.count && g.count > 1 ? `quantidade ${g.count}` : '',
          g.levels ? `níveis ${g.levels.join(', ')}` : '',
          g.ignorePrerequisites === true ? 'ignora pré-requisitos' : '',
          g.ignorePrerequisites === false ? 'deve cumprir pré-requisitos' : '',
          g.treatAs ? 'tratado como se tivesse' : '',
          g.levelAsBab ? 'nível de personagem como BBA' : '',
          g.note ? `nota: ${g.note}` : '',
        ].filter(Boolean);
        out.push(
          '',
          `- **${g.id}** (confiança ${CONF_LABEL[parsed.confidence]}): ${describeTarget(g.target)}`,
          `  - Frase: "${oneLine(parsed.excerpt)}"`
        );
        if (flags.length) out.push(`  - Flags: ${flags.join('; ')}`);
        if (g.fallback)
          out.push(`  - Se já possui: ${describeTarget(g.fallback)}`);
        if (g.onRepeat)
          out.push(`  - Ao repetir: ${describeTarget(g.onRepeat)}`);
        for (const n of grantNames(g)) out.push(`  - ${n}: ${existsLabel(n)}`);
      }
      out.push('');
    }
    if (dropped.length) {
      out.push('**Descartados:**', '');
      for (const { origin, item } of dropped)
        out.push(
          `- ${origin.name}: ${EXCLUDE_LABEL[item.reason]}${
            item.names?.length ? ` (${item.names.join(', ')})` : ''
          } — "${oneLine(item.excerpt).slice(0, 140)}"`
        );
      out.push('');
    }
  }

  // ---- em dúvida
  out.push('## Em dúvida (para revisão)', '');
  const doubt: string[] = [];
  for (const { origin, parsed } of found) {
    const reasons: string[] = [];
    if (parsed.confidence !== 'alta')
      reasons.push(`confiança ${CONF_LABEL[parsed.confidence]}`);
    for (const n of grantNames(parsed.grant)) {
      const { places, features } = resolve(n);
      if (!places.length && features.length)
        reasons.push(`"${n}" existe só como característica, não como talento`);
      else if (!places.length && parsed.confidence !== 'alta')
        reasons.push(`"${n}" não existe no catálogo`);
    }
    if (parsed.grant.target.kind === 'free')
      reasons.push('alvo livre: sem lista no catálogo');
    if (parsed.grant.note === 'temporário')
      reasons.push('concessão temporária (modo), talvez não seja bônus fixo');
    if (reasons.length)
      doubt.push(
        `- ${origin.owner} / ${origin.name} (${parsed.grant.id}, ${describeTarget(parsed.grant.target)}): ${[
          ...new Set(reasons),
        ].join('; ')}`
      );
  }
  for (const { origin, item } of excluded) {
    if (item.reason === 'self') {
      const same = (item.names ?? []).filter((n) =>
        resolve(n).places.some((p) => p.scope === 'general')
      );
      if (same.length)
        doubt.push(
          `- ${origin.owner} / ${origin.name}: o talento de classe "${same.join(', ')}" concede um talento de mesmo nome que EXISTE como geral; foi descartado como "concessão de si mesmo", mas pode ser a concessão do geral`
        );
    }
    if (item.reason === 'sem-concessao-anterior')
      doubt.push(
        `- ${origin.owner} / ${origin.name}: alternativa "se já possui" sem concessão lida acima — "${oneLine(item.excerpt).slice(0, 120)}"`
      );
    if (item.reason === 'lista-sem-nomes')
      doubt.push(
        `- ${origin.owner} / ${origin.name}: "um dos seguintes talentos" sem nomes na frase — "${oneLine(item.excerpt).slice(0, 120)}"`
      );
  }
  for (const m of missed)
    doubt.push(
      `- NÃO LIDO: ${m.origin.owner} / ${m.origin.name}: "${oneLine(m.excerpt)}"`
    );
  out.push(...(doubt.length ? doubt : ['_Nada em dúvida._']), '');

  // ---- talentos a criar
  interface IToCreate {
    name: string;
    scope: 'general' | 'class';
    classSlug?: string;
    category?: string;
    prerequisites?: string;
    description?: string;
    descriptionSource:
      'texto da origem' | 'característica de mesmo nome' | 'sem descrição';
    grantedBy: { ref: string; label: string }[];
    asFeature?: string[];
    note?: string;
  }
  const toCreate: IToCreate[] = [];
  const classOf = (slug?: string) => classes.find((c) => c.slug === slug);
  for (const [, entry] of missingNames) {
    const name = entry.name;
    const grantors = found.filter((f) =>
      grantNames(f.parsed.grant).some(
        (n) => talentNameKey(n) === talentNameKey(name)
      )
    );
    const grantorClasses = [
      ...new Set(
        grantors
          .map((g) => g.origin.classSlug)
          .filter((s): s is string => Boolean(s))
      ),
    ];
    const featureHits = resolve(name).features;
    // Escopo: um nome que a classe descreve como característica, ou que só uma
    // classe concede, é da classe; o resto é geral.
    const onlyOneClass =
      grantorClasses.length === 1 &&
      grantors.every((g) => g.origin.classSlug === grantorClasses[0]);
    const scope: 'general' | 'class' = onlyOneClass ? 'class' : 'general';
    let description: string | undefined;
    let descriptionSource: IToCreate['descriptionSource'] = 'sem descrição';
    let prerequisites: string | undefined;
    // 1) o texto da origem traz o talento descrito logo depois da frase.
    for (const g of grantors) {
      const text = g.origin.text;
      const at = text.indexOf(g.parsed.excerpt.slice(0, 60));
      if (at < 0) continue;
      const rest = text.slice(at + g.parsed.excerpt.length);
      const para = rest
        .replace(/^[\s.]*\n\n/, '\n\n')
        .match(
          /^\s*\n\n([^\n]{1,60})\n([\s\S]{20,900}?)(?=\n\n[^\n]{1,60}\n|\n\n$|$)/
        );
      const heading = para?.[1]?.trim();
      if (para && heading && !/[.:;]$/.test(heading)) {
        description = para[2].trim();
        descriptionSource = 'texto da origem';
        const pre = /pr[eé]-?requisitos?:\s*([^\n]+)/i.exec(description);
        if (pre) prerequisites = pre[1].trim();
        break;
      }
    }
    // 2) uma característica de mesmo nome (a classe a descreve).
    if (!description && featureHits.length) {
      for (const c of classes) {
        const f = (c.features ?? []).find(
          (x) => talentNameKey(x.name) === talentNameKey(name)
        );
        if (f?.description) {
          description = f.description.slice(0, 900);
          descriptionSource = 'característica de mesmo nome';
          break;
        }
      }
    }
    toCreate.push({
      name,
      scope,
      ...(scope === 'class' ? { classSlug: grantorClasses[0] } : {}),
      ...(scope === 'class' && classOf(grantorClasses[0])
        ? { category: classOf(grantorClasses[0])!.name }
        : {}),
      ...(prerequisites ? { prerequisites } : {}),
      ...(description ? { description } : {}),
      descriptionSource,
      grantedBy: grantors.map((g) => ({
        ref: g.origin.ref,
        label: `${g.origin.owner} / ${g.origin.name}`,
      })),
      ...(featureHits.length ? { asFeature: [...new Set(featureHits)] } : {}),
      ...(grantors.some((g) => g.parsed.confidence !== 'alta')
        ? { note: 'nome lido com confiança menor que alta: conferir a grafia' }
        : {}),
    });
  }
  out.push(
    '## Talentos a criar',
    '',
    `Nomes concedidos que não existem como talento em lugar nenhum (classe, arquétipo, geral): **${toCreate.length}**. Os dados prontos estão em \`talentos-a-criar.json\`. NADA foi criado: o usuário aprova a lista primeiro.`,
    ''
  );
  for (const t of toCreate) {
    out.push(
      `### ${t.name}`,
      '',
      `- Escopo sugerido: **${t.scope === 'class' ? `classe ${t.category}` : 'geral'}**${
        t.scope === 'class'
          ? ' (só uma classe o concede)'
          : ' (concedido por mais de uma classe, ou fora de classe)'
      }`,
      `- Concedido por: ${t.grantedBy.map((g) => `${g.label} (${code(g.ref)})`).join('; ')}`,
      `- Pré-requisitos: ${t.prerequisites ?? 'não se sabe'}`,
      `- Descrição: ${
        t.description
          ? `(${t.descriptionSource}, conferir) ${oneLine(t.description).slice(0, 360)}${t.description.length > 360 ? '…' : ''}`
          : 'sem descrição'
      }`
    );
    if (t.asFeature)
      out.push(`- Hoje existe só como: ${t.asFeature.join('; ')}`);
    if (t.note) out.push(`- Atenção: ${t.note}`);
    out.push('');
  }
  writeFileSync(
    'talentos-a-criar.json',
    `${JSON.stringify(toCreate, null, 2)}\n`
  );

  // ---- travas
  const known = buildKnownTalentNames(allTalentNames);
  interface ILockRow {
    owner: string;
    talent: string;
    requirement: string;
    piece: string;
    name: string;
    grantable: boolean;
    asNameOnly: boolean;
  }
  const lockRows: ILockRow[] = [];
  const grantableKeys = new Set(uniqueNames.keys());
  const scanRequirements = (
    owner: string,
    talent: string,
    text: string | undefined,
    names: readonly string[]
  ) => {
    if (!text) return;
    const parsed = parseTalentRequirement(text, known, names);
    for (const piece of parsed.unresolved) {
      const name = guessName(piece).trim();
      lockRows.push({
        owner,
        talent,
        requirement: text,
        piece,
        name,
        grantable: grantableKeys.has(talentNameKey(name)),
        // "de metacanto", "de nível 1": regra de categoria, não um nome.
        asNameOnly: nameTokens(name).length > 0 && /^[A-ZÀ-Þ]/.test(name),
      });
    }
  };
  for (const c of classes)
    for (const t of c.talents ?? [])
      scanRequirements(
        `classe ${c.name}`,
        t.name,
        talentRequirementText(t),
        classNameVariants(c.name, c.aliases)
      );
  for (const t of general)
    scanRequirements(
      `geral (${t.category ?? '—'})`,
      t.name,
      t.prerequisites,
      []
    );
  const grantableLocks = lockRows.filter((r) => r.grantable);
  out.push(
    '## Travas: nomes concedíveis que hoje são desconhecidos',
    '',
    'Pré-requisitos de talento que citam um nome que o catálogo não conhece, e que é o alvo de alguma concessão. Hoje NÃO travam; com os talentos criados (ou só pela regra "trava mesmo se não existir") passariam a travar. A trava em si é da fase 1: o código não foi mudado.',
    ''
  );
  if (grantableLocks.length) {
    for (const r of grantableLocks)
      out.push(
        `- ${r.owner} / **${r.talent}** exige **${r.name}** — pré-requisito: ${code(r.requirement)}`
      );
  } else out.push('_Nenhum._');
  out.push('');

  out.push(
    '## Travas novas pela regra "trava sim, mesmo se não existir"',
    '',
    `Todo talento cujo pré-requisito cita um talento de nome desconhecido (hoje não trava): **${lockRows.length}** exigências em **${new Set(lockRows.map((r) => `${r.owner}|${r.talent}`)).size}** talentos. Inclui os nomes não encontrados de \`talentos-prereqs.md\`. As marcadas "regra de categoria" não são nome de talento: precisam de decisão (ex.: "três talentos de metacanto").`,
    ''
  );
  for (const r of lockRows)
    out.push(
      `- ${r.owner} / **${r.talent}**: ${
        r.asNameOnly
          ? `exige **${r.name}**${r.grantable ? ' (concedível: ver acima)' : ''}`
          : `regra de categoria: ${code(r.piece)}`
      } — pré-requisito: ${code(r.requirement)}`
    );
  out.push('');

  // ---- fichas afetadas
  out.push('## Fichas reais afetadas (só leitura)', '');
  const affected: string[] = [];
  for (const p of players) {
    if (!p.classId || p.status === 'blank' || !p.name) continue;
    const klass = classByName.get(p.class ?? '');
    if (!klass) continue;
    const level = p.level ?? 1;
    const options = classTalentOptions(klass);
    const picked = new Set(
      (p.talents ?? [])
        .filter((t) => t.source !== 'race')
        .map((t) => t.key ?? '')
    );
    const pickedNames = new Set(
      options.filter((o) => picked.has(o.key)).map((o) => o.name)
    );
    const archFeatures = new Set(
      (p.archetype?.features ?? []).map((n) => talentNameKey(n))
    );
    const mine = found.filter(({ origin }) => {
      if (origin.classSlug !== klass.slug) return false;
      if (origin.kind === 'talent') return pickedNames.has(origin.name);
      if (origin.kind === 'feature') return (origin.level ?? 1) <= level;
      if (origin.kind === 'arch') {
        const [archName, featName] = origin.name.split(' / ');
        const arch = (klass.archetypes ?? []).find((a) => a.name === archName);
        return (
          arch?.slug === p.archetype?.slug &&
          archFeatures.has(talentNameKey(featName ?? '')) &&
          (origin.level ?? 1) <= level
        );
      }
      if (origin.kind === 'cat') {
        const [, item] = origin.name.split(' / ');
        return (p.catalogPicks ?? []).some(
          (c) => slugOf(c.item) === slugOf(item ?? '')
        );
      }
      return false;
    });
    const rows: string[] = [];
    for (const { origin, parsed } of mine) {
      const g = parsed.grant;
      const due = g.levels ? g.levels.filter((l) => l <= level) : [level];
      if (due.length === 0) continue;
      const fixed =
        g.target.kind === 'named' ? g.target.names.join(' + ') : null;
      rows.push(
        `  - ${bareName(origin)}: ${
          fixed
            ? `ganharia FIXO ${fixed}${g.treatAs ? ' (conta como possuir)' : ''}`
            : `ficaria PENDENTE (${describeTarget(g.target)})`
        }${g.fallback ? '; se já possui: escolha' : ''}`
      );
    }
    if (rows.length)
      affected.push(
        `- **${p.name.trim()}** — ${klass.name}, nível ${level}`,
        ...rows
      );
  }
  out.push(
    ...(affected.length
      ? affected
      : ['_Nenhuma ficha tem origem com concessão hoje._']),
    ''
  );

  writeFileSync('talentos-concessoes-preview.md', out.join('\n'));
  console.log(
    `talentos-concessoes-preview.md: ${origins.length} origens · ${found.length} concessões · ${excluded.length} descartes · ${missed.length} não lidos`
  );
  console.log(
    `alvos: ${uniqueNames.size} (existem ${existingNames.length}, não existem ${missingNames.length}) · a criar: ${toCreate.length} · travas novas: ${lockRows.length}`
  );
  console.log('por tipo', byKind, 'por confiança', byConf);
  process.exit(0);
}

main();
