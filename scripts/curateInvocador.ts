/**
 * Curadoria do Invocador, só com o que o texto do fórum resolve.
 *
 *   npx tsx scripts/curateInvocador.ts            # dry-run (padrão)
 *   npx tsx scripts/curateInvocador.ts --apply    # grava (idempotente)
 *
 * O que faz:
 * 1. A célula cede ao nome da característica: "Encanto do invocadour" →
 *    "Encanto do Invocador" (o texto traz a característica sob o nome certo).
 * 2. Avatar (1º nível): a característica manda escolher um entre 19 avatares
 *    ("Alexander, Anima, … ou Yojimbo"); vira `choice` com a lista fechada, o
 *    que abre o passo na criação da ficha.
 * 3. Talentos de Invocação (3º nível e a cada dois subsequentes): a classe não
 *    tinha lista de talentos, então as vagas nunca abriam e a lista inteira
 *    estava solta em `contentBlocks` (24 blocos). Cada bloco vira um talento de
 *    classe; as linhas "Nome (Requer X)" coladas dentro de um bloco são talentos
 *    à parte, com o requisito em `requirement`. O "*" do fórum vira
 *    `affectsSpellcasting`.
 *
 * O QUE NÃO FAZ (dúbio ou sem fonte no fórum, ver relatório):
 * - Táticas de Invocação ("feitos de trabalho em equipe que conhece"): sem lista.
 * - Invocação Aprimorada / Invocação Superior: talento/feito que o texto cita e
 *   que não existe com esse nome.
 * - As habilidades de cada avatar (blocos soltos dos posts 3 a 5): ficam como
 *   estão.
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../lib/db';
import ClassModel from '../db/classes/classes';
import type ICharacterClass from '../db/classes/class.d';
import type { IClassFeatureChoice, ITalent } from '../db/classes/class.d';
import { featureKey } from '../db/l10n/classes';
import { isStackableTalent } from '../lib/stackableTalent';
import { talentScheduleOf } from '../services/talentSlots';

const APPLY = process.argv.includes('--apply');
const out: string[] = [];
const note = (s: string) => out.push(s);

/** Célula da tabela → o nome da característica a que ela se refere. */
export const CELL_FIXES: Record<number, Record<string, string>> = {
  15: { 'Encanto do invocadour': 'Encanto do Invocador' },
};

const AVATARS = [
  'Alexander',
  'Anima',
  'Bahamut',
  'Bismarck',
  'Carbuncle',
  'Diabolos',
  'Fenrir',
  'Garuda',
  'Ifrit',
  'Ixion',
  'Leviathan',
  'Odin',
  'Phoenix',
  'Ramuh',
  'Shiva',
  'Siren',
  'Titan',
  'Valefor',
  'Yojimbo',
];

export const FEATURE_CHOICES: Record<string, IClassFeatureChoice> = {
  Avatar: { label: 'Avatar', options: AVATARS },
};

/** Os blocos soltos (post 2, spoiler 2) que são a lista de Talentos de Invocação. */
export const TALENT_BLOCKS = [
  'Foco no Avatar',
  'Magia do Avatar',
  'Concentrar',
  'Destruição Criativa',
  'Magia Deslumbrante',
  'Vínculos Resilientes',
  'Magia Estendida',
  'Habilidade do Avatar Focada',
  'Alcance do Avatar Aumentado',
  'Ação Independente',
  'Magia de Alcance',
  'Magia Silenciosa',
  'Conhecimento Mágico',
  'Restrição Mágica',
  'Magia Imóvel',
  'Treinamento do Invocador',
  'Invocação Rápida',
  'Invocação Tática',
  'Recarga Energética',
  'Limit Break Aprimorado',
  'Magia Acelerada',
  'Diligência Mágica',
  'Foco em Invocação',
  'Conjuração Dupla',
];

/** Frases do próprio texto que mandam repetir o talento e que o detector não lê. */
const STACKABLE_BY_TEXT = new Set([
  'Habilidade do Avatar Focada', // "Cada vez que este talento é selecionado"
  'Aprimoramento Flexível', // "Escolher este talento novamente permite"
]);

/** "Nome (Requer X)" sozinho numa linha: um talento colado dentro do bloco. */
const SUB_HEADER = /^(.+?)\s*(\*)?\s*\(\s*requer\s+(.+?)\s*\)\s*$/i;

interface IParsed {
  name: string;
  requirement?: string;
  starred: boolean;
  description: string;
}

/** Quebra um bloco no talento principal e nos "Nome (Requer X)" que ele carrega. */
export function parseBlock(title: string, content: string): IParsed[] {
  const parts: IParsed[] = [];
  let current: IParsed = { name: title, starred: false, description: '' };
  const buf: string[] = [];
  const flush = () => {
    current.description = buf.join('\n').trim();
    buf.length = 0;
    parts.push(current);
  };
  for (const line of content.split('\n')) {
    const m = SUB_HEADER.exec(line.trim());
    if (m) {
      flush();
      current = {
        name: m[1].trim(),
        requirement: m[3].trim().replace(/^o\s+(?=feito|talento)/i, ''),
        starred: m[2] === '*',
        description: '',
      };
      continue;
    }
    buf.push(line);
  }
  flush();
  return parts;
}

/** Forma comparável: o Mongoose acrescenta `[]` vazios e `_id`, e reordena. */
function norm(value: unknown): string {
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') {
      return Object.fromEntries(
        Object.entries(v as Record<string, unknown>)
          .filter(
            ([key, x]) =>
              key !== '_id' &&
              x !== undefined &&
              !(Array.isArray(x) && x.length === 0)
          )
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([key, x]) => [key, walk(x)])
      );
    }
    return v;
  };
  return JSON.stringify(walk(JSON.parse(JSON.stringify(value))));
}

async function main() {
  await connectDB();
  const doc = await ClassModel.findOne({ slug: 'invocador' });
  if (!doc) throw new Error('Classe "invocador" não existe.');
  const k = doc as unknown as ICharacterClass;
  k.features = k.features ?? [];
  k.talents = k.talents ?? [];
  k.contentBlocks = k.contentBlocks ?? [];
  let dirty = false;
  const touched = new Set<string>();

  // 1. Células.
  for (const row of k.levels ?? []) {
    const map = CELL_FIXES[row.level];
    if (!map) continue;
    for (const g of row.grants ?? []) {
      for (const o of g.options) {
        const to = map[o.name];
        if (!to) continue;
        note(`1. Nível ${row.level}: célula "${o.name}" → "${to}".`);
        o.name = to;
        dirty = true;
        touched.add('levels');
      }
    }
    const before = row.features ?? [];
    const after = before.map((n) => map[n] ?? n);
    if (norm(before) !== norm(after)) {
      row.features = after;
      dirty = true;
      touched.add('levels');
    }
  }

  // 2. Escolhas que não são talento.
  for (const [name, choice] of Object.entries(FEATURE_CHOICES)) {
    const feature = k.features.find((f) => f.name === name);
    if (!feature) throw new Error(`Característica "${name}" não encontrada.`);
    if (norm(feature.choice ?? null) !== norm(choice)) {
      feature.choice = choice;
      dirty = true;
      touched.add('features');
      note(
        `2. "${name}": escolha "${choice.label}" com ${choice.options?.length} opções.`
      );
    } else {
      note(`2. "${name}": escolha já gravada.`);
    }
  }

  // 3. Talentos de Invocação.
  {
    const blocks = k.contentBlocks.filter(
      (b) =>
        TALENT_BLOCKS.includes(b.title ?? '') &&
        (b.sourceHint ?? '').startsWith('post 2')
    );
    if (blocks.length === 0) {
      note('3. Talentos de Invocação: blocos já foram movidos.');
    } else {
      if (blocks.length !== TALENT_BLOCKS.length) {
        throw new Error(
          `Esperava ${TALENT_BLOCKS.length} blocos de talento, achei ${blocks.length}.`
        );
      }
      const have = new Set(k.talents.map((t) => featureKey(t.name)));
      let added = 0;
      for (const title of TALENT_BLOCKS) {
        const block = blocks.find((b) => b.title === title)!;
        for (const p of parseBlock(title, block.content ?? '')) {
          if (have.has(featureKey(p.name))) continue;
          const t: ITalent = {
            name: p.name,
            description: p.description,
            ...(p.requirement ? { requirement: p.requirement } : {}),
            ...(p.starred ? { affectsSpellcasting: true } : {}),
            ...(STACKABLE_BY_TEXT.has(p.name) ? { stackable: true } : {}),
          };
          k.talents.push(t);
          have.add(featureKey(p.name));
          added++;
          note(
            `3. + "${p.name}"${p.requirement ? ` [requer: ${p.requirement}]` : ''}${p.starred ? ' [*]' : ''}${t.stackable || isStackableTalent(p.description) ? ' [repete]' : ''}.`
          );
        }
      }
      k.contentBlocks = k.contentBlocks.filter((b) => !blocks.includes(b));
      note(
        `3. ${added} talentos criados; ${blocks.length} blocos soltos removidos de contentBlocks.`
      );
      dirty = true;
      touched.add('talents').add('contentBlocks');
    }
  }

  // Conferência: toda célula resolve numa característica?
  const keys = new Set(k.features.map((f) => featureKey(f.name)));
  const orphans: string[] = [];
  for (const row of k.levels ?? []) {
    for (const g of row.grants ?? []) {
      for (const o of g.options) {
        const key = featureKey(o.name);
        if (/\btalentos?\b/.test(key) || /^\+\d/.test(o.name.trim())) continue;
        if (/arquetipo/.test(key)) continue;
        if (!keys.has(key)) orphans.push(`nv ${row.level}: ${o.name}`);
      }
    }
  }
  note(
    orphans.length
      ? `Conferência: células órfãs: ${orphans.join('; ')}.`
      : 'Conferência: toda célula resolve.'
  );
  const schedule = talentScheduleOf(k);
  note(
    `Conferência: vagas de talento da classe [${schedule.classOnly.join(', ')}] (fonte: ${schedule.source}); gerais [${schedule.general.join(', ')}].`
  );

  console.log(`== invocador ${APPLY ? '(APPLY)' : '(dry-run)'} ==`);
  for (const l of out) console.log(`  ${l}`);
  console.log(dirty ? '\nHá mudanças.' : '\nNada a mudar: já está curada.');

  if (APPLY && dirty) {
    for (const p of touched) doc.markModified(p);
    await doc.save();
    console.log('Gravado em `classes` (invocador).');
  } else if (!APPLY) {
    console.log('(dry-run: nada foi gravado. Rode com --apply para gravar.)');
  }
  await mongoose.disconnect();
}

// Só roda ao ser chamado direto.
if (process.argv[1]?.endsWith('curateInvocador.ts')) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
