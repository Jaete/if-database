/**
 * Curadoria do Espadachim contra o tópico do fórum (comparação fórum × banco).
 *
 *   npx tsx scripts/curateEspadachim.ts            # dry-run (padrão)
 *   npx tsx scripts/curateEspadachim.ts --apply    # grava (idempotente)
 *
 * O que faz:
 * 1. "Técnicas de Investida": o grupo "Ataques Especiais" (10 itens) só
 *    existia no texto cru de `unparsedSections`; entram ao fim da lista, na
 *    ordem do fórum (o item de lista não tem campo de grupo).
 * 2. Nível mínimo das técnicas: gravado em `requirement` como "Espadachim N",
 *    o único formato que o motor de trava lê ("12º nível" não trava). O texto
 *    "A partir do Nº nível" da descrição fica (não é duplicado).
 * 3. Os 6 transes do Mestre da Espada (habilidades de arquétipo soltas) viram
 *    a lista "Transes" (um por vez nos níveis 3, 6, 9, 12, 15, 18), só com a
 *    habilidade "Transe"; a habilidade-mãe ganha um texto-ponte.
 * 4. Os 19 talentos do Duelista (habilidades de arquétipo soltas) viram a lista
 *    "Talentos de Duelista" (5, 7, …, 19), só com a habilidade de mesmo nome;
 *    o pré-requisito, que o fórum escreve na 1ª linha, vai para `requirement`.
 *    NÃO decide se as escolhas SOMAM às técnicas de investida (indefinido).
 * 5. Aumento de atributo dos níveis 12, 17 e 19: "Talent" → "Talento".
 *
 * Mosqueteiro (Um por Todos / Todos por Um) não é tocado.
 */
import 'dotenv/config';
import { writeFileSync } from 'node:fs';
import mongoose from 'mongoose';
import { connectDB } from '../lib/db';
import ClassModel from '../db/classes/classes';
import PlayerModel from '../db/players/players';
import type ICharacterClass from '../db/classes/class.d';
import type { IClassCatalog, IClassFeature } from '../db/classes/class.d';
import { archetypePickOf, featureKey } from '../db/l10n/classes';
import { getTalentOptions } from '../services/talent.service';
import { archetypeBranchOf, talentScheduleOf } from '../services/talentSlots';
import { archetypeProgressOf } from '../services/classArchetypes.service';
import {
  catalogItemNoun,
  catalogKeywords,
  describeSchedule,
  parsePickSchedule,
  pickLevelsOf,
  stripTreePrefix,
} from '../lib/catalogPicks';
import {
  buildKnownTalentNames,
  talentLockReasons,
  talentNameKey,
} from '../lib/talentLock';
import {
  classNameVariants,
  talentRequiredLevel,
} from '../lib/talentRequirement';

const APPLY = process.argv.includes('--apply');
const REPORT =
  '/tmp/claude-1000/-home-jaete-Projetos-if-database/95354500-ee06-4076-8c1b-4514c153e893/scratchpad/curateEspadachim.txt';

const lines: string[] = [];
const log = (s = '') => {
  lines.push(s);
  console.log(s);
};

/* ------------------------------------------------------------------ *
 * Definições
 * ------------------------------------------------------------------ */

const TECH_SLUG = 'tecnicas-de-investida';

/** Nível mínimo das técnicas (fórum, "(NvN+)"), por nome. */
const TECH_LEVELS: Record<string, number> = {
  'Alcance Mantido': 4,
  Continuidade: 8,
  'Vontade Férrea': 8,
  'Talento Crítico': 12,
  'Golpe Crítico': 12,
  Aceleração: 12,
  'Evasão Aprimorada': 12,
  'Ataque de Oportunidade': 12,
  'Confusão Sobrenatural': 12,
  'Perfurar Defesas': 14,
  'Crítico Preciso': 16,
  'Golpe Essencial': 18,
  'Xeque-Mate': 16,
  'Drenagem Mágica': 12,
  Saraivada: 8,
  'Enxame de Ferro': 8,
};

/** O grupo "Ataques Especiais", na ordem do fórum. */
const SPECIAL_ATTACKS = [
  'Xeque-Mate',
  'Toque Leve',
  'Drenagem Mágica',
  'Lâmina Distante',
  'Transfixar',
  'Saraivada',
  'Golpe Paralisante',
  'Veneno Instantâneo',
  'Turbilhão',
  'Enxame de Ferro',
];

const TRANCE = {
  archetype: 'mestre-da-espada',
  mother: 'Transe',
  features: [
    'Transe da Garça',
    'Transe do Dragão',
    'Transe do Leopardo',
    'Transe do Macaco',
    'Transe da Serpente',
    'Transe do Tigre',
  ],
  catalog: {
    name: 'Transes',
    slug: 'transes',
    // parsePickSchedule lê "No 3º nível" + "nos níveis 6, 9, 12, 15 e 18".
    description:
      'No 3º nível, a mestre da espada escolhe um dos transes deste arquétipo. Escolhe outros transes nos níveis 6, 9, 12, 15 e 18. Só pode usar um tipo de transe por vez.',
  },
  bridgeMark: 'estão na lista Transes',
  bridge: (text: string) =>
    `${text.trimEnd()}\n\nOs seis transes estão na lista Transes, escolhidos na subida de nível.`,
};

const DUEL = {
  archetype: 'duelista',
  mother: 'Talentos de Duelista',
  features: [
    // Árvore Mestre de Batalha
    'Reforçar',
    'Incentivar',
    'Unir',
    'Sinergia de Batalha',
    'Sinergia do Herói',
    'Reservas Profundas',
    'Segundo Fôlego',
    'Fôlego Extra',
    'Último Esforço',
    // Árvore Especialização em Uma Mão
    'Impasse',
    'Trava Superior',
    'Trava Definitiva',
    'Manopla de Escudo',
    'Aparar',
    'Contra-Ataque',
    'Aparar Mágico',
    'Contra-Ataque Mágico',
    'Golpe Baixo',
    'Trava com Aparo',
  ],
  catalog: {
    name: 'Talentos de Duelista',
    slug: 'talentos-de-duelista',
    // parsePickSchedule lê "A partir do 5º nível" + "a cada 2 níveis".
    description:
      'A partir do 5º nível, o duelista ganha 1 talento de duelista, escolhido de qualquer árvore desta lista. A cada 2 níveis de espadachim após o 5º, ganha mais 1 talento. Nenhum talento pode ser selecionado mais de uma vez.',
  },
  bridgeMark: 'estão na lista Talentos de Duelista',
};

/* ------------------------------------------------------------------ *
 * Leitura pura
 * ------------------------------------------------------------------ */

interface IItem {
  name: string;
  description: string;
  requirement?: string;
}

/** "Xeque-Mate (Nv16+): texto" → { level: 16, text } do texto cru do fórum. */
function readSpecialAttacks(
  raw: string
): Map<string, IItem & { level?: number }> {
  const out = new Map<string, IItem & { level?: number }>();
  const at = raw.indexOf('Ataques Especiais:');
  if (at < 0) return out;
  const block = raw.slice(at + 'Ataques Especiais:'.length);
  for (const name of SPECIAL_ATTACKS) {
    const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const m = new RegExp(
      `^[ \\t]*${esc}[ \\t]*(?:\\(Nv(\\d+)\\+\\))?[ \\t]*:[ \\t]*(.+?)[ \\t]*$`,
      'm'
    ).exec(block);
    if (!m) continue;
    out.set(name, {
      name,
      description: m[2],
      ...(m[1] ? { level: Number(m[1]) } : {}),
    });
  }
  return out;
}

/** "A, B e C" → "A, B, C" (o motor lê vírgula como E entre nomes). */
const normalizeList = (text: string) =>
  text
    .split(/\s*,\s*|\s+e\s+/)
    .map((p) => p.trim())
    .filter(Boolean)
    .join(', ');

/**
 * 1ª linha de um talento do Duelista: "Árvore X. Pré-requisito(s): A e B."
 * Devolve a linha sem o pré-requisito e o requisito normalizado.
 */
function splitDuelistHeader(description: string): {
  description: string;
  requirement?: string;
} {
  const [first, ...rest] = description.split('\n');
  const m = /^(.*?\.)\s*pr[eé]-?requisitos?\s*:\s*(.+?)\.?\s*$/i.exec(first);
  if (!m) return { description };
  return {
    description: [m[1], ...rest].join('\n'),
    requirement: normalizeList(m[2]),
  };
}

const project = (c: Partial<IClassCatalog> | undefined) =>
  c
    ? JSON.stringify({
        name: c.name,
        slug: c.slug,
        kind: c.kind,
        description: c.description,
        requiresArchetype: c.requiresArchetype,
        requiresFeature: c.requiresFeature,
        items: (c.items ?? []).map((i) => ({
          name: i.name,
          description: i.description,
          requirement: i.requirement,
        })),
      })
    : '';

/* ------------------------------------------------------------------ *
 * Execução
 * ------------------------------------------------------------------ */

async function main() {
  await connectDB();
  const doc = await ClassModel.findOne({ slug: 'espadachim' });
  if (!doc) throw new Error('Classe "espadachim" não existe.');
  const k = doc as unknown as ICharacterClass;
  k.catalogs = k.catalogs ?? [];
  const before = doc.toObject() as unknown as ICharacterClass;
  let touched = false;

  log(`== espadachim ${APPLY ? '(APPLY)' : '(dry-run)'} ==`);

  /* ---- 1 + 2. Técnicas de Investida ---- */
  log('\n--- 1+2. Técnicas de Investida ---');
  const tech = k.catalogs.find((c) => c.slug === TECH_SLUG);
  if (!tech) throw new Error(`Lista "${TECH_SLUG}" não existe.`);
  tech.items = tech.items ?? [];
  const techBefore = tech.items.length;
  const raw = (k.unparsedSections ?? []).join('\n');
  const specials = readSpecialAttacks(raw);
  log(`Ataques Especiais lidos de unparsedSections: ${specials.size}/10.`);
  for (const name of SPECIAL_ATTACKS) {
    if (!specials.has(name)) log(`AVISO: "${name}" não achado no texto cru.`);
  }
  const have = new Set(tech.items.map((i) => featureKey(i.name)));
  const added: string[] = [];
  for (const name of SPECIAL_ATTACKS) {
    const s = specials.get(name);
    if (!s || have.has(featureKey(name))) continue;
    const text = s.level
      ? `A partir do ${s.level}º nível. ${s.description}`
      : s.description;
    tech.items.push({ name, description: text });
    added.push(name);
    touched = true;
  }
  log(
    added.length
      ? `Itens acrescentados ao fim (${added.length}): ${added.join(', ')}.`
      : 'Ataques Especiais: já estão na lista.'
  );
  const reqRows: string[] = [];
  for (const it of tech.items) {
    const level = TECH_LEVELS[it.name];
    if (!level) continue;
    const want = `Espadachim ${level}`;
    // O texto precisa dizer o mesmo nível: confere item a item.
    const said = /(?:a partir do )(\d+)º nível/i.exec(it.description ?? '');
    if (said && Number(said[1]) !== level) {
      log(`AVISO: "${it.name}" texto diz ${said[1]}º, tabela diz ${level}.`);
    }
    if (it.requirement !== want) {
      reqRows.push(
        `  ${it.name}: ${it.requirement ? `"${it.requirement}"` : '(vazio)'} → "${want}"`
      );
      it.requirement = want;
      touched = true;
    }
  }
  log(
    reqRows.length
      ? `requirement gravado (${reqRows.length}):\n${reqRows.join('\n')}`
      : 'requirement: já está certo.'
  );
  const missingLevels = Object.keys(TECH_LEVELS).filter(
    (n) => !tech.items!.some((i) => i.name === n)
  );
  if (missingLevels.length) {
    log(`AVISO: sem item para: ${missingLevels.join(', ')}.`);
  }
  log(
    `Lista: ${techBefore} → ${tech.items.length} itens; ${tech.items.filter((i) => i.requirement).length} com requirement.`
  );

  /* ---- 3. Transes ---- */
  log('\n--- 3. Transes (Mestre da Espada) ---');
  const mestre = (k.archetypes ?? []).find((a) => a.slug === TRANCE.archetype);
  if (!mestre) throw new Error('Arquétipo mestre-da-espada não existe.');
  const mother = mestre.features?.find((f) => f.name === TRANCE.mother);
  if (!mother) throw new Error(`Habilidade "${TRANCE.mother}" não existe.`);
  const existingTrance = k.catalogs.find((c) => c.slug === TRANCE.catalog.slug);
  const tranceFeats = TRANCE.features.map((n) =>
    mestre.features?.find((f) => f.name === n)
  );
  let tranceItems: IItem[];
  if (tranceFeats.every(Boolean)) {
    tranceItems = tranceFeats.map((f) => ({
      name: f!.name,
      description: f!.description ?? '',
    }));
    log(
      `Lidos de habilidades de arquétipo: ${tranceItems.length} (nv ${tranceFeats.map((f) => f!.level).join(',')}).`
    );
  } else if (existingTrance && (existingTrance.items ?? []).length === 6) {
    tranceItems = existingTrance.items!.map((i) => ({
      name: i.name,
      description: i.description ?? '',
    }));
    log('Habilidades já removidas: itens lidos da lista existente.');
  } else {
    throw new Error('Transes não achados nem como habilidades nem em lista.');
  }
  const tranceDesired = {
    name: TRANCE.catalog.name,
    slug: TRANCE.catalog.slug,
    kind: 'habilidades' as const,
    description: TRANCE.catalog.description,
    requiresArchetype: TRANCE.archetype,
    requiresFeature: TRANCE.mother,
    items: tranceItems,
  };
  if (project(existingTrance) === project(tranceDesired)) {
    log('Lista Transes: já está certa.');
  } else {
    log(
      existingTrance
        ? 'Lista Transes: atualizada.'
        : `Lista Transes: criada com ${tranceItems.length} itens.`
    );
    if (existingTrance) Object.assign(existingTrance, tranceDesired);
    else k.catalogs.push(tranceDesired as IClassCatalog);
    touched = true;
  }
  const removeTrance = mestre.features!.filter((f) =>
    TRANCE.features.includes(f.name)
  );
  if (removeTrance.length) {
    log(
      `Removidas de ${mestre.name}: ${removeTrance.map((f) => f.name).join(', ')}.`
    );
    mestre.features = mestre.features!.filter(
      (f) => !TRANCE.features.includes(f.name)
    ) as IClassFeature[];
    touched = true;
  }
  if ((mother.description ?? '').includes(TRANCE.bridgeMark)) {
    log(`Habilidade "${TRANCE.mother}": já tem o texto-ponte.`);
  } else {
    const next = TRANCE.bridge(mother.description ?? '');
    log(
      `Habilidade "${TRANCE.mother}": ${(mother.description ?? '').length} → ${next.length} caracteres. Acrescenta:\n    | ${next.split('\n').slice(-1)[0]}`
    );
    mother.description = next;
    touched = true;
  }

  /* ---- 4. Talentos de Duelista ---- */
  log('\n--- 4. Talentos de Duelista ---');
  const duel = (k.archetypes ?? []).find((a) => a.slug === DUEL.archetype);
  if (!duel) throw new Error('Arquétipo duelista não existe.');
  const duelMother = duel.features?.find((f) => f.name === DUEL.mother);
  if (!duelMother) throw new Error(`Habilidade "${DUEL.mother}" não existe.`);
  const existingDuel = k.catalogs.find((c) => c.slug === DUEL.catalog.slug);
  const duelFeats = DUEL.features.map((n) =>
    duel.features?.find((f) => f.name === n)
  );
  let duelItems: IItem[];
  if (duelFeats.every(Boolean)) {
    duelItems = duelFeats.map((f) => {
      const s = splitDuelistHeader(f!.description ?? '');
      return {
        name: f!.name,
        description: s.description,
        ...(s.requirement ? { requirement: s.requirement } : {}),
      };
    });
    log(
      `Lidos de habilidades de arquétipo: ${duelItems.length} (nv ${[...new Set(duelFeats.map((f) => f!.level))].join(',')}).`
    );
  } else if (existingDuel && (existingDuel.items ?? []).length === 19) {
    duelItems = existingDuel.items!.map((i) => ({
      name: i.name,
      description: i.description ?? '',
      ...(i.requirement ? { requirement: i.requirement } : {}),
    }));
    log('Habilidades já removidas: itens lidos da lista existente.');
  } else {
    throw new Error('Talentos do Duelista não achados em lugar nenhum.');
  }
  const duelDesired = {
    name: DUEL.catalog.name,
    slug: DUEL.catalog.slug,
    kind: 'habilidades' as const,
    description: DUEL.catalog.description,
    // Só o arquétipo: a tabela dá 1 vaga de habilidade no nível 3 e o Duelista
    // tem duas (Poço de Chi e Treino Marcial), então exigir a habilidade-mãe
    // poderia deixar a lista fechada para sempre.
    requiresArchetype: DUEL.archetype,
    items: duelItems,
  };
  if (project(existingDuel) === project(duelDesired)) {
    log('Lista Talentos de Duelista: já está certa.');
  } else {
    log(
      existingDuel
        ? 'Lista Talentos de Duelista: atualizada.'
        : `Lista Talentos de Duelista: criada com ${duelItems.length} itens.`
    );
    if (existingDuel) Object.assign(existingDuel, duelDesired);
    else k.catalogs.push(duelDesired as IClassCatalog);
    touched = true;
  }
  const removeDuel = duel.features!.filter((f) =>
    DUEL.features.includes(f.name)
  );
  if (removeDuel.length) {
    log(`Removidas de ${duel.name}: ${removeDuel.length} habilidades.`);
    duel.features = duel.features!.filter(
      (f) => !DUEL.features.includes(f.name)
    ) as IClassFeature[];
    touched = true;
  }
  if ((duelMother.description ?? '').includes(DUEL.bridgeMark)) {
    log(`Habilidade "${DUEL.mother}": já tem o texto-ponte.`);
  } else {
    const paragraphs = (duelMother.description ?? '')
      .split(/\n{2,}/)
      .filter((p) => !/^Árvore\s/.test(p.trim()));
    const intro = paragraphs
      .join('\n\n')
      .replace(
        'de qualquer árvore abaixo',
        'de qualquer árvore da lista Talentos de Duelista'
      );
    const next = `${intro}\n\nOs talentos das duas árvores (Mestre de Batalha e Especialização em Uma Mão) estão na lista Talentos de Duelista, escolhidos na subida de nível.`;
    log(
      `Habilidade "${DUEL.mother}": ${(duelMother.description ?? '').length} → ${next.length} caracteres. Novo texto:\n${next.replace(/^/gm, '    | ')}`
    );
    duelMother.description = next;
    touched = true;
  }

  /* ---- 5. Aumento de atributo ---- */
  log('\n--- 5. Aumento de atributo ("Talent" → "Talento") ---');
  const asiRows: string[] = [];
  for (const lvl of k.levels ?? []) {
    const asi = lvl.abilityScoreIncrease;
    if (asi && /\bTalent\s*$/.test(asi)) {
      const next = asi.replace(/\bTalent\s*$/, 'Talento');
      asiRows.push(`  nível ${lvl.level}: "${asi}" → "${next}"`);
      lvl.abilityScoreIncrease = next;
      touched = true;
    }
  }
  log(asiRows.length ? asiRows.join('\n') : 'Já está certo.');
  const g0 = talentScheduleOf(before as never).general;
  const g1 = talentScheduleOf(doc.toObject() as never).general;
  log(
    `generalLevels (talentScheduleOf.general) antes: [${g0.join(',')}] · depois: [${g1.join(',')}] → ${JSON.stringify(g0) === JSON.stringify(g1) ? 'igual' : 'DIFERENTE'}.`
  );

  /* ---- Conferências ---- */
  log('\n--- conferências ---');
  const newCats = [TRANCE.catalog.slug, DUEL.catalog.slug, TECH_SLUG];
  for (const slug of newCats) {
    const c = k.catalogs.find((x) => x.slug === slug)!;
    log(
      `${c.name}: describeSchedule = ${describeSchedule(c)} ` +
        `(pickLevelsOf: ${pickLevelsOf(c).length} escolhas) ` +
        `${c.requiresArchetype ? `· só ${c.requiresArchetype}` : ''} ` +
        `${c.requiresFeature ? `· requer "${c.requiresFeature}"` : ''} ` +
        `· ${c.items?.length ?? 0} itens`
    );
  }
  log(
    `parsePickSchedule direto: Transes [${parsePickSchedule(TRANCE.catalog.description)}] · Duelista [${parsePickSchedule(DUEL.catalog.description)}] · Técnicas [${parsePickSchedule(tech.description)}]`
  );

  // Toda célula da tabela ainda resolve (a mesma lógica da ficha).
  const featNames = new Set((k.features ?? []).map((f) => featureKey(f.name)));
  const unresolved: string[] = [];
  let cells = 0;
  for (const row of k.levels ?? []) {
    for (const grant of row.grants ?? []) {
      if (archetypeBranchOf(grant)) {
        cells += 1;
        continue;
      }
      for (const opt of grant.options) {
        cells += 1;
        const key = featureKey(opt.name);
        if (featNames.has(key)) continue;
        if (archetypePickOf(opt.name)) continue;
        unresolved.push(`nível ${row.level}: "${opt.name}"`);
      }
    }
  }
  log(
    `Células da tabela: ${cells} conferidas; ${unresolved.length ? `NÃO resolvem: ${unresolved.join('; ')}` : 'todas resolvem (característica da classe, arquétipo ou ramo).'}`
  );
  const progBefore = archetypeProgressOf(before.levels, 20, [
    { level: 5, use: 'archetype' },
    { level: 15, use: 'archetype' },
  ] as never);
  const progAfter = archetypeProgressOf(k.levels, 20, [
    { level: 5, use: 'archetype' },
    { level: 15, use: 'archetype' },
  ] as never);
  log(
    `Vagas de arquétipo até o nível 20 (tabela, ramos 5 e 15 = habilidade): antes ${progBefore.featureSlots}, depois ${progAfter.featureSlots} (vêm da TABELA, não das habilidades; não mudam).`
  );
  for (const a of before.archetypes ?? []) {
    const now = (k.archetypes ?? []).find((x) => x.slug === a.slug);
    log(
      `  ${a.name}: habilidades no arquétipo ${a.features?.length ?? 0} → ${now?.features?.length ?? 0} (${(now?.features ?? []).map((f) => `${f.name} nv${f.level}`).join('; ')})`
    );
  }

  // Nomes repetidos
  const owners = new Map<string, string[]>();
  const add = (name: string, who: string) =>
    owners.set(featureKey(stripTreePrefix(name)), [
      ...(owners.get(featureKey(stripTreePrefix(name))) ?? []),
      who,
    ]);
  for (const f of k.features ?? []) add(f.name, `característica ${f.name}`);
  for (const t of k.talents ?? []) add(t.name, `talento da classe ${t.name}`);
  for (const a of k.archetypes ?? []) {
    for (const f of a.features ?? [])
      add(f.name, `arquétipo ${a.name} / ${f.name}`);
  }
  const options = await getTalentOptions(String(doc._id));
  for (const o of options) add(o.name, `talento ${o.name}`);
  const dupNotes: string[] = [];
  const ownNames: [string, string][] = [
    ...tranceItems.map(
      (i) => [TRANCE.catalog.name, i.name] as [string, string]
    ),
    ...duelItems.map((i) => [DUEL.catalog.name, i.name] as [string, string]),
    ...SPECIAL_ATTACKS.map((n) => [tech.name, n] as [string, string]),
  ];
  for (const [cat, n] of ownNames) {
    const hit = owners.get(featureKey(n));
    const others = k.catalogs
      .filter((c) => c.name !== cat)
      .flatMap((c) =>
        (c.items ?? [])
          .filter((i) => featureKey(i.name) === featureKey(n))
          .map(() => `lista ${c.name}`)
      );
    const all = [...(hit ?? []), ...others];
    if (all.length)
      dupNotes.push(`${cat} / ${n}: ${[...new Set(all)].join('; ')}`);
  }
  log(
    dupNotes.length
      ? `Nomes que também existem em outro lugar (${dupNotes.length}, só informa):\n  - ${dupNotes.join('\n  - ')}`
      : 'Nenhum nome novo repete característica/talento/arquétipo/outra lista.'
  );

  // Travas simuladas com as funções puras
  const listNames = k.catalogs.flatMap((c) =>
    (c.items ?? []).map((i) => i.name)
  );
  const known = buildKnownTalentNames([
    ...listNames.map(stripTreePrefix),
    ...options.map((o) => o.name),
  ]);
  const nouns = new Map<string, string>();
  for (const c of k.catalogs) {
    for (const i of c.items ?? []) {
      nouns.set(talentNameKey(i.name), catalogItemNoun(c.name));
    }
  }
  const keywords = [...new Set(k.catalogs.flatMap(catalogKeywords))];
  const names = classNameVariants(k.name, k.aliases);
  const lock = (requirement: string, level: number, owned: string[]) =>
    talentLockReasons(
      {
        name: '(teste)',
        prerequisites: requirement,
        requiredLevel: talentRequiredLevel({ requirement }, names),
      },
      {
        level,
        className: k.name,
        known,
        owned,
        keywords,
        nounOf: (n) => nouns.get(talentNameKey(n)) ?? 'talento',
      }
    );
  const show = (r: string[]) =>
    r.length ? `trava: ${r.join(' | ')}` : 'livre';
  log('\nTravas simuladas (motor real, className = "Espadachim"):');
  for (const [req, lvls, owned] of [
    ['Espadachim 8', [7, 8], []],
    ['Espadachim 18', [17, 18], []],
    ['Incentivar', [20], []],
    ['Incentivar', [20], ['Incentivar']],
    ['Incentivar, Sinergia de Batalha ativa', [20], ['Incentivar']],
    ['Reforçar, Segundo Fôlego', [20], ['Reforçar']],
  ] as [string, number[], string[]][]) {
    for (const lv of lvls) {
      log(
        `  "${req}" nível ${lv}, possui [${owned.join(', ')}] → ${show(lock(req, lv, owned))}`
      );
    }
  }
  const badTech: string[] = [];
  for (const it of tech.items) {
    const level = TECH_LEVELS[it.name];
    if (!level || !it.requirement) continue;
    const below = lock(it.requirement, level - 1, []);
    const at = lock(it.requirement, level, []);
    if (below.length === 0 || at.length > 0) {
      badTech.push(
        `${it.name} (${it.requirement}): nv${level - 1} → ${show(below)}; nv${level} → ${show(at)}`
      );
    }
  }
  log(
    badTech.length
      ? `ERRO nas travas das técnicas:\n  ${badTech.join('\n  ')}`
      : `Todas as ${Object.keys(TECH_LEVELS).length} técnicas com nível: travam em N-1 e liberam em N.`
  );
  const duelCat = k.catalogs.find((c) => c.slug === DUEL.catalog.slug)!;
  const duelBad: string[] = [];
  const duelRows: string[] = [];
  for (const it of duelCat.items ?? []) {
    if (!it.requirement) {
      duelRows.push(`  ${it.name}: (sem requisito)`);
      continue;
    }
    const empty = lock(it.requirement, 20, []);
    const full = lock(it.requirement, 20, listNames);
    duelRows.push(
      `  ${it.name}: "${it.requirement}" · sem nada nv20 → ${show(empty)} · com a árvore → ${show(full)}`
    );
    // "ativa" é estado: só informa. Sem o texto livre, tudo precisa liberar.
    if (empty.length === 0 && !/ativa/i.test(it.requirement)) {
      duelBad.push(`${it.name}: não trava sem os pré-requisitos`);
    }
    if (full.length > 0) duelBad.push(`${it.name}: trava mesmo com tudo`);
  }
  log(`Requisitos do Duelista:\n${duelRows.join('\n')}`);
  log(
    duelBad.length
      ? `ERRO:\n  ${duelBad.join('\n  ')}`
      : 'Duelista: cada requisito trava sem os pré-requisitos e libera com eles (exceto o estado "ativa", só informativo).'
  );

  // Fichas que usam o que muda
  log('\n--- fichas do espadachim (leitura) ---');
  const players = await PlayerModel.find({ classId: doc._id })
    .select('name archetype catalogPicks talents')
    .lean<
      {
        name?: string;
        archetype?: { slug?: string; features?: string[] };
        catalogPicks?: unknown;
        talents?: unknown;
      }[]
    >();
  log(`Fichas: ${players.length}.`);
  const gone = new Set([...TRANCE.features, ...DUEL.features].map(featureKey));
  for (const p of players) {
    const lost = (p.archetype?.features ?? []).filter((f) =>
      gone.has(featureKey(f))
    );
    log(
      `  ${p.name}: arquétipo ${p.archetype?.slug ?? '(nenhum)'} · habilidades [${(p.archetype?.features ?? []).join(', ')}] · escolhas de lista ${JSON.stringify(p.catalogPicks ?? [])}${lost.length ? ` · PERDE (viram escolha de lista): ${lost.join(', ')}` : ''}`
    );
  }

  /* ---- Gravação ---- */
  if (APPLY) {
    if (touched) {
      doc.markModified('catalogs');
      doc.markModified('archetypes');
      doc.markModified('levels');
      await doc.save();
    }
    const fresh = await ClassModel.findOne({ slug: 'espadachim' })
      .select('catalogs')
      .lean<{ catalogs: IClassCatalog[] }>();
    for (const slug of newCats) {
      const c = fresh?.catalogs.find((x) => x.slug === slug);
      if (!c) log(`ERRO: "${slug}" não foi gravada.`);
      else log(`Conferido no banco: "${c.name}" (${c.items?.length} itens).`);
    }
    log('\nGravado.');
  } else {
    log(
      `\n(dry-run: nada foi gravado. ${touched ? 'Haveria mudança na classe.' : 'Classe já está certa.'} Rode com --apply após aprovação.)`
    );
  }
  writeFileSync(REPORT, lines.join('\n') + '\n');
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
