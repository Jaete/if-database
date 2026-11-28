/**
 * Curadoria do Ladrão, só com o que o texto do fórum resolve.
 *
 *   npx tsx scripts/curateLadrao.ts            # dry-run (padrão)
 *   npx tsx scripts/curateLadrao.ts --apply    # grava (idempotente)
 *
 * O que faz:
 * 1. Limpa o ruído da importação nas características: ":" solto no começo do
 *    texto e o cabeçalho do grupo seguinte ("Nível 6:") colado no fim.
 * 2. "Evasão (1)" estava colada no fim de "Ação Astuta": vira característica
 *    própria (a célula do nível 2 a cita).
 * 3. Sentido de Perigo e Furto Aprimorado são uma habilidade em degraus (a
 *    tabela cita "(+1)", "(+2)"…) e a importação só criou o 1º degrau. Os
 *    degraus ganham nome de característica igual ao da célula. O texto dos
 *    degraus novos é DERIVADO do degrau 1 + o valor do nome, porque o fórum
 *    só diz "o bônus aumenta" — revisar com o narrador.
 * 4. A célula cede: "Evasão nv 1" → "Evasão (1)", "Evasão" (nv 9) →
 *    "Evasão (2)", "Furto Melhorado (+4)" → "Furto Aprimorado (+4)".
 * 5. Pré-requisito "(Pré-requisito: Ladino 8)" na 1ª linha de 2 talentos:
 *    vai para `requirement` (o splitter genérico não lê esta forma).
 * 6. "Tipos de Armadilhas" (Sabotador), colada no fim de "Armadilha do
 *    Sabotador", vira a lista consultável "Armadilhas do Sabotador". Não é
 *    de escolha: o texto manda aprender "Rede + uma outra" no 5º e mais uma a
 *    cada dois níveis (10 no total) para 6 tipos, e a lista não consegue
 *    obrigar a Rede. Fica consultável até o narrador decidir.
 *
 * NÃO faz (dúbio, sem fonte): "Mentiroso Hábil" e "Vantagem do Ladrão" não têm
 * texto em lugar nenhum; nível das 3 habilidades do Sabotador no nível 3 e de
 * Mestre das Armadilhas (o texto diz 10/13/19, a tabela não tem vaga lá);
 * "OU" de célula; Mestre dos Sussurros (talento solto no Agente).
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../lib/db';
import ClassModel from '../db/classes/classes';
import type ICharacterClass from '../db/classes/class.d';
import type { IClassCatalog, IClassFeature } from '../db/classes/class.d';
import { archetypePickOf, featureKey } from '../db/l10n/classes';
import { describeSchedule } from '../lib/catalogPicks';
import {
  classNameVariants,
  talentRequiredLevel,
} from '../lib/talentRequirement';

const APPLY = process.argv.includes('--apply');
const out: string[] = [];
const note = (s: string) => out.push(s);

/** "\n\nNível 6:" no fim do texto: o cabeçalho do grupo seguinte. */
const GLUED_HEADER = /\s*\n\s*N[ií]vel\s+(\d+)\s*:?\s*$/;
/** ":" ou ":\n" que sobrou do título no começo do texto. */
const LEADING_COLON = /^\s*:\s*/;

const byKey = (list: IClassFeature[] | undefined, name: string) =>
  (list ?? []).find((f) => featureKey(f.name) === featureKey(name));

/* ------------------------------------------------------------------ *
 * Degraus
 * ------------------------------------------------------------------ */

const DANGER_STEPS = [
  { name: 'Sentido de Perigo (+2)', level: 6, bonus: 2, prev: '(+1)' },
  { name: 'Sentido de Perigo (+3)', level: 15, bonus: 3, prev: '(+2)' },
  { name: 'Sentido de Perigo (+4)', level: 18, bonus: 4, prev: '(+3)' },
].map((s) => ({
  name: s.name,
  level: s.level,
  description:
    `No ${s.level}º nível, os bônus de Sentido de Perigo sobem para +${s.bonus}: ` +
    `em testes de resistência de Destreza para evitar armadilhas e em testes de ` +
    `Percepção para evitar ser surpreendido por um inimigo. ` +
    `Só pode ser pego por quem tem o nível anterior: requer Sentido de Perigo ${s.prev}.`,
}));

const THEFT_STEPS = [
  { name: 'Furto Aprimorado (+3)', level: 13, bonus: 3, prev: '(+2)' },
  { name: 'Furto Aprimorado (+4)', level: 17, bonus: 4, prev: '(+3)' },
].map((s) => ({
  name: s.name,
  level: s.level,
  description:
    `No ${s.level}º nível, o bônus de Furto Aprimorado sobe para +${s.bonus} ` +
    `em Prestidigitação para roubar itens e em qualquer teste de Furtividade. ` +
    `Só pode ser pego por quem tem o nível anterior: requer Furto Aprimorado ${s.prev}.`,
}));

const RENAMES: [string, string][] = [
  ['SENTIDO DE PERIGO', 'Sentido de Perigo (+1)'],
  ['FURTO APRIMORADO', 'Furto Aprimorado (+2)'],
];

/** A célula cede ao nome da característica. nível → { célula → nome }. */
const CELL_RENAMES: Record<number, Record<string, string>> = {
  2: { 'Evasão nv 1': 'Evasão (1)' },
  9: { Evasão: 'Evasão (2)' },
  17: { 'Furto Melhorado (+4)': 'Furto Aprimorado (+4)' },
};

/* ------------------------------------------------------------------ *
 * Talentos com "(Pré-requisito: X)" na 1ª linha
 * ------------------------------------------------------------------ */

const PREREQ_LINE = /^\(\s*pr[eé]-?requisitos?\s*:\s*([^)]+?)\s*\)\s*\n/i;

/* ------------------------------------------------------------------ *
 * Armadilhas
 * ------------------------------------------------------------------ */

const TRAP_FEATURE = 'Armadilha do Sabotador';
const TRAP_MARK = 'Tipos de Armadilhas:';
const TRAP_CATALOG = {
  name: 'Armadilhas do Sabotador',
  slug: 'armadilhas-do-sabotador',
  kind: 'habilidades' as const,
  pickable: false,
  requiresArchetype: 'sabotador',
  requiresFeature: TRAP_FEATURE,
  description:
    'Tipos de armadilha que o sabotador aprende (uma Rede e uma outra no 5º nível, mais uma a cada dois níveis de ladino). Uma armadilha aprendida não pode ser trocada nem escolhida duas vezes.',
};

/** Parte o bloco "Tipos de Armadilhas: Armadilha de X: …\n\nArmadilha de Y: …". */
export function parseTraps(block: string) {
  return block
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const m = /^(Armadilha de [^:]+):\s*([\s\S]+)$/.exec(p);
      return m ? { name: m[1].trim(), description: m[2].trim() } : null;
    });
}

/* ------------------------------------------------------------------ *
 * Execução
 * ------------------------------------------------------------------ */

async function main() {
  await connectDB();
  const doc = await ClassModel.findOne({ slug: 'ladrao' });
  if (!doc) throw new Error('Classe "ladrao" não existe.');
  const k = doc as unknown as ICharacterClass;
  k.features = k.features ?? [];
  k.catalogs = k.catalogs ?? [];

  // ---- 1. ruído ------------------------------------------------------
  const tidy = (where: string, f: IClassFeature) => {
    let text = f.description ?? '';
    const before = text;
    text = text.replace(LEADING_COLON, '');
    const m = GLUED_HEADER.exec(text);
    if (m) text = text.replace(GLUED_HEADER, '');
    if (text !== before) {
      f.description = text;
      note(
        `1. ${where} · ${f.name}: ${before !== text && LEADING_COLON.test(before) ? '":" inicial tirado' : ''}${m ? ` "Nível ${m[1]}:" tirado do fim` : ''}.`
      );
    }
  };
  // O split de Evasão (1) precisa do cabeçalho "Nível 3:" ainda no fim da
  // Ação Astuta? Não: ele pertence ao grupo seguinte, e sai do mesmo jeito.
  for (const f of k.features) tidy('classe', f);
  for (const a of k.archetypes ?? []) {
    for (const f of a.features ?? []) tidy(a.name, f);
  }

  // ---- 2. Evasão (1) -------------------------------------------------
  const astuta = byKey(k.features, 'Ação Astuta');
  if (!astuta) throw new Error('"Ação Astuta" não existe.');
  const EV = /\n\s*EVAS[ÃA]O\s*\(1\)\s*:\s*\n/i;
  const hit = EV.exec(astuta.description ?? '');
  if (hit) {
    const text = astuta.description ?? '';
    const head = text.slice(0, hit.index).trimEnd();
    const tail = text
      .slice(hit.index + hit[0].length)
      .replace(GLUED_HEADER, '')
      .trim();
    astuta.description = head;
    const at = k.features.indexOf(astuta);
    k.features.splice(at + 1, 0, {
      name: 'Evasão (1)',
      level: 2,
      description: tail,
      tables: [],
    });
    note('2. "Evasão (1)" separada de "Ação Astuta" (característica própria).');
  } else if (byKey(k.features, 'Evasão (1)')) {
    note('2. "Evasão (1)": já é característica própria.');
  } else {
    throw new Error('Evasão (1) não achada nem colada nem separada.');
  }

  // ---- 3. degraus ----------------------------------------------------
  for (const [from, to] of RENAMES) {
    const f = byKey(k.features, from);
    if (f && featureKey(from) !== featureKey(to)) {
      f.name = to;
      note(`3. "${from}" → "${to}".`);
    } else if (!f && !byKey(k.features, to)) {
      throw new Error(`Nem "${from}" nem "${to}" existem.`);
    }
  }
  const addAfter = (
    anchor: string,
    steps: { name: string; level: number; description: string }[]
  ) => {
    let at = k.features!.indexOf(byKey(k.features, anchor)!);
    for (const s of steps) {
      if (byKey(k.features, s.name)) continue;
      k.features!.splice(++at, 0, { ...s, tables: [] });
      note(`3. Degrau "${s.name}" criado (nível ${s.level}, texto derivado).`);
    }
  };
  addAfter('Sentido de Perigo (+1)', DANGER_STEPS);
  addAfter('Furto Aprimorado (+2)', THEFT_STEPS);

  // ---- 4. a célula cede ---------------------------------------------
  for (const row of k.levels ?? []) {
    const map = CELL_RENAMES[row.level];
    if (!map) continue;
    for (const g of row.grants ?? []) {
      for (const o of g.options) {
        const to = map[o.name];
        if (!to) continue;
        note(`4. Nível ${row.level}: célula "${o.name}" → "${to}".`);
        o.name = to;
      }
    }
    row.features = (row.features ?? []).map((n) => map[n] ?? n);
  }

  // ---- 5. pré-requisito dos talentos --------------------------------
  const names = classNameVariants(k.name, k.aliases);
  for (const t of k.talents ?? []) {
    const m = PREREQ_LINE.exec(t.description ?? '');
    if (!m) continue;
    t.requirement = m[1].trim();
    t.description = (t.description ?? '').replace(PREREQ_LINE, '');
    note(
      `5. Talento "${t.name}": requirement "${t.requirement}" (nível lido: ${talentRequiredLevel(t, names) ?? 'nenhum'}).`
    );
  }

  // ---- 6. armadilhas -------------------------------------------------
  const trapFeat = (k.archetypes ?? [])
    .find((a) => a.slug === 'sabotador')
    ?.features?.find((f) => f.name === TRAP_FEATURE);
  if (!trapFeat) throw new Error(`"${TRAP_FEATURE}" não existe.`);
  const cut = (trapFeat.description ?? '').indexOf(TRAP_MARK);
  let catalog = k.catalogs.find((c) => c.slug === TRAP_CATALOG.slug);
  if (cut >= 0) {
    const block = (trapFeat.description ?? '').slice(cut + TRAP_MARK.length);
    const parsed = parseTraps(block);
    if (parsed.some((p) => !p)) {
      throw new Error('Um tipo de armadilha não casou com "Armadilha de X:".');
    }
    const items = parsed.map((p) => p!);
    catalog = { ...TRAP_CATALOG, items } as IClassCatalog;
    const i = k.catalogs.findIndex((c) => c.slug === TRAP_CATALOG.slug);
    if (i >= 0) k.catalogs[i] = catalog;
    else k.catalogs.push(catalog);
    trapFeat.description =
      (trapFeat.description ?? '').slice(0, cut).trimEnd() +
      '\n\nOs tipos de armadilha estão na lista Armadilhas do Sabotador.';
    note(
      `6. Lista "${TRAP_CATALOG.name}" criada com ${items.length} itens (${items.map((x) => x.name).join(', ')}); texto-ponte na habilidade.`
    );
  } else if (catalog) {
    note(
      `6. Lista "${TRAP_CATALOG.name}": já existe (${catalog.items?.length} itens).`
    );
  } else {
    throw new Error('Tipos de Armadilhas não achados em texto nem em lista.');
  }

  // ---- conferências --------------------------------------------------
  const keys = new Set(k.features.map((f) => featureKey(f.name)));
  const orphans: string[] = [];
  let cells = 0;
  for (const row of k.levels ?? []) {
    for (const g of row.grants ?? []) {
      for (const o of g.options) {
        cells += 1;
        if (archetypePickOf(o.name)) continue;
        if (/\btalentos?\b/.test(featureKey(o.name))) continue;
        if (/^\+\d/.test(o.name.trim())) continue;
        if (!keys.has(featureKey(o.name))) {
          orphans.push(`nv ${row.level}: ${o.name}`);
        }
      }
    }
  }
  note(
    orphans.length
      ? `Conferência: ${orphans.length} célula(s) sem característica (sem texto no fórum): ${orphans.join('; ')}.`
      : 'Conferência: toda célula resolve.'
  );
  if (catalog) {
    note(
      `Conferência: "${catalog.name}" pickable=${catalog.pickable}, cronograma [${describeSchedule(catalog) || 'nenhum'}], só ${catalog.requiresArchetype}.`
    );
  }
  void cells;

  console.log(`== ladrao ${APPLY ? '(APPLY)' : '(dry-run)'} ==`);
  for (const l of out) console.log(`  ${l}`);

  if (APPLY) {
    for (const p of [
      'features',
      'archetypes',
      'levels',
      'talents',
      'catalogs',
    ]) {
      doc.markModified(p);
    }
    await doc.save();
    console.log('\nGravado em `classes` (ladrao).');
  } else {
    console.log('\n(dry-run: nada foi gravado. Rode com --apply para gravar.)');
  }
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
