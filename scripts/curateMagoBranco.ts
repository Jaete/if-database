/**
 * Curadoria do Mago Branco, só com o que o texto do fórum resolve.
 *
 *   npx tsx scripts/curateMagoBranco.ts            # dry-run (padrão)
 *   npx tsx scripts/curateMagoBranco.ts --apply    # grava (idempotente)
 *
 * O que faz:
 * 1. A célula cede ao nome da característica: "Selo Divinol" → "Selo Divino",
 *    "Poder da Escola" → "Poder de Escola", "Ignorar resistência mágica" →
 *    "Ignorar Resistência a Magia".
 * 2. Apelido "Maga Branca" na classe: os talentos escrevem "Maga Branca 6" e o
 *    motor de trava só lê o nome da classe e os apelidos.
 * 3. Os 36 talentos de classe vinham com o pré-requisito colado no NOME entre
 *    parênteses ("Cura Estimulante (Maga Branca 4)", "(—)", "(sem
 *    pré-requisitos)", "(Requer talento X)"). O nome é limpo e o pré-requisito
 *    vai para `requirement`.
 * 4. Talentos Avançados de Maga Branca (grupo): o cabeçalho do grupo diz "aos
 *    níveis 12 e a cada dois níveis subsequentes", então ganham `level: 12`
 *    (exceto os que já pedem nível maior).
 * 5. "Magia Branca" (lista escondida: 4 aprimoramentos, "máximo de 2 vezes por
 *    opção") vira a lista de escolha "Aprimoramentos de Magia Branca" (níveis
 *    1, 5, 9, 13 e 17, lidos do texto). O parágrafo final sobre Tiro Preciso
 *    fica na característica.
 * 6. Arquétipos: "Punição Iluminada" (Lorde Radiante, escolha 3 de 9 no nível
 *    18) vira a lista de escolha "Punições Iluminadas"; "Magia da Luz" (Lorde
 *    Radiante) e os dois talentos do Linker (Tether Ampliado/Expandido,
 *    estacionados como habilidades sem nível) viram listas consultáveis.
 *
 * NÃO faz (dúbio ou sem fonte, ver relatório): célula "Proficiência Mágica"
 * (sem texto no fórum); repetir um aprimoramento da Magia Branca (a lista não
 * tem máximo por item); nível 20 da Punição Iluminada (o fórum diz "níveis 18
 * e 20" mas só descreve o 18); talentos gerais que faltam; "OU" de célula.
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../lib/db';
import ClassModel from '../db/classes/classes';
import type ICharacterClass from '../db/classes/class.d';
import type {
  IClassCatalog,
  IClassFeature,
  ITalent,
} from '../db/classes/class.d';
import { featureKey } from '../db/l10n/classes';
import { splitInlineList } from '../lib/inlineCatalog';
import { describeSchedule } from '../lib/catalogPicks';
import {
  classNameVariants,
  talentRequiredLevel,
} from '../lib/talentRequirement';

const APPLY = process.argv.includes('--apply');
const out: string[] = [];
const note = (s: string) => out.push(s);

/* ------------------------------------------------------------------ *
 * 1. Células
 * ------------------------------------------------------------------ */

export const CELL_RENAMES: Record<number, Record<string, string>> = {
  7: { 'Selo Divinol': 'Selo Divino' },
  11: { 'Poder da Escola': 'Poder de Escola' },
  16: { 'Ignorar resistência mágica': 'Ignorar Resistência a Magia' },
};

/* ------------------------------------------------------------------ *
 * 3. Pré-requisito colado no nome
 * ------------------------------------------------------------------ */

const GLUED = /^(.*?)\s*\(([^()]*)\)\s*$/;
const NO_REQ = /^(?:[—–-]+|sem\s+pr[eé]-?requisitos?)$/i;

/** "Nome (Prereq)" → { name, requirement? }; sem parênteses, devolve o nome. */
export function splitGluedName(raw: string): {
  name: string;
  requirement?: string;
} {
  const m = GLUED.exec(raw.trim());
  if (!m || !m[1]) return { name: raw.trim() };
  const inner = m[2].trim();
  if (NO_REQ.test(inner)) return { name: m[1].trim() };
  const requirement = inner.replace(/^requer\s*:?\s+/i, '').trim();
  return { name: m[1].trim(), requirement };
}

const ADVANCED_GROUP = 'Talentos Avançados de Maga Branca';
const ADVANCED_LEVEL = 12;

/* ------------------------------------------------------------------ *
 * 5/6. Listas escondidas em habilidades
 * ------------------------------------------------------------------ */

interface IListSpec {
  /** undefined = habilidade de classe. */
  archetype?: string;
  feature: string;
  names: string[];
  /** Parágrafo final que não pertence ao último item (fica na habilidade). */
  tailMark?: string;
  catalog: Omit<IClassCatalog, 'items'>;
  bridge: string;
}

const SPECS: IListSpec[] = [
  {
    feature: 'Magia Branca',
    names: [
      'Maestria Curativa',
      'Cura Aumentada',
      'Maestria Mágica',
      'Penetração Mágica',
    ],
    tailMark: 'Magos brancos são considerados',
    catalog: {
      name: 'Aprimoramentos de Magia Branca',
      slug: 'aprimoramentos-de-magia-branca',
      kind: 'habilidades',
      pickable: true,
      pickLevels: [1, 5, 9, 13, 17],
      description:
        'No 1º nível e a cada quatro níveis de mago branco posteriormente, o mago branco aumenta seu poder com magias de 1º círculo ou superiores, escolhendo da lista abaixo (com um máximo de 2 vezes por opção). Vale só para as magias que ele conjura como mago branco.',
    },
    bridge:
      'As opções estão na lista Aprimoramentos de Magia Branca, escolhidas na subida de nível.',
  },
  {
    archetype: 'lorde-radiante',
    feature: 'Punição Iluminada',
    names: [
      'Comando Sagrado',
      'Lança de Luz',
      'Punição Inevitável',
      'Espada Celestial',
      'Ordo Sanctus',
      'Punição Dupla',
      'Pecado Original',
      'Chuva de Luz',
      'Carnificina Sagrada',
    ],
    catalog: {
      name: 'Punições Iluminadas',
      slug: 'punicoes-iluminadas',
      kind: 'habilidades',
      pickable: true,
      pickLevels: [18],
      picksPerLevel: 3,
      requiresArchetype: 'lorde-radiante',
      requiresFeature: 'Punição Iluminada',
      description:
        'No 18º nível, o lorde radiante pode escolher 3 das opções abaixo para aprimorar a Mão do Castigo. O fórum cita também o 20º nível, mas não descreve o que ele concede.',
    },
    bridge: 'As opções estão na lista Punições Iluminadas.',
  },
  {
    archetype: 'lorde-radiante',
    feature: 'Magia da Luz',
    names: ['Sagrado Aumentado', 'Mestre da Luz'],
    tailMark: 'Essa habilidade modifica magia branca',
    catalog: {
      name: 'Magia da Luz',
      slug: 'magia-da-luz',
      kind: 'habilidades',
      pickable: false,
      requiresArchetype: 'lorde-radiante',
      requiresFeature: 'Magia da Luz',
      description:
        'No 1º, 5º, 9º, 13º e 17º nível, o lorde radiante pode escolher da lista abaixo, ou da lista de magias brancas (com um máximo de 2 por opção), no lugar do aprimoramento de Magia Branca. Consultável: a escolha vale no lugar da lista Aprimoramentos de Magia Branca.',
    },
    bridge: 'As opções estão na lista Magia da Luz.',
  },
];

/** Os dois talentos do Linker, estacionados como habilidades sem nível. */
const LINKER = {
  archetype: 'linker',
  mother: 'Talentos de Mago',
  names: ['Tether Ampliado', 'Tether Expandido'],
  catalog: {
    name: 'Talentos do Linker',
    slug: 'talentos-do-linker',
    kind: 'habilidades' as const,
    pickable: false,
    requiresArchetype: 'linker',
    requiresFeature: 'Talentos de Mago',
    description:
      'Além dos talentos normais de mago, o Linker pode escolher talentos específicos que ampliam sua conexão com os aliados. O fórum dá dois exemplos.',
  },
  bridge: 'Os talentos do Linker estão na lista Talentos do Linker.',
};

const withDot = (s: string) => s.trimEnd().replace(/:\s*$/, '.');

/* ------------------------------------------------------------------ *
 * Execução
 * ------------------------------------------------------------------ */

async function main() {
  await connectDB();
  const doc = await ClassModel.findOne({ slug: 'mago-branco' });
  if (!doc) throw new Error('Classe "mago-branco" não existe.');
  const k = doc as unknown as ICharacterClass;
  k.features = k.features ?? [];
  k.catalogs = k.catalogs ?? [];
  k.talents = k.talents ?? [];

  // 1. células ---------------------------------------------------------
  for (const row of k.levels ?? []) {
    const map = CELL_RENAMES[row.level];
    if (!map) continue;
    for (const g of row.grants ?? []) {
      for (const o of g.options) {
        const to = map[o.name];
        if (!to) continue;
        note(`1. Nível ${row.level}: célula "${o.name}" → "${to}".`);
        o.name = to;
      }
    }
    row.features = (row.features ?? []).map((n) => map[n] ?? n);
  }

  // 2. apelido ---------------------------------------------------------
  k.aliases = k.aliases ?? [];
  if (!k.aliases.includes('Maga Branca')) {
    k.aliases.push('Maga Branca');
    note('2. Apelido "Maga Branca" adicionado à classe.');
  }
  const names = classNameVariants(k.name, k.aliases);

  // 3 e 4. talentos ----------------------------------------------------
  for (const t of k.talents as ITalent[]) {
    const { name, requirement } = splitGluedName(t.name);
    if (name !== t.name) {
      const before = t.name;
      t.name = name;
      if (requirement && !t.requirement) t.requirement = requirement;
      note(
        `3. "${before}" → "${name}"${requirement ? ` · requirement "${requirement}"` : ' · sem requisito'}.`
      );
    }
    if (t.group === ADVANCED_GROUP && !t.level) {
      const read = talentRequiredLevel(t, names);
      if (read < ADVANCED_LEVEL) {
        t.level = ADVANCED_LEVEL;
        note(`4. "${t.name}": level ${ADVANCED_LEVEL} (avançado).`);
      }
    }
  }

  // 5 e 6. listas escondidas ------------------------------------------
  const holder = (spec: { archetype?: string; feature?: string }, n: string) =>
    spec.archetype
      ? k.archetypes
          ?.find((a) => a.slug === spec.archetype)
          ?.features?.find((f) => featureKey(f.name) === featureKey(n))
      : k.features!.find((f) => featureKey(f.name) === featureKey(n));
  const putCatalog = (c: IClassCatalog) => {
    const i = k.catalogs!.findIndex((x) => x.slug === c.slug);
    if (i >= 0) k.catalogs![i] = c;
    else k.catalogs!.push(c);
  };

  for (const spec of SPECS) {
    const f = holder(spec, spec.feature);
    if (!f) throw new Error(`Habilidade "${spec.feature}" não existe.`);
    const text = f.description ?? '';
    if (text.includes(spec.bridge)) {
      note(`5. "${spec.feature}": já é texto-ponte.`);
      continue;
    }
    const split = splitInlineList(text, spec.names);
    if (split.missing.length > 0) {
      throw new Error(
        `"${spec.feature}": itens não achados no texto: ${split.missing.join(', ')}.`
      );
    }
    let tail = '';
    const items = split.items.map((it) => {
      if (spec.tailMark) {
        const at = it.description.indexOf(spec.tailMark);
        if (at >= 0) {
          tail = it.description.slice(at).trim();
          return { ...it, description: it.description.slice(0, at).trim() };
        }
      }
      return it;
    });
    putCatalog({ ...spec.catalog, items } as IClassCatalog);
    f.description =
      `${withDot(split.intro)}\n\n${spec.bridge}` + (tail ? `\n\n${tail}` : '');
    note(
      `5. "${spec.feature}": lista "${spec.catalog.name}" com ${items.length} itens (${items.map((i) => i.name).join(', ')}); texto-ponte${tail ? ' + parágrafo final mantido' : ''}.`
    );
  }

  // Linker: habilidades sem nível → lista consultável.
  const linker = k.archetypes?.find((a) => a.slug === LINKER.archetype);
  if (!linker) throw new Error('Arquétipo linker não existe.');
  const parked = (linker.features ?? []).filter((f) =>
    LINKER.names.some((n) => featureKey(n) === featureKey(f.name))
  );
  if (parked.length > 0) {
    if (parked.length !== LINKER.names.length) {
      throw new Error('Os dois talentos do Linker não estão ambos presentes.');
    }
    putCatalog({
      ...LINKER.catalog,
      items: parked.map((f) => ({
        name: f.name,
        description: f.description ?? '',
      })),
    } as IClassCatalog);
    linker.features = (linker.features ?? []).filter(
      (f) => !parked.includes(f)
    );
    const mother = holder(LINKER, LINKER.mother);
    if (mother) {
      mother.description = `${withDot(mother.description ?? '')}\n\n${LINKER.bridge}`;
    }
    note(
      `6. Linker: ${parked.map((f) => f.name).join(' e ')} saem das habilidades (sem nível) e viram a lista "${LINKER.catalog.name}".`
    );
  } else {
    note('6. Linker: lista "Talentos do Linker" já existe.');
  }

  // conferências -------------------------------------------------------
  const keys = new Set(
    (k.features as IClassFeature[]).map((f) => featureKey(f.name))
  );
  const orphans: string[] = [];
  for (const row of k.levels ?? []) {
    for (const g of row.grants ?? []) {
      for (const o of g.options) {
        const key = featureKey(o.name);
        if (/talent/.test(key) || /^\+\d/.test(o.name.trim())) continue;
        if (/arquetipo/.test(key)) continue;
        if (!keys.has(key)) orphans.push(`nv ${row.level}: ${o.name}`);
      }
    }
  }
  note(
    orphans.length
      ? `Conferência: ${orphans.length} célula(s) sem característica: ${orphans.join('; ')}.`
      : 'Conferência: toda célula resolve.'
  );
  for (const c of k.catalogs) {
    note(
      `Conferência: lista "${c.name}" — ${c.items?.length ?? 0} itens, pickable=${c.pickable}, cronograma [${describeSchedule(c) || 'nenhum'}]${c.requiresArchetype ? `, só ${c.requiresArchetype}` : ''}${c.requiresFeature ? `, requer "${c.requiresFeature}"` : ''}.`
    );
  }
  const lv = (k.talents as ITalent[])
    .map((t) => `${t.name}=${talentRequiredLevel(t, names) || '-'}`)
    .join('; ');
  note(`Conferência: nível lido por talento: ${lv}.`);

  console.log(`== mago-branco ${APPLY ? '(APPLY)' : '(dry-run)'} ==`);
  for (const l of out) console.log(`  ${l}`);

  if (APPLY) {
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
    console.log('\nGravado em `classes` (mago-branco).');
  } else {
    console.log('\n(dry-run: nada foi gravado. Rode com --apply para gravar.)');
  }
  await mongoose.disconnect();
}

// Só roda ao ser chamado direto, para o teste importar as funções puras.
if (process.argv[1]?.endsWith('curateMagoBranco.ts')) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
