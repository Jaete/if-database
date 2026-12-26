/**
 * Curadoria das duas listas do Cavaleiro coladas dentro de habilidades de
 * arquétipo: viram listas da classe (`catalogs[]`), de escolha na subida de
 * nível.
 *
 *   npx tsx scripts/curateCavaleiroListas.ts            # dry-run (padrão)
 *   npx tsx scripts/curateCavaleiroListas.ts --apply    # grava
 *
 * Ordem depois de reimportar o tópico do cavaleiro:
 *   reimportar → curateCavaleiro → curateCavaleiroListas →
 *   applyTalentGrants --class=cavaleiro
 *
 * O que faz:
 * 1. "Talentos de Árvore" (20 itens, Quebra-Inimigos, só com a característica
 *    "Árvores de Talento") e "Arcanas Cavalheirescas" (15 itens, Cavaleiro de
 *    Plutão, só com "Arcana Cavalheiresca"). Cada item vai da linha "Nome:" até
 *    o próximo nome conhecido (lib/inlineCatalog.ts); o pré-requisito, que o
 *    fórum escreve DEPOIS do texto, sai da descrição e vai para `requirement`.
 *    Os requisitos valem pela tabela curada deste script (o banco perdeu os de
 *    Golpe Pesado e Foco); o script avisa onde o texto diverge dela. O motor
 *    de trava só entende "Cavaleiro N", nunca "Nº nível".
 * 2. A descrição de cada lista é escrita para `parsePickSchedule` ler o
 *    cronograma (5,7,…,19 e 10,12,…,20). "cinco" no texto do fórum é erro de
 *    digitação de "uma".
 * 3. As duas habilidades trocam a lista por um texto-ponte. Táticas de Batalha
 *    não é lista de escolha (vem por nível) e não é tocada. Segunda execução:
 *    se o texto já é a ponte, lê as descrições da lista existente.
 * 4. Coleção `talentgrants`: Arcana Cavalheiresca concedia Perturbador e
 *    Quebra-Magia de graça (o parser leu as linhas de dois itens como
 *    concessão da habilidade): vira `curated` e vazia. `cat:…:linha-na-areia`
 *    nasce curada e vazia (Reflexos de Combate ali é efeito de modo).
 *
 * Sobra: a frase "Talento Extra de Cavaleiro" (talento que não existe) fica
 * no 1º parágrafo da Arcana Cavalheiresca; "uma arcana ou um talento" é o ramo
 * "habilidade de arquétipo ou talento" da ficha.
 */
import 'dotenv/config';
import { writeFileSync } from 'node:fs';
import mongoose from 'mongoose';
import { connectDB } from '../lib/db';
import ClassModel from '../db/classes/classes';
import TalentGrantModel from '../db/talentGrants/talentGrants';
import type ICharacterClass from '../db/classes/class.d';
import type { IClassCatalog } from '../db/classes/class.d';
import { featureKey } from '../db/l10n/classes';
import { getTalentOptions } from '../services/talent.service';
import { splitInlineList } from '../lib/inlineCatalog';
import {
  catalogItemNoun,
  catalogKeywords,
  describeSchedule,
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
  '/tmp/claude-1000/-home-jaete-Projetos-if-database/95354500-ee06-4076-8c1b-4514c153e893/scratchpad/curateCavaleiroListas.txt';
const UPDATED_BY = 'curadoria cavaleiro listas';

const lines: string[] = [];
const log = (s = '') => {
  lines.push(s);
  console.log(s);
};

/* ------------------------------------------------------------------ *
 * Definição das duas listas
 * ------------------------------------------------------------------ */

interface IListSpec {
  archetype: string;
  feature: string;
  catalog: { name: string; slug: string; description: string };
  requiresFeature: string;
  /** Cada vaga aceita também um talento (da classe). */
  orTalent?: 'class' | 'any';
  names: string[];
  /** Requisito curado por nome; o que não está aqui não tem requisito. */
  requirements: Record<string, string>;
  /** O texto-ponte, a partir do que vinha antes da lista. */
  bridge: (intro: string) => string;
  /** Marca de que a habilidade já é o texto-ponte. */
  bridgeMark: string;
}

const SPECS: IListSpec[] = [
  {
    archetype: 'quebra-inimigos',
    feature: 'Árvores de Talento',
    catalog: {
      name: 'Talentos de Árvore',
      slug: 'talentos-de-arvore',
      description:
        'O quebrador de inimigos tem acesso às árvores de talento de Campeão e de Esmagador de Inimigos. No 5º nível e a cada dois níveis seguintes, ele pode escolher aprender um talento delas. Requisito de Arma: qualquer arma corpo a corpo manufaturada.',
    },
    requiresFeature: 'Árvores de Talento',
    names: [
      // Campeão
      'Linha na Areia',
      'Não Passarão',
      'Baluarte',
      'Resiliência',
      'Contra-ataque',
      'Adamantino',
      'Inquebrável',
      'Fortaleza Ambulante',
      'Até a Morte',
      'Quem é o Próximo?',
      // Esmagador de Inimigos
      'Definhar',
      'Expor',
      'Golpe Pesado',
      'Escalar',
      'Confundir',
      'Despedaçar',
      'Aquiles',
      'Foco',
      'Adrenalina',
      'Estremecer e Contorcer',
    ],
    requirements: {
      'Não Passarão': 'Linha na Areia',
      Resiliência: 'Linha na Areia',
      'Contra-ataque': 'Linha na Areia, Resiliência',
      Adamantino: 'Linha na Areia, Resiliência, Cavaleiro 6',
      Inquebrável: 'Linha na Areia, Resiliência, Adamantino',
      'Fortaleza Ambulante':
        'Linha na Areia, Resiliência, Adamantino, Inquebrável',
      'Quem é o Próximo?': 'Até a Morte',
      Expor: 'Definhar',
      'Golpe Pesado': 'Definhar, Expor',
      Escalar: 'Adrenalina',
      Despedaçar: 'Confundir',
      Aquiles: 'Confundir, Despedaçar',
      Foco: 'Expor, Confundir',
      'Estremecer e Contorcer':
        'Definhar, Expor, Golpe Pesado, Confundir, Despedaçar, Aquiles',
    },
    bridge: (intro) =>
      `${intro}\n\nOs talentos das duas árvores estão na lista Talentos de Árvore, escolhidos na subida de nível.`,
    bridgeMark: 'estão na lista Talentos de Árvore',
  },
  {
    archetype: 'cavaleiro-de-plutao',
    feature: 'Arcana Cavalheiresca',
    catalog: {
      name: 'Arcanas Cavalheirescas',
      slug: 'arcanas-cavalheirescas',
      description:
        'A partir do 10º nível, o cavaleiro de Plutão adquire uma arcana cavalheiresca. Ele recebe uma arcana adicional a cada dois níveis de cavaleiro após o 10º. Não pode escolher a mesma arcana mais de uma vez.',
    },
    requiresFeature: 'Arcana Cavalheiresca',
    orTalent: 'class',
    names: [
      'Reversão Arcana',
      'Golpe Dissipador',
      'Perturbador',
      'Golpe Guiado',
      'Precisão Cavalheiresca',
      'Reduto Cavalheiresco',
      'Flagelo dos Magos',
      'Armadura Mágica',
      'Escudo Mágico',
      'Lâmina Precisa',
      'Arremesso Preciso',
      'Espada de Alcance',
      'Carga Mágica',
      'Caçador de Magos',
      'Lâmina Veloz',
    ],
    requirements: {
      'Reversão Arcana': 'Cavaleiro 8',
      'Golpe Dissipador': 'Cavaleiro 8',
      'Flagelo dos Magos': 'Cavaleiro 12',
      'Lâmina Veloz': 'Cavaleiro 12',
      'Arremesso Preciso': 'Lâmina Precisa',
      'Caçador de Magos': 'Cavaleiro 12, talento Perturbador',
    },
    bridge: (intro) =>
      `${intro.replace(/\bcinco\b/, 'uma')}\n\nAs arcanas estão na lista Arcanas Cavalheirescas, escolhidas na subida de nível.`,
    bridgeMark: 'estão na lista Arcanas Cavalheirescas',
  },
];

/** "8º nível" → "Cavaleiro 8"; só para comparar o texto com a tabela curada. */
const normalizeRequirement = (text: string) =>
  text
    .replace(/(\d+)º\s+n[ií]vel/gi, 'Cavaleiro $1')
    .replace(/\s+e\s+(?=talento\b)/gi, ', ')
    .replace(/\s+/g, ' ')
    .trim();

/* ------------------------------------------------------------------ *
 * Execução
 * ------------------------------------------------------------------ */

interface IItem {
  name: string;
  description: string;
  requirement?: string;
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
        orTalent: c.orTalent,
        items: (c.items ?? []).map((i) => ({
          name: i.name,
          description: i.description,
          requirement: i.requirement,
        })),
      })
    : '';

async function main() {
  await connectDB();
  const doc = await ClassModel.findOne({ slug: 'cavaleiro' });
  if (!doc) throw new Error('Classe "cavaleiro" não existe.');
  if (doc.edition === 2) {
    throw new Error(
      'classes/cavaleiro é da edição 2: esta curadoria era da edição 1.'
    );
  }
  const k = doc as unknown as ICharacterClass;
  k.catalogs = k.catalogs ?? [];
  let touched = false;

  log(`== cavaleiro: listas ${APPLY ? '(APPLY)' : '(dry-run)'} ==`);

  for (const spec of SPECS) {
    log(`\n--- ${spec.catalog.name} ---`);
    const arch = (k.archetypes ?? []).find((a) => a.slug === spec.archetype);
    const feature = arch?.features?.find((f) => f.name === spec.feature);
    if (!arch || !feature) {
      throw new Error(
        `"${spec.archetype}" / "${spec.feature}" não encontrada.`
      );
    }
    const existing = k.catalogs.find((c) => c.slug === spec.catalog.slug);
    const text = feature.description ?? '';
    const alreadyBridge = text.includes(spec.bridgeMark);

    // 1. De onde saem os itens
    const split = splitInlineList(text, spec.names);
    let items: IItem[];
    let readReq = new Map<string, string>();
    if (split.items.length === spec.names.length) {
      const byName = new Map(split.items.map((i) => [i.name, i]));
      items = spec.names.map((n) => ({
        name: n,
        description: byName.get(n)!.description,
      }));
      readReq = new Map(
        split.items.flatMap((i) =>
          i.requirement ? [[i.name, i.requirement] as const] : []
        )
      );
      log(`Itens lidos do texto da habilidade: ${items.length}.`);
    } else if (
      alreadyBridge &&
      existing &&
      (existing.items ?? []).length === spec.names.length
    ) {
      const byName = new Map((existing.items ?? []).map((i) => [i.name, i]));
      items = spec.names.map((n) => ({
        name: n,
        description: byName.get(n)?.description ?? '',
      }));
      log(
        'Habilidade já é o texto-ponte: descrições lidas da lista existente.'
      );
    } else {
      throw new Error(
        `Itens não encontrados no texto (faltam: ${split.missing.join(', ') || 'nenhum'}) e a habilidade não é a ponte.`
      );
    }
    for (const it of items) {
      const req = spec.requirements[it.name];
      if (req) it.requirement = req;
      if (!it.description) log(`AVISO: "${it.name}" ficou sem descrição.`);
    }

    // Texto lido vs. tabela curada
    if (readReq.size > 0 || split.items.length > 0) {
      const diverge: string[] = [];
      for (const it of items) {
        const curated = it.requirement ?? '';
        const read = readReq.get(it.name);
        const normRead = read ? normalizeRequirement(read) : '';
        if (normRead !== curated) {
          diverge.push(
            `${it.name}: texto "${read ?? '(nenhum)'}" ≠ curado "${curated || '(nenhum)'}"`
          );
        }
      }
      log(
        diverge.length
          ? `Divergências texto × tabela curada (${diverge.length}):\n  - ${diverge.join('\n  - ')}`
          : 'Requisitos do texto batem com a tabela curada.'
      );
    }

    // 2. A lista
    const desired = {
      name: spec.catalog.name,
      slug: spec.catalog.slug,
      kind: 'habilidades' as const,
      description: spec.catalog.description,
      requiresArchetype: spec.archetype,
      requiresFeature: spec.requiresFeature,
      orTalent: spec.orTalent,
      items,
    };
    if (project(existing) === project(desired as Partial<IClassCatalog>)) {
      log('Lista: já está certo.');
    } else {
      log(
        existing
          ? `Lista: atualizada (${(existing.items ?? []).length} → ${items.length} itens).`
          : `Lista: criada com ${items.length} itens.`
      );
      if (existing) Object.assign(existing, desired);
      else k.catalogs.push(desired as IClassCatalog);
      touched = true;
    }

    // 3. Texto-ponte
    if (alreadyBridge) {
      log('Habilidade: já está o texto-ponte.');
    } else {
      const next = spec.bridge(
        split.intro.replace(/\n+[^\n]*Cavalheirescas\s*$/, '')
      );
      log(
        `Habilidade "${spec.feature}": ${text.length} → ${next.length} caracteres.`
      );
      log(`  novo texto:\n${next.replace(/^/gm, '    | ')}`);
      feature.description = next;
      touched = true;
    }
  }

  // 4. Concessões
  log('\n--- talentgrants ---');
  const grantsApply: (() => Promise<void>)[] = [];
  const archRef = 'arch:cavaleiro/cavaleiro-de-plutao:arcana-cavalheiresca';
  const archGrant = await TalentGrantModel.findOne({ ref: archRef });
  if (!archGrant) {
    log(`${archRef}: não existe (nada a curar).`);
  } else if (archGrant.curated && archGrant.grants.length === 0) {
    log(`${archRef}: já está certo (curado, vazio).`);
  } else {
    log(
      `${archRef}: ${archGrant.grants.length} concessão(ões) → [] (curado). ` +
        `Hoje: ${JSON.stringify(archGrant.grants.map((g: { target: unknown }) => g.target))}`
    );
    grantsApply.push(async () => {
      archGrant.grants = [];
      archGrant.curated = true;
      archGrant.updatedBy = UPDATED_BY;
      archGrant.markModified('grants');
      await archGrant.save();
    });
  }
  const catRef = 'cat:cavaleiro/talentos-de-arvore:linha-na-areia';
  const catGrant = await TalentGrantModel.findOne({ ref: catRef });
  if (catGrant && catGrant.curated && catGrant.grants.length === 0) {
    log(`${catRef}: já está certo (curado, vazio).`);
  } else {
    log(`${catRef}: ${catGrant ? 'passa a' : 'criado'} curado e vazio.`);
    grantsApply.push(async () => {
      if (catGrant) {
        catGrant.grants = [];
        catGrant.curated = true;
        catGrant.updatedBy = UPDATED_BY;
        catGrant.markModified('grants');
        await catGrant.save();
      } else {
        await TalentGrantModel.create({
          ref: catRef,
          classSlug: 'cavaleiro',
          sourceKind: 'cat',
          sourceName: 'Talentos de Árvore / Linha na Areia',
          grants: [],
          curated: true,
          reviewed: false,
          updatedBy: UPDATED_BY,
        });
      }
    });
  }

  // 5. Conferências (sobre o estado FUTURO, em memória)
  log('\n--- conferências ---');
  for (const spec of SPECS) {
    const cat = k.catalogs.find((c) => c.slug === spec.catalog.slug)!;
    log(
      `${cat.name}: cronograma ${describeSchedule(cat)} ` +
        `(${pickLevelsOf(cat).length} escolhas), só ${cat.requiresArchetype}, ` +
        `requer característica "${cat.requiresFeature}".`
    );
  }

  const owners = new Map<string, string[]>();
  const add = (name: string, who: string) =>
    owners.set(featureKey(name), [
      ...(owners.get(featureKey(name)) ?? []),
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
  for (const spec of SPECS) {
    for (const n of spec.names) {
      const hit = owners.get(featureKey(n));
      if (hit)
        dupNotes.push(
          `${spec.catalog.name} / ${n}: ${[...new Set(hit)].join('; ')}`
        );
    }
  }
  log(
    dupNotes.length
      ? `Nomes que também existem em outro lugar (só informa):\n  - ${dupNotes.join('\n  - ')}`
      : 'Nenhum nome repetido contra características/talentos/arquétipos.'
  );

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
  const caçador = 'Cavaleiro 12, talento Perturbador';
  log(`Trava "${caçador}":`);
  log(`  nível 10, sem nada     → ${show(lock(caçador, 10, []))}`);
  log(`  nível 12, sem nada     → ${show(lock(caçador, 12, []))}`);
  log(
    `  nível 12, com Perturbador → ${show(lock(caçador, 12, ['Perturbador']))}`
  );
  const adam = 'Linha na Areia, Resiliência, Cavaleiro 6';
  log(`Trava "${adam}":`);
  log(`  nível 5, sem nada      → ${show(lock(adam, 5, []))}`);
  log(`  nível 7, sem nada      → ${show(lock(adam, 7, []))}`);
  log(
    `  nível 7, com as duas   → ${show(lock(adam, 7, ['Linha na Areia', 'Resiliência']))}`
  );
  const resolved = SPECS.flatMap((s) =>
    s.names.flatMap((n) => {
      const r = s.requirements[n];
      return r && lock(r, 20, listNames).length > 0 ? [`${n} (${r})`] : [];
    })
  );
  log(
    resolved.length
      ? `AVISO: requisitos que travam mesmo com tudo na ficha no nível 20: ${resolved.join('; ')}`
      : 'Todo requisito curado se resolve com os itens da ficha no nível 20.'
  );

  // 6. Gravação
  if (APPLY) {
    if (touched) {
      doc.markModified('catalogs');
      doc.markModified('archetypes');
      await doc.save();
    }
    for (const run of grantsApply) await run();
    const fresh = await ClassModel.findOne({ slug: 'cavaleiro' })
      .select('catalogs')
      .lean<{ catalogs: IClassCatalog[] }>();
    for (const spec of SPECS) {
      const c = fresh?.catalogs.find((x) => x.slug === spec.catalog.slug);
      if (!c) log(`ERRO: "${spec.catalog.name}" não foi gravada.`);
      else if (c.requiresFeature !== spec.requiresFeature) {
        log(
          `ERRO: "requiresFeature" sumiu de "${spec.catalog.name}" (o schema não tem o campo?).`
        );
      } else if (c.orTalent !== spec.orTalent) {
        log(`ERRO: "orTalent" não ficou em "${spec.catalog.name}".`);
      } else log(`Conferido no banco: "${c.name}" com requiresFeature.`);
    }
    log('\nGravado.');
  } else {
    log(
      `\n(dry-run: nada foi gravado. ${touched ? 'Haveria mudança na classe.' : 'Classe já está certa.'} ` +
        `${grantsApply.length} concessão(ões) mudariam. Rode com --apply.)`
    );
  }
  writeFileSync(REPORT, lines.join('\n') + '\n');
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
