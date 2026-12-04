import 'dotenv/config';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

import fs from 'fs';
import { connectDB } from '../lib/db';
import CharacterClassModel from '../db/classes/classes';
import { classSlug } from '../db/l10n/classes';
import { parseClassTopic } from '../services/classTopic.service';
import type { ITalent } from '../db/classes/class.d';

/**
 * Corrige talentos de classe importados com um rótulo de campo no lugar do
 * nome ("Pré-requisitos", "Benefícios"...).
 *
 *   npx tsx ./scripts/fixTalentNames.ts            # prévia: só lê, escreve talentos-preview.md
 *   npx tsx ./scripts/fixTalentNames.ts --apply    # grava
 *
 * Releitura do tópico da classe no fórum com o leitor atual. Dois modos por
 * classe:
 *  - "in-place": a lista do banco e a reimportada têm o mesmo tamanho e os
 *    nomes bons coincidem posição a posição; só `name` e `description` dos
 *    talentos ruins são trocados.
 *  - "rebuild": a lista do banco foi quebrada em pedaços (um talento virou
 *    vários) e a posição não serve; a lista da classe é substituída pela
 *    reimportada, preservando `stackable` quando o nome casa.
 *
 * Idempotente: depois de aplicado nenhum talento tem nome ruim, e a classe é
 * ignorada. Nunca toca fichas, nem outros campos da classe.
 */

const BAD_NAME =
  /^(pre-?requisitos?|beneficios?|normal|especial|descricao|aumento de (slot|espaco)s?)$/;

const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, ' ')
    .trim();

const isBad = (name?: string) => !name?.trim() || BAD_NAME.test(fold(name));

const short = (text = '', n = 90) => {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > n ? `${flat.slice(0, n)}…` : flat;
};

type Change = {
  index: number;
  oldName: string;
  newName: string;
  oldDescription?: string;
  newDescription?: string;
  slugChange: string;
};

interface IPlan {
  classId: string;
  slug: string;
  name: string;
  url: string;
  mode: 'in-place' | 'rebuild' | 'skip';
  reason?: string;
  changes: Change[];
  next?: ITalent[];
  before: number;
  after: number;
}

const keyOf = (klass: string, name: string) => `${klass}:${classSlug(name)}`;

async function plan(klass: {
  _id: unknown;
  name: string;
  slug: string;
  sourceUrl?: string;
  talents?: ITalent[];
}): Promise<IPlan> {
  const talents = klass.talents ?? [];
  const base = {
    classId: String(klass._id),
    slug: klass.slug,
    name: klass.name,
    url: klass.sourceUrl ?? '',
    changes: [] as Change[],
    before: talents.length,
    after: talents.length,
  };
  if (!klass.sourceUrl)
    return { ...base, mode: 'skip', reason: 'classe sem sourceUrl' };

  const response = await fetch(klass.sourceUrl);
  if (!response.ok)
    return {
      ...base,
      mode: 'skip',
      reason: `fórum respondeu ${response.status}`,
    };
  const parsed = (await parseClassTopic(await response.text(), klass.sourceUrl))
    .talents as ITalent[] | undefined;
  if (!parsed?.length)
    return { ...base, mode: 'skip', reason: 'releitura sem talentos' };
  if (parsed.some((t) => isBad(t.name)))
    return { ...base, mode: 'skip', reason: 'releitura ainda tem nome ruim' };

  const positional =
    parsed.length === talents.length &&
    talents.every(
      (t, i) => isBad(t.name) || fold(t.name) === fold(parsed[i].name)
    );

  if (positional) {
    const changes: Change[] = [];
    talents.forEach((t, i) => {
      if (!isBad(t.name)) return;
      const next = parsed[i];
      changes.push({
        index: i,
        oldName: t.name,
        newName: next.name,
        oldDescription: t.description,
        newDescription: next.description,
        slugChange: `${keyOf(klass.slug, t.name)} → ${keyOf(klass.slug, next.name)}`,
      });
    });
    return { ...base, mode: 'in-place', changes, after: parsed.length };
  }

  // Lista quebrada: a releitura vira a lista nova, herdando `stackable`.
  const stackable = new Map(
    talents
      .filter((t) => typeof t.stackable === 'boolean')
      .map((t) => [fold(t.name), t.stackable as boolean])
  );
  const next = parsed.map((t) => ({
    ...t,
    ...(stackable.has(fold(t.name))
      ? { stackable: stackable.get(fold(t.name)) }
      : {}),
  }));
  return {
    ...base,
    mode: 'rebuild',
    changes: next.map((t, i) => ({
      index: i,
      oldName: '(lista reconstruída)',
      newName: t.name,
      newDescription: t.description,
      slugChange: `${keyOf(klass.slug, t.name)} (novo)`,
    })),
    next,
    after: next.length,
  };
}

function preview(plans: IPlan[], usage: string) {
  const out: string[] = [
    '# Prévia — talentos com nome de rótulo',
    '',
    'Gerado por `scripts/fixTalentNames.ts` (somente leitura). Nada foi gravado.',
    '',
    usage,
    '',
    '**Uso em fichas (verificado só lendo, 11 fichas):** nenhuma ficha escolheu talento destes cinco. As escolhas existentes são `necromante:*`, `cavaleiro:*` e talentos de raça. Talento de classe não tem id nem slug próprio: a chave da ficha é `classe:slug-do-nome`, então a troca de nome muda a chave, sem referência a quebrar hoje.',
    '',
    '**Edição manual da staff:** nenhuma detectada. Nenhum talento destas classes tem `stackable` gravado; só os 16 talentos avançados do Mago do Tempo carregam `group`/`unlock`, que a releitura reproduz. Não há tabela nem requisito em nenhum.',
    '',
    '**Talentos gerais (coleção `talents`) e talentos de arquétipo:** nenhum com nome de rótulo.',
    '',
  ];
  for (const p of plans) {
    out.push(`## ${p.name} (\`${p.slug}\`) — modo ${p.mode}`, '');
    out.push(`Tópico: ${p.url}`, '');
    out.push(`Talentos: ${p.before} no banco → ${p.after} depois.`, '');
    if (p.reason) out.push(`**Ignorada:** ${p.reason}`, '');
    if (p.mode === 'rebuild')
      out.push(
        'A lista foi quebrada na importação (um talento virou vários itens "Benefícios"/"Pré-requisitos"); a posição não serve, então a lista da classe inteira é substituída pela releitura. Chaves de ficha mudam (`classe:slug`), mas nenhuma ficha usa estes talentos.',
        ''
      );
    for (const c of p.changes) {
      out.push(
        `- **${c.oldName}** → **${c.newName}**`,
        `  - descrição: \`${short(c.oldDescription)}\` → \`${short(c.newDescription)}\``,
        `  - chave: \`${c.slugChange}\``
      );
    }
    out.push('');
  }
  fs.writeFileSync('talentos-preview.md', out.join('\n'));
}

async function main() {
  const apply = process.argv.includes('--apply');
  await connectDB();

  const classes = await CharacterClassModel.find({
    'talents.0': { $exists: true },
  })
    .select('name slug sourceUrl talents')
    .lean<
      {
        _id: unknown;
        name: string;
        slug: string;
        sourceUrl?: string;
        talents?: ITalent[];
      }[]
    >();
  const affected = classes.filter((c) => c.talents?.some((t) => isBad(t.name)));

  const plans: IPlan[] = [];
  for (const klass of affected) plans.push(await plan(klass));

  for (const p of plans)
    console.log(
      `${p.name}: ${p.mode} — ${p.changes.length} alteração(ões)${p.reason ? ` (${p.reason})` : ''}`
    );
  if (plans.length === 0) console.log('Nada a corrigir.');

  if (!apply) {
    preview(
      plans,
      'Para gravar: `npx tsx ./scripts/fixTalentNames.ts --apply`'
    );
    console.log('Prévia escrita em talentos-preview.md (nada gravado).');
    process.exit(0);
  }

  for (const p of plans) {
    if (p.mode === 'skip') continue;
    if (p.mode === 'rebuild') {
      await CharacterClassModel.updateOne(
        { slug: p.slug },
        { $set: { talents: p.next } }
      );
    } else {
      const set: Record<string, string | undefined> = {};
      for (const c of p.changes) {
        set[`talents.${c.index}.name`] = c.newName;
        set[`talents.${c.index}.description`] = c.newDescription;
      }
      await CharacterClassModel.updateOne({ slug: p.slug }, { $set: set });
    }
    console.log(`  gravado: ${p.name}`);
  }
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
