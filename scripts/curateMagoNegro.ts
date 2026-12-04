/**
 * Curadoria do Mago Negro, só com o que o texto do fórum resolve.
 *
 *   npx tsx scripts/curateMagoNegro.ts            # dry-run (padrão)
 *   npx tsx scripts/curateMagoNegro.ts --apply    # grava (idempotente)
 *
 * O que faz:
 * 1. "Magia Negra" (nível 1 e a cada quatro níveis: 1, 5, 9, 13, 17; "duas
 *    melhorias da lista") vira a lista de escolha "Melhorias de Magia Negra",
 *    2 por vez.
 * 2. "Poder da Escola" (nível 11) manda escolher uma escola de magia (e, se for
 *    a Elemental, uma subescola): escolha de texto livre, o fórum não lista as
 *    escolas.
 * 3. Os 37 talentos vinham com o pré-requisito colado no NOME entre
 *    parênteses ("Bênção Elemental (Mago Negro 6)", "(—)", "Magia
 *    Emboscada(—)"). O nome é limpo e o pré-requisito vai para `requirement`.
 * 3b. Magia de Fé (3º círculo), Magia de Meteoro (4º) e Familiar (conjurador
 *    de nível 2) ganham `level` 5, 7 e 2, lidos da tabela.
 * 4. "Talentos de Aperfeiçoamento Mágico" não é talento: é o parágrafo que
 *    abre a lista dos talentos com asterisco. Sai da lista de talentos e o
 *    texto fica num bloco de conteúdo da classe.
 * 5. "Cajado Similar à Vara" estava colado no fim da descrição de "Diligência
 *    Arcana" (o importador não o separou): vira talento próprio, com o
 *    pré-requisito "Talento Criar Cajado" que o texto traz.
 *
 * NÃO faz (dúbio ou sem fonte, ver relatório): Nova Arcana (escolher uma magia
 * do repertório: não há passo de magia na ficha); repetir a mesma melhoria da
 * Magia Negra (a lista não tem máximo por item); quais talentos levam o
 * asterisco do Aperfeiçoamento Mágico (a marca se perdeu na importação);
 * "substitui ..." dos arquétipos (só texto); talentos que não existem.
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../lib/db';
import ClassModel from '../db/classes/classes';
import type ICharacterClass from '../db/classes/class.d';
import type {
  IClassCatalog,
  IClassFeatureChoice,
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

/* ------------------------------------------------------------------ *
 * 1. Magia Negra
 * ------------------------------------------------------------------ */

const MAGIA_NEGRA = {
  feature: 'Magia Negra',
  names: [
    'Maestria Elemental',
    'Dano Aumentado',
    'Maestria em Magia',
    'Penetração Mágica',
  ],
  catalog: {
    name: 'Melhorias de Magia Negra',
    slug: 'melhorias-de-magia-negra',
    kind: 'habilidades' as const,
    pickable: true,
    pickLevels: [1, 5, 9, 13, 17],
    picksPerLevel: 2,
    description:
      'No 1º nível e a cada quatro níveis de mago negro posteriormente, o mago negro aprimora seu poder com magias de 1º nível ou superiores, escolhendo duas melhorias da lista abaixo (máximo de 2 por nível em que a habilidade é adquirida). Vale só para as magias que ele conjura como mago negro.',
  } satisfies Omit<IClassCatalog, 'items'>,
  bridge:
    'As melhorias estão na lista Melhorias de Magia Negra, escolhidas na subida de nível.',
};

const withDot = (s: string) => s.trimEnd().replace(/:\s*$/, '.');

/* ------------------------------------------------------------------ *
 * 2. Escolhas que não são talento
 * ------------------------------------------------------------------ */

export const FEATURE_CHOICES: Record<string, IClassFeatureChoice> = {
  'Poder da Escola': { label: 'Escola de magia', freeText: true },
};

/* ------------------------------------------------------------------ *
 * 4 e 5. Talentos
 * ------------------------------------------------------------------ */

/**
 * Pré-requisitos escritos como círculo de magia ou nível de conjurador que o
 * motor de trava não lê: o nível de classe vem da tabela (3º círculo no 5º
 * nível, 4º no 7º; conjurador de nível 2 = mago negro 2).
 */
export const TALENT_LEVELS: Record<string, number> = {
  'Magia de Fé': 5,
  'Magia de Meteoro': 7,
  Familiar: 2,
};

const HEADER = 'Talentos de Aperfeiçoamento Mágico';
const STUCK = {
  host: 'Diligência Arcana',
  name: 'Cajado Similar à Vara',
  requirement: 'Talento Criar Cajado',
};

async function main() {
  await connectDB();
  const doc = await ClassModel.findOne({ slug: 'mago-negro' });
  if (!doc) throw new Error('Classe "mago-negro" não existe.');
  const k = doc as unknown as ICharacterClass;
  k.features = k.features ?? [];
  k.catalogs = k.catalogs ?? [];
  k.talents = k.talents ?? [];
  const names = classNameVariants(k.name, k.aliases ?? []);

  // 1. Magia Negra ------------------------------------------------------
  {
    const f = k.features.find(
      (x) => featureKey(x.name) === featureKey(MAGIA_NEGRA.feature)
    );
    if (!f) throw new Error('Habilidade "Magia Negra" não existe.');
    const text = f.description ?? '';
    if (text.includes(MAGIA_NEGRA.bridge)) {
      note('1. "Magia Negra": já é texto-ponte.');
    } else {
      const split = splitInlineList(text, MAGIA_NEGRA.names);
      if (split.missing.length > 0) {
        throw new Error(
          `"Magia Negra": itens não achados: ${split.missing.join(', ')}.`
        );
      }
      const items = split.items.map((i) => ({
        name: i.name,
        description: i.description,
      }));
      const c = { ...MAGIA_NEGRA.catalog, items } as IClassCatalog;
      const i = k.catalogs.findIndex((x) => x.slug === c.slug);
      if (i >= 0) k.catalogs[i] = c;
      else k.catalogs.push(c);
      f.description = `${withDot(split.intro)}\n\n${MAGIA_NEGRA.bridge}`;
      note(
        `1. "Magia Negra": lista "${c.name}" com ${items.length} itens (${items.map((x) => x.name).join(', ')}), 2 por vez; texto-ponte.`
      );
    }
  }

  // 2. Escolhas ---------------------------------------------------------
  for (const [name, choice] of Object.entries(FEATURE_CHOICES)) {
    const f = k.features.find((x) => x.name === name);
    if (!f) throw new Error(`Habilidade "${name}" não encontrada.`);
    if (
      f.choice?.label !== choice.label ||
      Boolean(f.choice?.freeText) !== Boolean(choice.freeText)
    ) {
      f.choice = choice;
      note(`2. "${name}": escolha "${choice.label}" (texto livre).`);
    }
  }

  // 3. nomes de talento -------------------------------------------------
  for (const t of k.talents as ITalent[]) {
    const { name, requirement } = splitGluedName(t.name);
    if (name === t.name) continue;
    const before = t.name;
    t.name = name;
    if (requirement && !t.requirement) t.requirement = requirement;
    note(
      `3. "${before}" → "${name}"${requirement ? ` · requirement "${requirement}"` : ' · sem requisito'}.`
    );
  }

  for (const t of k.talents as ITalent[]) {
    const level = TALENT_LEVELS[t.name];
    if (level && t.level !== level) {
      t.level = level;
      note(`3. "${t.name}": level ${level} (pelo requisito e pela tabela).`);
    }
  }

  // 4. cabeçalho que não é talento --------------------------------------
  {
    const i = (k.talents as ITalent[]).findIndex((t) => t.name === HEADER);
    if (i >= 0) {
      const [header] = (k.talents as ITalent[]).splice(i, 1);
      k.contentBlocks = k.contentBlocks ?? [];
      if (!k.contentBlocks.some((b) => b.title === HEADER)) {
        k.contentBlocks.push({
          kind: 'unknown',
          title: HEADER,
          content: (header.description ?? '').replace(/\)\.\*$/, ').'),
          tables: [],
        } as (typeof k.contentBlocks)[number]);
      }
      note(
        `4. "${HEADER}" sai da lista de talentos (é o parágrafo do grupo) e vira bloco de conteúdo.`
      );
    } else {
      note(`4. "${HEADER}": já não é talento.`);
    }
  }

  // 5. Cajado Similar à Vara --------------------------------------------
  {
    const talents = k.talents as ITalent[];
    const host = talents.find((t) => t.name === STUCK.host);
    if (!host) throw new Error(`Talento "${STUCK.host}" não existe.`);
    const at = (host.description ?? '').indexOf(STUCK.name);
    if (at >= 0) {
      const tail = (host.description ?? '').slice(at);
      const body = tail
        .replace(STUCK.name, '')
        .replace(/^\s*Pré-requisitos?:[^\n]*\n/i, '')
        .trim();
      host.description = (host.description ?? '').slice(0, at).trim();
      if (!talents.some((t) => t.name === STUCK.name)) {
        talents.splice(talents.indexOf(host) + 1, 0, {
          name: STUCK.name,
          requirement: STUCK.requirement,
          description: body,
          tables: [],
        } as ITalent);
      }
      note(
        `5. "${STUCK.name}" separado do fim de "${STUCK.host}" (requirement "${STUCK.requirement}").`
      );
    } else {
      note(`5. "${STUCK.name}": já está separado.`);
    }
  }

  // conferências --------------------------------------------------------
  const keys = new Set(k.features.map((f) => featureKey(f.name)));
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
      `Conferência: lista "${c.name}" — ${c.items?.length ?? 0} itens, pickable=${c.pickable ?? false}, cronograma [${describeSchedule(c) || 'nenhum'}].`
    );
  }
  note(
    `Conferência: nível lido por talento: ${(k.talents as ITalent[])
      .map((t) => `${t.name}=${talentRequiredLevel(t, names) || '-'}`)
      .join('; ')}.`
  );

  console.log(`== mago-negro ${APPLY ? '(APPLY)' : '(dry-run)'} ==`);
  for (const l of out) console.log(`  ${l}`);

  if (APPLY) {
    for (const p of [
      'features',
      'levels',
      'talents',
      'catalogs',
      'contentBlocks',
    ]) {
      doc.markModified(p);
    }
    await doc.save();
    console.log('\nGravado em `classes` (mago-negro).');
  } else {
    console.log('\n(dry-run: nada foi gravado. Rode com --apply para gravar.)');
  }
  await mongoose.disconnect();
}

// Só roda ao ser chamado direto, para o teste importar as funções puras.
if (process.argv[1]?.endsWith('curateMagoNegro.ts')) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
