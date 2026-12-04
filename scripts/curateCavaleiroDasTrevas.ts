/**
 * Curadoria da classe Cavaleiro das Trevas, só com o que o texto do fórum
 * resolve. O que for dúbio fica como está (ver "NÃO faz" no fim).
 *
 *   npx tsx scripts/curateCavaleiroDasTrevas.ts            # dry-run (padrão)
 *   npx tsx scripts/curateCavaleiroDasTrevas.ts --apply    # grava
 *
 * Ordem: este script primeiro, depois `splitTalentRequirements.ts
 * --class=cavaleiro-das-trevas` (tira o "Pré-requisito:" do começo da
 * descrição dos 33 talentos), depois `applyTalentGrants.ts`.
 *
 * O que faz:
 * 1. Cabeçalhos "Nível N:" colados no fim das descrições (classe e
 *    arquétipos) saem do texto; o nível que declaravam vai para `level` das
 *    habilidades de arquétipo.
 * 2. Célula da tabela "Magia" (nv 1) cede ao nome da característica "Magias".
 * 3. As 17 Artes Abissais estavam estacionadas na lista de talentos (sem
 *    cabeçalho de pré-requisito, qualquer cavaleiro as via desde o nível 2):
 *    viram a lista `artes-abissais` (2 no 6º nível e 1 a cada três).
 * 4. As Profanações (22, coladas na característica Profanação, com os níveis
 *    7/10/13/16 como parágrafos soltos) viram a lista `profanacoes`.
 * 5. Ira Sombria: os 15 Poderes de Fúria Sombria viram lista; as 7 habilidades
 *    dos níveis 10/15/18/20, coladas no fim do texto, viram habilidades.
 * 6. Ferreiro das Sombras: Arma Sombria, Barreira Sombria, Arma Versátil e
 *    Talentos do Ferreiro das Sombras saem de dentro de Impulso Sombrio.
 * 7. Ceifador: Foice da Alma, Manto Lemuriano e Colheita Sombria saem de
 *    dentro de Passo Infernal; a "habilidade" fantasma "Requisito de Arma: Uma
 *    foice" (era a árvore da Colheita, cortada no ":") vira a lista
 *    `talentos-da-colheita` e some.
 * 8. `level` de todas as habilidades de arquétipo; a tabela vence o texto.
 * 9. "└ Olhar Intimidante" perde o glifo de árvore.
 * 10. Concessões: "Talentos do Ferreiro das Sombras" é uma lista de opções;
 *    o leitor viu "recebe Tempestade Sombria / Mestre Artesão como talento
 *    bônus" nas linhas de DOIS itens e concederia os dois a todos. O doc de
 *    concessão nasce curado e vazio (mesmo caso da Arcana Cavalheiresca).
 *
 * NÃO faz (dúbio ou sem texto no fórum, fica incompleto):
 * - células "Aura da Obediência" (nv 9) e "Aura do Quietos" (nv 19): não há
 *   característica nem texto com esses nomes em lugar nenhum;
 * - "Habilidade de Arquétipo OU talento" (nv 15 e 18): ramo "a decidir";
 * - árvore Manto do Ceifador: o fórum só traz a Colheita;
 * - Talentos do Ferreiro das Sombras ficam como texto (talento exclusivo de
 *   arquétipo sem lugar na ficha);
 * - pré-requisitos de talento que citam nomes que não existem ("Postura de
 *   Determinação", "Profanar", "Toque Sombrio") ficam como texto livre.
 */
import 'dotenv/config';
import { writeFileSync } from 'node:fs';
import mongoose from 'mongoose';
import { connectDB } from '../lib/db';
import ClassModel from '../db/classes/classes';
import type ICharacterClass from '../db/classes/class.d';
import type {
  IClassCatalog,
  IClassCatalogItem,
  IClassFeature,
} from '../db/classes/class.d';
import TalentGrantModel from '../db/talentGrants/talentGrants';
import { featureKey } from '../db/l10n/classes';
import { splitInlineList } from '../lib/inlineCatalog';
import { describeSchedule, pickLevelsOf } from '../lib/catalogPicks';

const APPLY = process.argv.includes('--apply');
const REPORT =
  '/tmp/claude-1000/-home-jaete-Projetos-if-database/95354500-ee06-4076-8c1b-4514c153e893/scratchpad/curateCavaleiroDasTrevas.txt';

const lines: string[] = [];
const log = (s = '') => {
  lines.push(s);
  console.log(s);
};
let touched = false;
const note = (s: string) => {
  touched = true;
  log(`  ${s}`);
};

/** "\n\nNível 6:" no fim do texto: o cabeçalho do grupo seguinte. */
const GLUED_HEADER = /\s*\n\s*N[ií]vel\s+(\d+)\s*:?\s*$/;
/** Linha só com "Nível N:" (cabeçalho no meio do texto). */
const HEADER_LINE = /^[ \t]*N[ií]vel\s+(\d+)\s*:?[ \t]*$/gm;

function unglue(where: string, f: { name: string; description?: string }) {
  const text = f.description ?? '';
  const m = text.match(GLUED_HEADER);
  if (!m) return;
  f.description = text.replace(GLUED_HEADER, '');
  note(`${where} · ${f.name}: tirado "Nível ${m[1]}:" do fim do texto.`);
}

/** Tira as linhas "Nível N:" de um texto; devolve o texto e a ordem delas. */
function stripHeaderLines(text: string) {
  const headers: number[] = [];
  const clean = text
    .replace(HEADER_LINE, (_, n: string) => {
      headers.push(Number(n));
      return '';
    })
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { clean, headers };
}

const newFeature = (name: string, description: string): IClassFeature => ({
  name,
  description,
  tables: [],
});

const projectCatalog = (c: Partial<IClassCatalog> | undefined) =>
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

function upsertCatalog(k: ICharacterClass, desired: IClassCatalog) {
  k.catalogs = k.catalogs ?? [];
  const existing = k.catalogs.find((c) => c.slug === desired.slug);
  if (projectCatalog(existing) === projectCatalog(desired)) {
    log(`  Lista "${desired.name}": já está certa.`);
    return;
  }
  note(
    `Lista "${desired.name}": ${existing ? 'atualizada' : 'criada'} com ${
      (desired.items ?? []).length
    } itens.`
  );
  if (existing) Object.assign(existing, desired);
  else k.catalogs.push(desired);
}

/* ------------------------------------------------------------------ *
 * Níveis das habilidades de arquétipo (tabela vence o texto)
 * ------------------------------------------------------------------ */

const ARCH_LEVELS: Record<string, Record<string, number>> = {
  'ira-sombria': {
    'Fúria Sombria': 3, // o texto diz "No 1º nível"; a tabela abre o arquétipo no 3
    'Poderes de Fúria Sombria': 3,
    'Vontade Indômita': 10,
    'Fúria Sombria Maior': 10,
    'Aura da Ira': 15,
    'Coração Negro': 15,
    'Aura da Loucura': 18,
    'Fúria Sombria Incansável': 18,
    'Fúria Sombria Suprema': 20,
  },
  'ferreiro-das-sombras': {
    'Impulso Sombrio': 3,
    'Arma Sombria': 3,
    'Barreira Sombria': 5,
    'Arma Versátil': 5,
    'Talentos do Ferreiro das Sombras': 10,
    'Surto Duplo': 15,
    'Dom das Sombras': 18,
    'Encantamento Sombrio': 18,
    'Surto Triplo': 20,
    'Regalia Sombria': 20,
  },
  ceifador: {
    'Reserva de Vigor': 3,
    'Maestria com Foice': 3,
    'Disciplina Lemuriana': 3,
    'Banho de Sangue': 5,
    Harpe: 5,
    'Passo Infernal': 10,
    'Foice da Alma': 15,
    'Manto Lemuriano': 18,
    'Colheita Sombria': 20,
  },
};

/* ------------------------------------------------------------------ *
 * Listas
 * ------------------------------------------------------------------ */

const ARTES = [
  'Drenagem Abissal',
  'Preço de Sangue',
  'Derramador de Sangue',
  'Cortar e Escarrar',
  'Mente Sombria',
  'Liberação das Trevas',
  'Passageiro Sombrio',
  'Pressão Sombria',
  'Delírio',
  'Coragem Infernal',
  'Mergulho',
  'Quietus',
  'Terra Salgada',
  'Último Sobrevivente',
  'Repreensão Rancorosa',
  'Golpe de Drenagem',
  'A Noite Mais Escura',
];

const PROFANACOES = [
  'Cegueira',
  'Fadiga',
  'Veneno',
  'Amedrontado',
  'Enjoo',
  'Atordoado',
  'Doença',
  'Fragilizado',
  'Silenciado',
  'Cambaleante',
  'Amaldiçoado',
  'Exausto',
  'Apavorado',
  'Imobilizado',
  'Nauseado',
  'Enfraquecido',
  'Lento',
  'Fúria Cega',
  'Surdo',
  'Debilitado',
  'Paralisado',
  'Zumbificação',
];
/** "deve possuir a profanação de X antes": X é o item pré-requisito. */
const PROF_PREREQ: Record<string, string> = {
  Exausto: 'Fadiga',
  Apavorado: 'Amedrontado',
  Nauseado: 'Enjoo',
  Enfraquecido: 'Veneno',
};

const PODERES_SOMBRIOS = [
  'Sede de Sangue',
  'Ódio Ardente',
  'Forma Funesta',
  'Ferocidade Demoníaca',
  'Rosto do Demônio',
  'Tema a Ceifadora',
  'Implacabilidade Infernal',
  'Íra Infernal',
  'Miasma de Fogo Infernal',
  'Rasgar e Dilacerar!',
  'Fúria Esmaga-Almas',
  'Postura do Fogo Espiritual',
  'Demônio Obstinado',
  'A Caçada Começou',
  'Conjuração em Fúria',
];
const IRA_ABILITIES = [
  'Vontade Indômita',
  'Fúria Sombria Maior',
  'Aura da Ira',
  'Coração Negro',
  'Aura da Loucura',
  'Fúria Sombria Incansável',
  'Fúria Sombria Suprema',
];

const COLHEITA = [
  'Corte',
  'Corte Crescente',
  'Corte Infernal',
  'Foice Giratória',
  'Foice do Pesadelo',
  'Desígnio da Morte',
  'Redemoinho da Morte',
  'Semeadura de Almas',
  'Lua da Colheita',
  'Colheita Abundante',
  'Alma Temperada',
  'Força do Avatar',
  'Avatar Aprimorado',
  'Encobrir',
  'Rastro de Sangue',
  'Gula',
  'Communio',
  'Colheita Cruzada',
  'Colheita do Vazio',
  'Corte do Lêmure',
];

/**
 * Corta, de dentro de uma habilidade de arquétipo, as habilidades vizinhas
 * que o importador colou nela (cada uma com seu "Nome:" no começo da linha).
 * A habilidade-mãe fica só com a introdução.
 */
function splitOut(
  k: ICharacterClass,
  archSlug: string,
  parentName: string,
  names: string[]
) {
  const arch = (k.archetypes ?? []).find((a) => a.slug === archSlug);
  const features = arch?.features;
  const parent = features?.find((f) => f.name === parentName);
  if (!arch || !features || !parent) {
    throw new Error(`"${archSlug}" / "${parentName}" não encontrada.`);
  }
  const have = new Set(features.map((f) => featureKey(f.name)));
  if (names.every((n) => have.has(featureKey(n)))) {
    log(`  ${arch.name}: ${names.length} habilidades já estão separadas.`);
    return;
  }
  const { clean, headers } = stripHeaderLines(parent.description ?? '');
  const split = splitInlineList(clean, names);
  if (split.missing.length > 0) {
    throw new Error(
      `${arch.name} / ${parentName}: faltam no texto: ${split.missing.join(', ')}`
    );
  }
  parent.description = split.intro;
  let at = features.indexOf(parent);
  for (const it of split.items) {
    // Pré-requisito lido no fim do texto volta como linha, para não se perder.
    const description = it.requirement
      ? `${it.description}\nPré-requisito: ${it.requirement}.`
      : it.description;
    features.splice(++at, 0, newFeature(it.name, description));
  }
  note(
    `${arch.name} / ${parentName}: ${split.items.length} habilidades ` +
      `separadas (${split.items.map((i) => i.name).join(', ')}). ` +
      `Cabeçalhos de nível vistos no texto: [${headers.join(', ')}].`
  );
}

async function main() {
  await connectDB();
  const doc = await ClassModel.findOne({ slug: 'cavaleiro-das-trevas' });
  if (!doc) throw new Error('Classe "cavaleiro-das-trevas" não existe.');
  const k = doc as unknown as ICharacterClass;

  log(`== cavaleiro-das-trevas ${APPLY ? '(APPLY)' : '(dry-run)'} ==`);

  // ---- 1. cabeçalhos colados ----------------------------------------
  log('\n-- 1. cabeçalhos "Nível N:" colados --');
  for (const f of k.features ?? []) unglue('classe', f);
  for (const a of k.archetypes ?? []) {
    for (const f of a.features ?? []) unglue(a.name, f);
  }

  // ---- 2. célula "Magia" --------------------------------------------
  log('\n-- 2. célula da tabela --');
  const lvl1 = (k.levels ?? []).find((l) => l.level === 1);
  for (const g of lvl1?.grants ?? []) {
    for (const o of g.options) {
      if (o.name === 'Magia') {
        o.name = 'Magias';
        note(
          'Tabela nv 1: célula "Magia" → "Magias" (nome da característica).'
        );
      }
    }
  }
  if (lvl1?.features?.includes('Magia')) {
    lvl1.features = lvl1.features.map((n) => (n === 'Magia' ? 'Magias' : n));
  }

  // ---- 3. Artes Abissais ---------------------------------------------
  log('\n-- 3. Artes Abissais --');
  const talents = k.talents ?? [];
  const arts = ARTES.map((n) => talents.find((t) => t.name === n));
  const artsDone = arts.every((t) => !t);
  const artItems: IClassCatalogItem[] = [];
  if (artsDone) {
    const existing = (k.catalogs ?? []).find(
      (c) => c.slug === 'artes-abissais'
    );
    artItems.push(...(existing?.items ?? []));
    log('  Artes já saíram da lista de talentos.');
  } else {
    const missing = ARTES.filter((_, i) => !arts[i]);
    if (missing.length) throw new Error(`Artes não achadas: ${missing}`);
    for (const t of arts) {
      artItems.push({
        name: t!.name,
        description: (t!.description ?? '').trim(),
        tables: t!.tables ?? [],
      });
    }
  }
  if (artItems.length !== ARTES.length) {
    throw new Error(
      `Esperava ${ARTES.length} artes, tenho ${artItems.length}.`
    );
  }
  upsertCatalog(k, {
    name: 'Artes Abissais',
    slug: 'artes-abissais',
    kind: 'habilidades',
    description:
      'O cavaleiro das trevas canaliza o poder do abismo para acessar uma nova forma de poder. O cavaleiro das trevas adquire duas Artes Abissais no 6º nível e a cada três níveis de cavaleiro das trevas subsequentes. Cada Arte Abissal requer o gasto de 1 ponto do reservatório sombrio para ser ativada.',
    items: artItems,
  } as IClassCatalog);
  if (!artsDone) {
    k.talents = talents.filter((t) => !ARTES.includes(t.name));
    note(`${ARTES.length} Artes Abissais tiradas da lista de talentos.`);
  }
  const abissais = (k.features ?? []).find((f) => f.name === 'Artes Abissais');
  const bridgeArts =
    'As Artes Abissais estão na lista Artes Abissais, escolhidas na subida de nível.';
  if (abissais && !abissais.description?.includes(bridgeArts)) {
    abissais.description = (abissais.description ?? '')
      .replace(
        /\s*Uma lista completa das Artes Abissais pode ser encontrada mais abaixo\.?/,
        ''
      )
      .trim();
    abissais.description += `\n\n${bridgeArts}`;
    note('Característica "Artes Abissais": texto-ponte para a lista.');
  }

  // ---- 4. Profanações -------------------------------------------------
  log('\n-- 4. Profanações --');
  const prof = (k.features ?? []).find((f) => f.name === 'Profanação');
  if (!prof) throw new Error('Característica "Profanação" não encontrada.');
  const bridgeProf =
    'As profanações estão na lista Profanações, escolhidas na subida de nível.';
  if (prof.description?.includes(bridgeProf)) {
    log('  Profanação: já é o texto-ponte.');
  } else {
    const text = prof.description ?? '';
    const split = splitInlineList(text, PROFANACOES);
    if (split.missing.length) {
      throw new Error(`Profanações não achadas: ${split.missing}`);
    }
    // Os níveis 7/10/13/16 estão em parágrafos soltos entre os itens.
    const tiers = [
      ...text.matchAll(
        /No (\d+)º nível, o cavaleiro das trevas (?:pode escolher|adiciona)/g
      ),
    ].map((m) => ({ level: Number(m[1]), at: m.index ?? 0 }));
    const startOf = (name: string) =>
      new RegExp(`(?:^|\\n)[ \\t]*${name}[ \\t]*:`).exec(text)?.index ?? 0;
    const items: IClassCatalogItem[] = split.items
      .map((it) => {
        const at = startOf(it.name);
        const tier = [...tiers].reverse().find((t) => t.at < at)?.level ?? 7;
        let description = it.description
          .replace(/\n+No \d+º nível, o cavaleiro das trevas[^\n]*/g, '')
          .replace(/\n+Essas habilidades não são cumulativas[^\n]*/g, '')
          .replace(/\n+Atordoado:[^\n]*/g, '')
          .replace(
            /\s*Pré-requisito: o cavaleiro das trevas deve possuir a profanação de \S+ antes de escolher esta\./,
            ''
          )
          .trim();
        description = description.replace(HEADER_LINE, '').trim();
        const need = [
          ...(tier > 7 ? [`Cavaleiro das Trevas ${tier}`] : []),
          ...(PROF_PREREQ[it.name] ? [PROF_PREREQ[it.name]] : []),
        ];
        return {
          name: it.name,
          description,
          ...(need.length ? { requirement: need.join(', ') } : {}),
        } as IClassCatalogItem;
      })
      .sort(
        (a, b) => PROFANACOES.indexOf(a.name) - PROFANACOES.indexOf(b.name)
      );
    log(
      `  níveis lidos: ${tiers.map((t) => t.level).join(', ')} · ` +
        items
          .map((i) => `${i.name}${i.requirement ? ` [${i.requirement}]` : ''}`)
          .join('; ')
    );
    upsertCatalog(k, {
      name: 'Profanações',
      slug: 'profanacoes',
      kind: 'habilidades',
      description:
        'No 7º nível e a cada três níveis subsequentes, o cavaleiro das trevas pode selecionar uma profanação. Cada profanação adiciona um efeito extra ao Toque Doloroso. Essas habilidades não são cumulativas. Uma vez escolhida uma profanação, ela não pode ser alterada. As opções crescem com o nível: nível 7 (as cinco iniciais), 10, 13 e 16.',
      items,
    } as IClassCatalog);
    const intro = split.intro
      .replace(
        /\n+No 7º nível, o cavaleiro das trevas pode escolher[^\n]*$/,
        ''
      )
      .trim();
    prof.description = `${intro}\n\n${bridgeProf}`;
    note('Característica "Profanação": texto-ponte para a lista.');
  }

  // ---- 5. Ira Sombria -------------------------------------------------
  log('\n-- 5. Ira Sombria --');
  const ira = (k.archetypes ?? []).find((a) => a.slug === 'ira-sombria');
  const poderes = ira?.features?.find(
    (f) => f.name === 'Poderes de Fúria Sombria'
  );
  if (!ira || !poderes) throw new Error('Ira Sombria / Poderes não achados.');
  const bridgePow =
    'Os poderes estão na lista Poderes de Fúria Sombria, escolhidos na subida de nível.';
  if (poderes.description?.includes(bridgePow)) {
    log('  Poderes de Fúria Sombria: já é o texto-ponte.');
  } else {
    const { clean, headers } = stripHeaderLines(poderes.description ?? '');
    const split = splitInlineList(clean, [
      ...PODERES_SOMBRIOS,
      ...IRA_ABILITIES,
    ]);
    if (split.missing.length) {
      throw new Error(`Ira Sombria: faltam ${split.missing.join(', ')}`);
    }
    const byName = new Map(split.items.map((i) => [i.name, i]));
    const items: IClassCatalogItem[] = PODERES_SOMBRIOS.map((n) => {
      const it = byName.get(n)!;
      return {
        name: n,
        description: it.description,
        ...(it.requirement ? { requirement: it.requirement } : {}),
      };
    });
    log(
      `  cabeçalhos vistos: [${headers.join(', ')}] · requisitos: ` +
        items
          .filter((i) => i.requirement)
          .map((i) => `${i.name} [${i.requirement}]`)
          .join('; ')
    );
    upsertCatalog(k, {
      name: 'Poderes de Fúria Sombria',
      slug: 'poderes-de-furia-sombria',
      kind: 'habilidades',
      description: split.intro,
      requiresArchetype: 'ira-sombria',
      requiresFeature: 'Poderes de Fúria Sombria',
      items,
    } as IClassCatalog);
    poderes.description = `${split.intro}\n\n${bridgePow}`;
    note('Ira Sombria / Poderes de Fúria Sombria: texto-ponte para a lista.');
    let at = ira.features!.indexOf(poderes);
    for (const n of IRA_ABILITIES) {
      ira.features!.splice(++at, 0, newFeature(n, byName.get(n)!.description));
    }
    note(`Ira Sombria: ${IRA_ABILITIES.length} habilidades separadas.`);
  }

  // ---- 6. Ferreiro das Sombras ---------------------------------------
  log('\n-- 6. Ferreiro das Sombras --');
  splitOut(k, 'ferreiro-das-sombras', 'Impulso Sombrio', [
    'Arma Sombria',
    'Barreira Sombria',
    'Arma Versátil',
    'Talentos do Ferreiro das Sombras',
  ]);

  // ---- 7. Ceifador ----------------------------------------------------
  log('\n-- 7. Ceifador --');
  splitOut(k, 'ceifador', 'Passo Infernal', [
    'Foice da Alma',
    'Manto Lemuriano',
    'Colheita Sombria',
  ]);
  const ceif = (k.archetypes ?? []).find((a) => a.slug === 'ceifador');
  const junk = ceif?.features?.find(
    (f) => f.name === 'Requisito de Arma: Uma foice'
  );
  const disc = ceif?.features?.find((f) => f.name === 'Disciplina Lemuriana');
  if (!ceif || !disc) throw new Error('Ceifador / Disciplina não achados.');
  if (junk) {
    const split = splitInlineList(junk.description ?? '', COLHEITA);
    if (split.missing.length) {
      throw new Error(`Colheita: faltam ${split.missing.join(', ')}`);
    }
    const byName = new Map(split.items.map((i) => [i.name, i]));
    const items: IClassCatalogItem[] = COLHEITA.map((n) => {
      const it = byName.get(n)!;
      return {
        name: n,
        description: it.description,
        ...(it.requirement ? { requirement: it.requirement } : {}),
      };
    });
    log(
      '  requisitos: ' +
        items
          .filter((i) => i.requirement)
          .map((i) => `${i.name} [${i.requirement}]`)
          .join('; ')
    );
    upsertCatalog(k, {
      name: 'Árvore de Talentos da Colheita',
      slug: 'talentos-da-colheita',
      kind: 'habilidades',
      description:
        'O ceifador ganha acesso às árvores de talentos Colheita e Manto. No 3º nível e a cada dois níveis subsequentes, o ceifador pode escolher aprender um talento dessas árvores. Requisito de Arma: uma foice. (O tópico do fórum só traz a árvore da Colheita.)',
      requiresArchetype: 'ceifador',
      requiresFeature: 'Disciplina Lemuriana',
      items,
    } as IClassCatalog);
    disc.description = `${(disc.description ?? '').trim()}\n\nRequisito de Arma: uma foice. Os talentos da árvore da Colheita estão na lista Árvore de Talentos da Colheita, escolhidos na subida de nível.`;
    ceif.features = (ceif.features ?? []).filter((f) => f !== junk);
    note('Ceifador: "Requisito de Arma: Uma foice" virou a lista da Colheita.');
  } else {
    log('  Lista da Colheita: já separada.');
  }

  // ---- 8. níveis das habilidades de arquétipo -------------------------
  log('\n-- 8. níveis das habilidades de arquétipo --');
  for (const a of k.archetypes ?? []) {
    const levels = ARCH_LEVELS[a.slug];
    if (!levels) {
      log(`  AVISO: arquétipo "${a.slug}" sem mapa de níveis.`);
      continue;
    }
    const names = new Set((a.features ?? []).map((f) => f.name));
    const missing = Object.keys(levels).filter((n) => !names.has(n));
    const extra = [...names].filter((n) => !(n in levels));
    if (missing.length || extra.length) {
      throw new Error(
        `${a.name}: faltam [${missing}] · sem nível mapeado [${extra}].`
      );
    }
    for (const f of a.features ?? []) {
      if (f.level === levels[f.name]) continue;
      note(
        `${a.name} · ${f.name}: nível ${f.level ?? 'vazio'} → ${levels[f.name]}.`
      );
      f.level = levels[f.name];
    }
  }
  // Tabela vence o texto: a Fúria Sombria diz "No 1º nível".
  const furia = ira.features?.find((f) => f.name === 'Fúria Sombria');
  if (furia && /^No 1º nível, a furia sombria/.test(furia.description ?? '')) {
    furia.description = (furia.description ?? '').replace(
      /^No 1º nível/,
      'No 3º nível'
    );
    note(
      'Ira Sombria · Fúria Sombria: "No 1º nível" → "No 3º nível" (tabela).'
    );
  }

  // ---- 9. glifo de árvore ---------------------------------------------
  for (const t of k.talents ?? []) {
    if (/^└[\s-]*/.test(t.name)) {
      const clean = t.name.replace(/^└[\s-]*/, '');
      note(`Talento "${t.name}" → "${clean}".`);
      t.name = clean;
    }
  }

  // ---- 10. concessão falsa -----------------------------------------------
  log('\n-- 10. concessões --');
  const grantRef =
    'arch:cavaleiro-das-trevas/ferreiro-das-sombras:talentos-do-ferreiro-das-sombras';
  const grantDoc = await TalentGrantModel.findOne({ ref: grantRef });
  const grantOk =
    !!grantDoc && grantDoc.curated && grantDoc.grants.length === 0;
  log(
    `  ${grantRef}: ${grantOk ? 'já curado e vazio.' : 'passa a curado e vazio.'}`
  );
  if (!grantOk) touched = true;

  // ---- conferências ----------------------------------------------------
  log('\n-- conferências --');
  const keys = new Set((k.features ?? []).map((f) => featureKey(f.name)));
  const orphans: string[] = [];
  for (const l of k.levels ?? []) {
    for (const g of l.grants ?? []) {
      for (const o of g.options) {
        const key = featureKey(o.name);
        if (/^talentos?$/.test(key) || /arquetipo/.test(key)) continue;
        if (/^\+\d|^um talento/.test(key)) continue;
        if (!keys.has(key)) orphans.push(`nv ${l.level}: ${o.name}`);
      }
    }
  }
  log(`  células órfãs que sobram: ${orphans.join('; ') || 'nenhuma'}`);
  for (const c of k.catalogs ?? []) {
    if (c.slug === 'magias') continue;
    log(
      `  ${c.name}: ${describeSchedule(c)} (${pickLevelsOf(c).length} escolhas)` +
        `${c.requiresArchetype ? `, só ${c.requiresArchetype}` : ''}` +
        `${c.requiresFeature ? `, requer "${c.requiresFeature}"` : ''}`
    );
  }
  // Nível do 1º "No Nº nível" do texto × tabela, só informa.
  const tableLevel = new Map<string, number>();
  for (const l of k.levels ?? []) {
    for (const n of l.features ?? []) tableLevel.set(featureKey(n), l.level);
  }
  for (const f of k.features ?? []) {
    const m = /\bNo (\d+)º nível/.exec(f.description ?? '');
    const t = tableLevel.get(featureKey(f.name));
    if (m && t && Number(m[1]) !== t) {
      log(`  AVISO texto × tabela: ${f.name} diz ${m[1]}, tabela ${t}.`);
    }
  }

  // ---- gravação ----------------------------------------------------------
  if (APPLY) {
    if (!grantOk) {
      if (grantDoc) {
        grantDoc.grants = [];
        grantDoc.curated = true;
        grantDoc.updatedBy = 'curadoria cavaleiro-das-trevas';
        grantDoc.markModified('grants');
        await grantDoc.save();
      } else {
        await TalentGrantModel.create({
          ref: grantRef,
          classSlug: 'cavaleiro-das-trevas',
          sourceKind: 'arch',
          sourceName: 'Ferreiro das Sombras / Talentos do Ferreiro das Sombras',
          grants: [],
          curated: true,
          reviewed: false,
          updatedBy: 'curadoria cavaleiro-das-trevas',
        });
      }
      log('  concessão curada e vazia gravada.');
    }
    if (touched) {
      for (const p of [
        'archetypes',
        'catalogs',
        'features',
        'talents',
        'levels',
      ]) {
        doc.markModified(p);
      }
      await doc.save();
      log('\nGravado em `classes`.');
    } else {
      log('\nNada a gravar.');
    }
  } else {
    log(
      `\n(dry-run: nada foi gravado. ${touched ? 'Haveria mudança.' : 'Já está certo.'} Rode com --apply.)`
    );
  }
  writeFileSync(REPORT, lines.join('\n') + '\n');
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
