/**
 * Curadoria da classe Guerreiros, só com o que o texto do fórum resolve. O que
 * for dúbio fica como está (ver "NÃO faz" no fim).
 *
 *   npx tsx scripts/curateGuerreiros.ts            # dry-run (padrão)
 *   npx tsx scripts/curateGuerreiros.ts --apply    # grava (idempotente)
 *
 * Depois: `applyTalentGrants.ts --class=guerreiros`. Este script já tira os
 * cabeçalhos de pré-requisito dos talentos, então `splitTalentRequirements.ts`
 * não tem mais o que fazer aqui.
 *
 * O que faz:
 * 1. Cabeçalhos "Nível N:" colados no fim das descrições (classe e arquétipos)
 *    saem do texto; os de arquétipo viram o `level` de cada habilidade.
 * 2. Os marcadores `\0B…\0C` (negrito dos links de talento do fórum) saem dos
 *    textos de arquétipo e de talento.
 * 3. O importador largou 4 blocos fora das características (`contentBlocks`):
 *    "Talentos de Guerreiro" (2º nível), "Talentos Avançados de Guerreiro"
 *    (14º), "Compostura em Combate" (19º) e "Maestria em Armas" (20º) viram
 *    características. As células "Compostura de combate" e "Maestria com
 *    armas" cedem ao nome da característica. "Talentos de Guerreiro" entra
 *    também na linha do 2º nível (a tabela do fórum não a listava): é ela que
 *    dá as vagas de talento de classe (2º nível e a cada 2).
 * 4. `Arma Escolhida` ganha `choice` (os 11 grupos de armas, nível 1, lido
 *    pela criação) e `Defesas de Combate` ganha `choice` (as 10 manobras).
 * 5. Texto vs tabela, a TABELA vence: "Técnicas Adicionais III" (texto 7º,
 *    tabela 9) e Unidade com a Arma / Mira Crítica / Golpe Imparável (texto
 *    18º, tabela 17) têm o nível do começo do texto corrigido.
 * 6. `level` de cada característica da classe (vem da tabela) e de cada
 *    habilidade de arquétipo (vem do grupo "Nível N:" do fórum).
 * 7. Quatro talentos falsos saíam do texto de outro: "Manobra Armada" (4
 *    manobras) e "Qualidades de Arma Especialistas" (6 qualidades) tinham as
 *    opções importadas como talentos de classe soltos. As 10 voltam para o
 *    texto do talento-mãe.
 * 8. Pré-requisito dos talentos: o cabeçalho "(Guerreiro 4, talento X)" ou
 *    "— Talento X." (que o splitter genérico não lê) vai para `requirement`;
 *    "—" sozinho = sem pré-requisito.
 * 9. Gladiador: "Estilo de Gladiador" + a versão aprimorada (10º nível) viram
 *    a lista `estilos-de-gladiador` (1 escolha no 3º nível, só se pegou a
 *    habilidade).
 * 10. Alias "Guerreiro": o fórum escreve "Guerreiro 4", o nome da classe é
 *    "Guerreiros" e `talentRequiredLevel` só enxerga nome e aliases.
 *
 * NÃO faz (dúbio ou sem texto no fórum, fica incompleto):
 * - células de 2+ opções do nível 17 (Mira Crítica / Golpe Imparável) e 19
 *   (Críticos Garantidos / Golpe Devastador / Técnica Impecável): o narrador
 *   mudou a regra do "um ou outro", a decisão fica para a revisão da classe;
 * - Ofensivas de Combate (talento "aprimorado" de manobra à escolha): não há
 *   lista de quais; fica como texto;
 * - Talentos Avançados: o fórum diz "mais abaixo" mas não separa quais dos 80
 *   talentos são avançados (só 5 se dizem "avançados" ou são de nível alto);
 *   não há como travar por isso;
 * - "Alcance de Arma Especialista" e "Meditação de Batalha Aprimorada" têm
 *   "Talento para armas de duas mãos" / "Talento avançado" no cabeçalho sem
 *   dizer qual talento: a linha fica no texto, sem `requirement`.
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../lib/db';
import ClassModel from '../db/classes/classes';
import TalentModel from '../db/talents/talents';
import type ICharacterClass from '../db/classes/class.d';
import type {
  IClassCatalog,
  IClassFeature,
  IClassFeatureChoice,
} from '../db/classes/class.d';
import { featureKey } from '../db/l10n/classes';
import { splitInlineList } from '../lib/inlineCatalog';
import { describeSchedule } from '../lib/catalogPicks';
import { isStackableTalent } from '../lib/stackableTalent';
import {
  classNameVariants,
  talentRequiredLevel,
} from '../lib/talentRequirement';

const APPLY = process.argv.includes('--apply');

const out: string[] = [];
const note = (s: string) => out.push(`  ${s}`);
const head = (s: string) => out.push(`\n-- ${s} --`);

const GLUED_HEADER = /\s*\n\s*N[ií]vel\s+(\d+)\s*:?\s*$/;
const BOLD_MARKS = /\u0000[BC]/g;

const byKey = (list: IClassFeature[] | undefined, name: string) =>
  (list ?? []).find((f) => featureKey(f.name) === featureKey(name));

const newFeature = (
  name: string,
  level: number,
  description: string
): IClassFeature => ({ name, level, description, tables: [] });

/* ------------------------------------------------------------------ *
 * Dados
 * ------------------------------------------------------------------ */

const WEAPON_GROUPS = [
  'Machados',
  'Lâminas Pesadas',
  'Lâminas Leves',
  'Corpo a Corpo (Curto Alcance)',
  'Duplas',
  'Manguals',
  'Martelos',
  'Naturais',
  'Hastes de Armas',
  'Lanças',
  'Tribais',
];

const MANEUVERS = [
  'Investida Brutal',
  'Truque Sujo',
  'Desarme',
  'Arrastar',
  'Agarrar',
  'Arremeter',
  'Reposicionar',
  'Roubo',
  'Quebrar',
  'Derrubar',
];

const FEATURE_CHOICES: Record<string, IClassFeatureChoice> = {
  'Arma Escolhida': {
    label: 'Grupo de armas escolhido',
    options: WEAPON_GROUPS,
  },
  'Defesas de Combate': {
    label: 'Manobra de defesa',
    options: MANEUVERS,
  },
};

/** Blocos que o importador deixou em `contentBlocks`: título → característica. */
const BLOCK_FEATURES: { title: string; name: string; level: number }[] = [
  { title: 'Talentos de Guerreiro', name: 'Talentos de Guerreiro', level: 2 },
  {
    title: 'Talentos Avançados de Guerreiro',
    name: 'Talentos Avançados de Guerreiro',
    level: 14,
  },
  { title: 'Compostura em Combate', name: 'Compostura em Combate', level: 19 },
  { title: 'Maestria em Armas', name: 'Maestria em Armas', level: 20 },
];

/** A célula da tabela cede ao nome da característica. */
const CELL_RENAMES: Record<string, string> = {
  'Compostura de combate': 'Compostura em Combate',
  'Maestria com armas': 'Maestria em Armas',
};

/** Número errado no começo do texto → o da tabela. */
const TEXT_LEVEL_FIXES: { feature: string; from: string; to: string }[] = [
  {
    feature: 'Técnicas Adicionais III',
    from: 'No 7º nível',
    to: 'No 9º nível',
  },
  { feature: 'Unidade com a Arma', from: 'No 18º nível', to: 'No 17º nível' },
  { feature: 'Mira Crítica', from: 'No 18º nível', to: 'No 17º nível' },
  { feature: 'Golpe Imparável', from: 'No 18º nível', to: 'No 17º nível' },
];

/**
 * Nível de cada habilidade de arquétipo: o grupo "Nível N:" do fórum (o
 * primeiro grupo é o 3º, onde a tabela abre o arquétipo). Exceção: "Esquiva
 * Incomum Aprimorada" está no grupo do 5º mas o próprio texto diz "A partir do
 * 10º nível" — vale o texto da habilidade.
 */
const ARCH_LEVELS: Record<string, Record<string, number>> = {
  defensor: {
    'Guerreiro de Escudo': 3,
    'Escudo Defletor': 3,
    'Defesa Ativa': 3,
    'Defesa Blindada': 5,
    'Impacto de Escudo': 10,
    Fortificação: 10,
    'Guarda de Escudo': 15,
    'Indestrutível (Ex)': 15,
  },
  'guerreiro-reptiliano': {
    'Armas Naturais': 3,
    Garras: 3,
    Mordida: 5,
    'Aprimoramento de Atributo': 5,
    'Resistências Dracônicas': 10,
    'Sentidos Dracônicos': 10,
    'Resistência Escamosa': 15,
    'Golpe de Cauda (Ex)': 15,
    'Arma de Sopro': 18,
    Asas: 18,
    'Poder dos Wyrms': 20,
  },
  gladiador: {
    'Habilidades de Classe': 3,
    'Estilo de Gladiador': 3,
    Fama: 3,
    'Esquiva Incomum': 5,
    'Esquiva Incomum Aprimorada': 10,
    'Sacudir Isso': 5,
    'Golpe Corpo a Corpo': 10,
    'Estilo de Gladiador Aprimorado': 10,
    'Redução de Dano': 15,
    Ágil: 15,
    'Crítico Sangrante': 15,
    'Crítico Cansativo': 18,
    'Rolamento Defensivo': 18,
    'Rei/Rainha da Arena': 20,
  },
};

/** Talentos que o importador separou das opções do talento-mãe. */
const FAKE_TALENT_PARENTS: { parent: string; children: string[] }[] = [
  {
    parent: 'Manobra Armada',
    children: ['Investida ou Atropelar', 'Truque Sujo', 'Agarrar', 'Roubo'],
  },
  {
    parent: 'Qualidades de Arma Especialistas',
    children: ['Brace', 'Desarmar', 'Leve', 'Montada', 'Arremesso', 'Derrubar'],
  },
];

/**
 * Cabeçalho com travessão que o splitter genérico não lê. `head` é a primeira
 * linha esperada (sem os marcadores de negrito), para não aplicar no talento
 * errado; `requirement` ausente = só tira o "— " (o resto é descrição).
 */
const DASH_HEADERS: Record<
  string,
  { head: string; requirement?: string; keep?: string }
> = {
  Arsenal: {
    head: '— Talento de Aptidão em Armas e Proficiência em Armas Exóticas.',
    requirement: 'talentos Aptidão em Armas e Proficiência em Armas Exóticas',
  },
  'Comandante de Batalha': {
    head: '— Talento avançado Meditação de Batalha.',
    requirement: 'talento Meditação de Batalha',
  },
  'Golpe Crítico': {
    head: '— Talento Crítico Aprimorado com arma escolhida.',
    requirement: 'talento Crítico Aprimorado com arma escolhida',
  },
  'Círculo Defensivo': {
    head: '— Talento avançado Meditação de Batalha.',
    requirement: 'talento Meditação de Batalha',
  },
  'Ataque Devastador Corpo a Corpo': {
    head: '— Talento de Poder Corpo a Corpo.',
    requirement: 'talento Poder Corpo a Corpo',
  },
  'Alcance de Arma Especialista': {
    head: '— Talento para armas de duas mãos.',
    keep: 'Talento para armas de duas mãos.',
  },
  Ferocidade: {
    head: '— Talento Sobrevivente.',
    requirement: 'talento Sobrevivente',
  },
  'Ataque Penetrante Maior': {
    head: '— Guerreiro 16 talento Ataque Penetrante.',
    requirement: 'Guerreiro 16, talento Ataque Penetrante',
  },
  'Corrida Acelerada': {
    head: '— Talento Movimento Rápido.',
    requirement: 'talento Movimento Rápido',
  },
  'Meditação de Batalha Aprimorada': {
    head: '— Talento avançado.',
    keep: 'Talento avançado.',
  },
  Indomável: {
    head: '— Talento Fortitude Endurecida.',
    requirement: 'talento Fortitude Endurecida',
  },
  'Mestre em Artes Marciais': {
    head: '— Talento Ataque Desarmado Aprimorado, grupo de armas escolhido com Ataque Desarmado.',
    requirement:
      'talento Ataque Desarmado Aprimorado, grupo de armas escolhido com Ataque Desarmado',
  },
  Reativo: {
    head: '— Talento Fortitude Endurecida.',
    requirement: 'talento Fortitude Endurecida',
  },
  // O fórum abrevia "Defesa em Combate Corpo a Corpo" (nome do talento, e como
  // o próprio Réplica o escreve).
  'Mestre em Réplica': {
    head: '— Talentos Guerreiros 14, Defesa Corpo a Corpo, Aparar e Réplica.',
    requirement:
      'Guerreiro 14, talentos Defesa em Combate Corpo a Corpo, Aparar e Réplica',
  },
  'Estrutura Sólida': {
    head: '— Talento Costas Fortes, Força 17.',
    requirement: 'talento Costas Fortes, Força 17',
  },
  'Parada de Magia': {
    head: '— Talento Disruptivo.',
    requirement: 'talento Disruptivo',
  },
  Confronto: { head: '— Talento Provocar.', requirement: 'talento Provocar' },
  'Tempestade de Golpes': {
    head: '— Talento Chuva de Golpes.',
    requirement: 'talento Chuva de Golpes',
  },
  // Sem pré-requisito: o travessão abre direto a descrição.
  'Graça Treinada': {
    head: '— Ao atacar com Destreza no lugar de Força (Finesse), dobra bônus de arma escolhida no dano.',
  },
  'Interferência Treinada': {
    head: '— Adiciona bônus de arma escolhida à CD de Concentração de inimigos ameaçados, mesmo se todas as oportunidades de ataque já tiverem sido usadas. Empilha com talento Disruptivo.',
  },
};

const STYLE_NAMES = [
  'Armado',
  'Guerreiro-Besta',
  'Lâmina e Escudo',
  'Dupla Lâmina',
  'Carrasco',
  'Exótico',
  'Rede e Tridente',
  'Técnico',
];
const STYLE_BRIDGE =
  'Os estilos estão na lista Estilos de Gladiador, escolhido na subida de nível.';
const STYLE_UP_BRIDGE =
  'A habilidade adicional de cada estilo está na lista Estilos de Gladiador (junto de cada estilo, como "No 10º nível").';

/* ------------------------------------------------------------------ *
 * Execução
 * ------------------------------------------------------------------ */

async function main() {
  await connectDB();
  const doc = await ClassModel.findOne({ slug: 'guerreiros' });
  if (!doc) throw new Error('Classe "guerreiros" não existe.');
  const k = doc as unknown as ICharacterClass & {
    contentBlocks?: { title?: string; content?: string }[];
  };
  k.features = k.features ?? [];
  k.talents = k.talents ?? [];
  k.catalogs = k.catalogs ?? [];
  let touched = false;
  const did = (s: string) => {
    touched = true;
    note(s);
  };

  // ---- 1. cabeçalhos "Nível N:" colados -----------------------------
  head('1. cabeçalhos "Nível N:" colados e marcadores de negrito');
  const unglue = (where: string, f: { name: string; description?: string }) => {
    const text = f.description ?? '';
    const m = text.match(GLUED_HEADER);
    if (!m) return;
    f.description = text.replace(GLUED_HEADER, '');
    did(`${where} · ${f.name}: tirado "Nível ${m[1]}:" do fim do texto.`);
  };
  for (const f of k.features) unglue('classe', f);
  for (const a of k.archetypes ?? []) {
    for (const f of a.features ?? []) unglue(a.name, f);
  }

  // ---- 2. marcadores de negrito -------------------------------------
  let marks = 0;
  const cleanMarks = (o: { description?: string }) => {
    if (o.description && BOLD_MARKS.test(o.description)) {
      marks += (o.description.match(BOLD_MARKS) ?? []).length;
      o.description = o.description.replace(BOLD_MARKS, '');
    }
    BOLD_MARKS.lastIndex = 0;
  };
  for (const f of k.features) cleanMarks(f);
  for (const a of k.archetypes ?? []) {
    for (const f of a.features ?? []) cleanMarks(f);
  }
  for (const t of k.talents) cleanMarks(t);
  if (marks > 0) did(`${marks} marcador(es) \\0B/\\0C tirados dos textos.`);
  else note('sem marcadores de negrito.');

  // ---- 3. blocos fora das características --------------------------
  head('3. contentBlocks → características; células órfãs');
  for (const b of BLOCK_FEATURES) {
    if (byKey(k.features, b.name)) {
      note(`"${b.name}": já existe.`);
      continue;
    }
    const block = (k.contentBlocks ?? []).find((c) => c.title === b.title);
    if (!block?.content) throw new Error(`Bloco "${b.title}" não achado.`);
    const description = block.content.replace(GLUED_HEADER, '').trim();
    const feature = newFeature(b.name, b.level, description);
    if (b.name === 'Talentos de Guerreiro') {
      // Antes de "Talentos Avançados": `classTalentFeature` pega a 1ª "Talentos…".
      const at = k.features.findIndex(
        (f) => featureKey(f.name) === featureKey('Ofensivas de Combate')
      );
      k.features.splice(at + 1, 0, feature);
    } else k.features.push(feature);
    did(
      `Característica "${b.name}" criada do bloco do fórum (nível ${b.level}).`
    );
  }
  for (const row of k.levels ?? []) {
    for (const g of row.grants ?? []) {
      for (const o of g.options) {
        const to = CELL_RENAMES[o.name];
        if (!to) continue;
        did(`Tabela nv ${row.level}: célula "${o.name}" → "${to}".`);
        o.name = to;
      }
    }
    if ((row.features ?? []).some((n) => n in CELL_RENAMES)) {
      row.features = (row.features ?? []).map((n) => CELL_RENAMES[n] ?? n);
    }
  }
  const row2 = (k.levels ?? []).find((l) => l.level === 2);
  if (
    row2 &&
    !(row2.features ?? []).some(
      (n) => featureKey(n) === featureKey('Talentos de Guerreiro')
    )
  ) {
    row2.features = [...(row2.features ?? []), 'Talentos de Guerreiro'];
    row2.grants = [
      ...(row2.grants ?? []),
      { options: [{ name: 'Talentos de Guerreiro' }] },
    ];
    did(
      'Tabela nv 2: "Talentos de Guerreiro" entra na linha (o fórum não a listava).'
    );
  }

  // ---- 4. escolhas --------------------------------------------------
  head('4. escolhas (choice)');
  for (const [name, choice] of Object.entries(FEATURE_CHOICES)) {
    const f = byKey(k.features, name);
    if (!f) throw new Error(`Característica "${name}" não encontrada.`);
    if (JSON.stringify(f.choice ?? null) !== JSON.stringify(choice)) {
      f.choice = choice;
      did(
        `"${name}": escolha "${choice.label}" com ${choice.options?.length} opções.`
      );
    } else note(`"${name}": já tem a escolha.`);
  }

  // ---- 5. tabela vence o texto -------------------------------------
  head('5. nível do texto → nível da tabela');
  for (const fx of TEXT_LEVEL_FIXES) {
    const f = byKey(k.features, fx.feature);
    if (!f) throw new Error(`"${fx.feature}" não encontrada.`);
    const text = f.description ?? '';
    if (text.startsWith(fx.from)) {
      f.description = fx.to + text.slice(fx.from.length);
      did(`"${fx.feature}": "${fx.from}" → "${fx.to}".`);
    } else note(`"${fx.feature}": já está certo.`);
  }

  // ---- 6. níveis ----------------------------------------------------
  head('6. level das características');
  const tableLevel = new Map<string, number>();
  for (const row of [...(k.levels ?? [])].sort((a, b) => a.level - b.level)) {
    for (const n of row.features ?? []) {
      const key = featureKey(n);
      if (!tableLevel.has(key)) tableLevel.set(key, row.level);
    }
  }
  for (const f of k.features) {
    if (f.level) continue;
    const lv = tableLevel.get(featureKey(f.name));
    if (!lv) {
      note(`"${f.name}": sem linha na tabela, sem level.`);
      continue;
    }
    f.level = lv;
    touched = true;
  }
  note(
    `classe: ${k.features.filter((f) => f.level).length}/${k.features.length} com level.`
  );
  for (const a of k.archetypes ?? []) {
    const levels = ARCH_LEVELS[a.slug];
    if (!levels) {
      note(`${a.name}: sem mapa de níveis.`);
      continue;
    }
    const names = new Set((a.features ?? []).map((f) => f.name));
    const missing = Object.keys(levels).filter((n) => !names.has(n));
    const extra = [...names].filter((n) => !(n in levels));
    if (missing.length || extra.length) {
      throw new Error(
        `${a.name}: mapa de níveis não bate (faltam: ${missing}; sobram: ${extra}).`
      );
    }
    for (const f of a.features ?? []) {
      if (f.level === levels[f.name]) continue;
      did(
        `${a.name} · ${f.name}: nível ${f.level ?? 'vazio'} → ${levels[f.name]}.`
      );
      f.level = levels[f.name];
    }
  }

  // ---- 7. talentos falsos -------------------------------------------
  head('7. opções que viraram talentos soltos');
  for (const { parent, children } of FAKE_TALENT_PARENTS) {
    const parentTalent = k.talents.find((t) => t.name === parent);
    if (!parentTalent) throw new Error(`Talento "${parent}" não existe.`);
    const kids = children.map((c) =>
      (k.talents ?? []).find((t) => t.name === c)
    );
    if (kids.every((c) => !c)) {
      note(`${parent}: opções já estão no texto.`);
      continue;
    }
    if (kids.some((c) => !c)) {
      throw new Error(`${parent}: só parte das opções achadas.`);
    }
    const lines: string[] = [];
    const tail: string[] = [];
    kids.forEach((kid, i) => {
      const [first, ...rest] = (kid!.description ?? '')
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean);
      lines.push(`${children[i]}: ${first ?? ''}`);
      tail.push(...rest);
    });
    parentTalent.description = [
      (parentTalent.description ?? '').trim(),
      '',
      ...lines,
      ...(tail.length ? ['', ...tail] : []),
    ].join('\n');
    k.talents = k.talents.filter((t) => !children.includes(t.name));
    did(
      `${parent}: ${children.length} opções (${children.join(', ')}) saíram da lista de talentos e voltaram para o texto.`
    );
  }

  // ---- 8. pré-requisitos dos talentos ------------------------------
  head('8. pré-requisitos');
  const variants = classNameVariants(k.name, [
    ...(k.aliases ?? []),
    'Guerreiro',
  ]);
  for (const t of k.talents) {
    const text = t.description ?? '';
    const nl = text.indexOf('\n');
    const first = (nl < 0 ? text : text.slice(0, nl)).trim();
    const rest = nl < 0 ? '' : text.slice(nl + 1).replace(/^\s+/, '');
    let requirement: string | undefined;
    let remove = false;
    let keepLine: string | undefined;
    const dash = DASH_HEADERS[t.name];
    if (first === '—' && rest) {
      remove = true;
    } else if (dash && first === dash.head) {
      remove = true;
      requirement = dash.requirement;
      keepLine = dash.keep;
      if (!dash.requirement && !dash.keep) {
        // "— Ao atacar…": o travessão é só enfeite do começo da descrição.
        t.description = first.replace(/^—\s*/, '') + (rest ? `\n${rest}` : '');
        did(`"${t.name}": "— " tirado do começo da descrição.`);
        continue;
      }
    } else {
      const m = first.match(/^\((.+)\)$/);
      if (m && rest) {
        remove = true;
        requirement = m[1]
          .replace(/^\s*pr[eé]-?requisitos?\s*:\s*/i, '')
          .trim();
      }
    }
    if (!remove) continue;
    if (requirement) {
      if (t.requirement && t.requirement.trim() !== requirement) {
        note(`(pulado) "${t.name}" já tem requirement "${t.requirement}".`);
        continue;
      }
      t.requirement = requirement;
    }
    t.description = keepLine ? `${keepLine}\n${rest}` : rest;
    did(
      `"${t.name}": ${
        requirement
          ? `requirement "${requirement}" (nível lido: ${talentRequiredLevel(t, variants) || 'nenhum'})`
          : keepLine
            ? `cabeçalho virou linha de texto ("${keepLine}"), sem requirement`
            : 'travessão = sem pré-requisito'
      }.`
    );
  }
  const withHeader = k.talents.filter((t) =>
    /^\s*(?:\(|—)/.test(t.description ?? '')
  );
  note(
    withHeader.length
      ? `AVISO: ${withHeader.length} talento(s) ainda começam com cabeçalho: ${withHeader.map((t) => t.name).join('; ')}.`
      : 'Conferência: nenhum talento começa com cabeçalho solto.'
  );

  // ---- 9. Estilo de Gladiador ---------------------------------------
  head('9. Estilos de Gladiador');
  const gladiador = (k.archetypes ?? []).find((a) => a.slug === 'gladiador');
  const style = gladiador?.features?.find(
    (f) => f.name === 'Estilo de Gladiador'
  );
  const styleUp = gladiador?.features?.find(
    (f) => f.name === 'Estilo de Gladiador Aprimorado'
  );
  if (!gladiador || !style || !styleUp)
    throw new Error('Gladiador não achado.');
  const existing = k.catalogs.find((c) => c.slug === 'estilos-de-gladiador');
  if (existing && (style.description ?? '').includes(STYLE_BRIDGE)) {
    note(
      `Lista "${existing.name}": já existe (${existing.items?.length} estilos).`
    );
  } else {
    const base = splitInlineList(style.description ?? '', STYLE_NAMES);
    const up = splitInlineList(styleUp.description ?? '', STYLE_NAMES);
    if (base.missing.length || up.missing.length) {
      throw new Error(
        `Estilos faltando no texto: ${[...base.missing, ...up.missing]}`
      );
    }
    const items = base.items.map((it) => {
      const upgrade = up.items.find((u) => u.name === it.name);
      return {
        name: it.name,
        description:
          `${it.description}\n\nNo 10º nível: ${upgrade?.description ?? ''}`.trim(),
      };
    });
    const catalog: IClassCatalog = {
      name: 'Estilos de Gladiador',
      slug: 'estilos-de-gladiador',
      kind: 'habilidades',
      description:
        'No 3º nível, o gladiador escolhe um dos estilos, que representa seu estilo formal de luta. No 10º nível ganha uma habilidade adicional baseada no estilo.',
      items,
      pickable: true,
      pickLevels: [3],
      picksPerLevel: 1,
      requiresArchetype: 'gladiador',
      requiresFeature: 'Estilo de Gladiador',
    };
    if (existing) Object.assign(existing, catalog);
    else k.catalogs.push(catalog);
    style.description = `${base.intro}\n\n${STYLE_BRIDGE}`;
    styleUp.description = `${up.intro}\n\n${STYLE_UP_BRIDGE}`;
    did(
      `Lista "${catalog.name}": ${existing ? 'atualizada' : 'criada'} com ${items.length} estilos; textos-ponte nas duas habilidades.`
    );
  }
  const cat = k.catalogs.find((c) => c.slug === 'estilos-de-gladiador');
  if (cat) {
    note(
      `Conferência: cronograma [${describeSchedule(cat) || 'nenhum'}], só ${cat.requiresArchetype}, requer "${cat.requiresFeature}".`
    );
  }

  // ---- 10. alias ----------------------------------------------------
  head('10. alias');
  if (!(k.aliases ?? []).includes('Guerreiro')) {
    k.aliases = [...(k.aliases ?? []), 'Guerreiro'];
    did('Alias "Guerreiro" adicionado.');
  } else note('alias já existe.');

  // ---- conferências -------------------------------------------------
  head('Conferências');
  const keys = new Set(k.features.map((f) => featureKey(f.name)));
  const orphans: string[] = [];
  for (const row of k.levels ?? []) {
    for (const g of row.grants ?? []) {
      if (g.options.length > 1) {
        note(
          `nv ${row.level}: célula de ${g.options.length} opções (deixada como está): ${g.options.map((o) => o.name).join(' | ')}`
        );
      }
      for (const o of g.options) {
        const name = featureKey(o.name);
        if (/^habilidade (de|do) arquetipo$/.test(name)) continue;
        if (name === 'talento') continue;
        if (!keys.has(name)) orphans.push(`nv ${row.level}: ${o.name}`);
      }
    }
  }
  note(
    orphans.length
      ? `AVISO: células sem característica: ${orphans.join('; ')}.`
      : 'toda célula da tabela resolve para uma característica.'
  );
  const stack = k.talents.filter((t) => isStackableTalent(t.description));
  note(
    `talentos empilháveis pelo texto: ${stack.map((t) => t.name).join(', ')}.`
  );
  note(`talentos de classe: ${k.talents.length}.`);

  // Nomes de talento citados nos pré-requisitos que não existem em lugar nenhum.
  const generals = (await TalentModel.find({}, { name: 1 }).lean()) as {
    name: string;
  }[];
  const known = new Set([
    ...generals.map((g) => featureKey(g.name)),
    ...k.talents.map((t) => featureKey(t.name)),
  ]);
  const missing = new Set<string>();
  for (const t of k.talents) {
    const m = (t.requirement ?? '').match(/talentos?\s+(.*)$/i);
    if (!m) continue;
    for (const part of m[1].split(/,|\se\s/)) {
      const name = part
        .replace(/\bcom arma escolhida\b/i, '')
        .replace(/\bavançados?\b/i, '')
        .trim();
      if (name && !known.has(featureKey(name)))
        missing.add(`${name} (de ${t.name})`);
    }
  }
  note(
    `Talentos citados em pré-requisitos sem cadastro: ${[...missing].join('; ') || 'nenhum'}.`
  );

  console.log(`== guerreiros ${APPLY ? '(APPLY)' : '(dry-run)'} ==`);
  console.log(out.join('\n'));
  if (!touched) console.log('\nNada a mudar: a classe já está curada.');

  if (APPLY && touched) {
    for (const p of [
      'features',
      'archetypes',
      'levels',
      'talents',
      'catalogs',
      'aliases',
    ]) {
      doc.markModified(p);
    }
    await doc.save();
    console.log('\nGravado em `classes` (guerreiros).');
  } else if (!APPLY) {
    console.log('\n(dry-run: nada foi gravado. Rode com --apply para gravar.)');
  }
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
