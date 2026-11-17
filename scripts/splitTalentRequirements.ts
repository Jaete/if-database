/**
 * Tira o pré-requisito que o parser deixou colado num talento de classe e o põe
 * em `requirement`, onde a ficha o lê. Duas formas, uma por origem:
 *
 *   - no NOME: "Interceptar Flecha (requer Arqueiro 4)" (classe arqueiro);
 *   - no COMEÇO DA DESCRIÇÃO: "Pré-requisitos: Dragoon 6\nVocê pode..."
 *     (classe dragoon, 38 dos 51 talentos).
 *
 *   npx tsx scripts/splitTalentRequirements.ts                  # dry-run
 *   npx tsx scripts/splitTalentRequirements.ts --class=arqueiro # uma classe
 *   npx tsx scripts/splitTalentRequirements.ts --apply
 *
 * O tópico do fórum escreve "Interceptar Flecha (requer Arqueiro 4)". A
 * importação guardou isso inteiro como nome e deixou `requirement` vazio, e aí
 * nada trava: a trava de pré-requisito (`lib/talentPrerequisite.ts`) e o corte
 * por nível de classe (`lib/talentRequirement.ts`) leem `requirement`, não o
 * nome. O talento aparecia escolhível em qualquer nível, com o requisito
 * visível só como enfeite no próprio nome.
 *
 * O dragoon fez o mesmo com o cabeçalho "Pré-requisitos: ..." no começo da
 * descrição. Lá o texto inteiro ficou na descrição e `requirement` também ficou
 * vazio. Quando o valor é só um travessão, o talento não tem pré-requisito: o
 * cabeçalho sai da descrição e `requirement` fica sem valor.
 *
 * O asterisco do arqueiro ("Disparo Enredante *") é outra notação do tópico:
 * marca talento que não se combina com outro marcado. Não é pré-requisito, não
 * trava escolha nenhuma (é restrição de uso em combate), então sai do nome e
 * vira uma linha no texto — senão o nome na ficha carregaria um símbolo cuja
 * legenda mora na descrição de outra característica.
 *
 * Idempotente: depois de gravado, o nome não tem mais "(requer ...)" e a
 * descrição não começa mais com o cabeçalho, então uma segunda passada não casa
 * nada. `splitTalent` é a parte pura disso e é o que o teste exercita.
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../lib/db';
import ClassModel from '../db/classes/classes';
import type ICharacterClass from '../db/classes/class.d';

const APPLY = process.argv.includes('--apply');
const ONLY = process.argv
  .find((a) => a.startsWith('--class='))
  ?.slice('--class='.length);

/** "Nome (requer X)", "Nome (Requer: X)", "Nome * (Requer X)". */
const GLUED =
  /^(.*?)\s*(\*)?\s*\(\s*requer(?:ido|e|imento|:)?\s*:?\s*(.+?)\s*\)\s*$/i;

/**
 * "Pré-requisitos: X" / "Pré-requisito: X" no começo da descrição. Tolera
 * acento, caixa e espaço em volta do hífen e do ":". O valor vai só até o fim
 * da linha: no banco o cabeçalho termina em "\n" e o corpo começa na linha de
 * baixo, sem linha em branco entre os dois (conferido na dragoon, 38/38). Por
 * isso o `[^\n]` não pode engolir a linha seguinte.
 */
const HEADER =
  /^[ \t]*pr[eé]-?[ \t]*requisitos?[ \t]*:[ \t]*([^\n]*?)[ \t]*(?:\r?\n|$)/i;

/** Qualquer menção de cabeçalho, para achar o que ficou de fora do padrão. */
const PREREQ_LIKE = /pr[eé]-?[ \t]*requisitos?[ \t]*:/i;

/** Valor que quer dizer "sem pré-requisito". Só o travessão sozinho conta. */
const NO_REQUIREMENT = /^[—–-]$/;

const STAR_NOTE =
  'Combinação: este talento não pode ser combinado com outro talento de arquearia marcado da mesma forma, e só pode ser usado uma vez por rodada.';

export interface ITalentSplitChange {
  classSlug: string;
  origin: 'nome' | 'descrição';
  before: string;
  name: string;
  /** Ausente quando o cabeçalho é travessão: não há pré-requisito. */
  requirement?: string;
  starred: boolean;
}

export interface ITalentSplitResult {
  change?: ITalentSplitChange;
  skipped?: string;
  leftover?: string;
}

export interface ITalentLike {
  name: string;
  requirement?: string;
  description?: string;
}

/** Nome com "(requer X)" colado. `null` se não tiver ou se o nome ficar vazio. */
export function splitGluedName(
  name: string
): { name: string; requirement: string; starred: boolean } | null {
  const m = GLUED.exec(name);
  if (!m) return null;
  const [, rawName, star, requirement] = m;
  const cleanName = rawName.trim();
  if (!cleanName) return null;
  return { name: cleanName, requirement, starred: !!star };
}

/**
 * Cabeçalho no começo da descrição. `rest` é o corpo sem o cabeçalho e sem as
 * linhas em branco que sobrariam no começo. `null` quando não há cabeçalho
 * reconhecível: valor vazio, ou descrição que é só o cabeçalho (nesse caso não
 * apagamos o texto inteiro, e o talento cai em "fora do padrão").
 */
export function splitRequirementHeader(
  description: string
):
  | { kind: 'requirement'; requirement: string; rest: string }
  | { kind: 'none'; rest: string }
  | null {
  const m = HEADER.exec(description);
  if (!m) return null;
  const value = m[1].trim();
  if (!value) return null;
  const rest = description.slice(m[0].length).replace(/^\s+/, '');
  if (!rest) return null;
  if (NO_REQUIREMENT.test(value)) return { kind: 'none', rest };
  return { kind: 'requirement', requirement: value, rest };
}

/**
 * Decide o que fazer com um talento e, se for para mudar, muda o próprio objeto
 * (`name`, `requirement`, `description`). Quem chama decide se grava.
 */
export function splitTalent(
  talent: ITalentLike,
  classSlug: string
): ITalentSplitResult {
  const glued = splitGluedName(talent.name);
  const header = splitRequirementHeader(talent.description ?? '');

  if (!glued && !header) {
    // Cabeçalho que não casou (valor vazio, descrição só com o cabeçalho): não
    // mexe, mas deixa aparecer no relatório para ninguém achar que foi tratado.
    if (PREREQ_LIKE.test(talent.description ?? ''))
      return {
        leftover: `${classSlug}: "${talent.name}" → "${(talent.description ?? '').slice(0, 80)}"`,
      };
    return {};
  }

  // Nome e descrição dizendo coisas diferentes: não sabemos qual vale, então
  // não chutamos. Um travessão na descrição também conta como divergência.
  const headerRequirement =
    header?.kind === 'requirement' ? header.requirement : undefined;
  if (glued && header && glued.requirement !== headerRequirement)
    return {
      skipped: `${classSlug}: "${talent.name}" tem pré-requisito diferente no nome ("${glued.requirement}") e na descrição`,
    };

  const requirement = glued ? glued.requirement : headerRequirement;

  // Já existe `requirement` diferente? É dado curado à mão: não sobrescrever.
  // Travessão não toca em `requirement`, só tira o cabeçalho do texto.
  if (
    requirement &&
    talent.requirement &&
    talent.requirement.trim() !== requirement
  )
    return {
      skipped: `${classSlug}: "${talent.name}" já tem requirement "${talent.requirement}"`,
    };

  const before = talent.name;
  const origin = glued ? 'nome' : 'descrição';
  const starred = !!glued?.starred;

  if (glued) talent.name = glued.name;
  if (requirement) talent.requirement = requirement;
  if (header) talent.description = header.rest;
  if (starred && !(talent.description ?? '').includes(STAR_NOTE)) {
    talent.description = talent.description
      ? `${talent.description}\n\n${STAR_NOTE}`
      : STAR_NOTE;
  }

  return {
    change: {
      classSlug,
      origin,
      before,
      name: talent.name,
      requirement,
      starred,
    },
  };
}

async function main() {
  await connectDB();
  const classes = await ClassModel.find(ONLY ? { slug: ONLY } : {});
  if (ONLY && classes.length === 0)
    throw new Error(`Classe "${ONLY}" não existe.`);

  const changes: ITalentSplitChange[] = [];
  const skipped: string[] = [];
  const leftovers: string[] = [];

  for (const doc of classes) {
    const k = doc as unknown as ICharacterClass;
    let touched = false;
    for (const talent of k.talents ?? []) {
      const r = splitTalent(talent, k.slug);
      if (r.skipped) skipped.push(r.skipped);
      if (r.leftover) leftovers.push(r.leftover);
      if (r.change) {
        changes.push(r.change);
        touched = true;
      }
    }
    if (touched && APPLY) {
      doc.markModified('talents');
      await doc.save();
    }
  }

  if (changes.length === 0) {
    console.log(
      'Nada a mudar: nenhum pré-requisito colado no nome nem no começo da descrição.'
    );
  } else {
    let current = '';
    for (const c of changes) {
      if (c.classSlug !== current) {
        current = c.classSlug;
        console.log(`\n== ${current} ==`);
      }
      console.log(`  "${c.before}"`);
      const parts = [`origem: ${c.origin}`];
      if (c.origin === 'nome') parts.push(`nome: "${c.name}"`);
      parts.push(
        c.requirement
          ? `requirement: "${c.requirement}"`
          : 'travessão = sem pré-requisito'
      );
      if (c.origin === 'descrição')
        parts.push('cabeçalho removido da descrição');
      if (c.starred) parts.push('+ nota de combinação');
      console.log(`    → ${parts.join(' | ')}`);
    }
    const porNome = changes.filter((c) => c.origin === 'nome').length;
    const semRequirement = changes.filter((c) => !c.requirement).length;
    console.log(
      `\nTotal: ${changes.length} talento(s) — ${porNome} pelo nome, ${changes.length - porNome} pela descrição (${semRequirement} sem requirement, por travessão).`
    );
  }
  for (const s of skipped) console.log(`  (pulado) ${s}`);
  if (leftovers.length > 0) {
    console.log('\nFora do padrão (não tratado):');
    for (const l of leftovers) console.log(`  ${l}`);
  }

  console.log(
    APPLY && changes.length > 0
      ? '\n✅ Gravado em `classes`.'
      : '\n(dry-run: nada foi gravado. Rode com --apply para gravar.)'
  );
  await mongoose.disconnect();
}

// Só roda o CLI quando é executado direto; importar as funções puras (teste) não
// pode conectar no banco.
if (require.main === module) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
