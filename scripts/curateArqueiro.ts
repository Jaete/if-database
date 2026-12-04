/**
 * Curadoria dos dados da classe Arqueiro, para a ficha abrir os passos certos.
 *
 *   npx tsx scripts/curateArqueiro.ts            # dry-run (padrão): só mostra
 *   npx tsx scripts/curateArqueiro.ts --apply    # grava na coleção `classes`
 *
 * O que corrige, e por quê:
 *
 * 1. A tabela do nível 1 escreve "Estilo de Arquearia" e a característica se
 *    chama "Estilo de Arqueria". `featureKey` dobra acento e caixa, mas não
 *    letra trocada, então o nível 1 não mostrava a descrição. A TABELA é que
 *    cede: mudar o nome da característica mudaria a chave da concessão
 *    (`feature:arqueiro:estilo-de-arqueria`), que é endereço estável.
 * 2. "Disparo Direcionado" tem 6,6 mil caracteres porque engole a tabela de 11
 *    partes do corpo. As partes viram uma lista própria da classe, de consulta
 *    (a parte é escolhida a cada disparo, em jogo, nunca selada na ficha), e a
 *    característica fica com a regra e um ponteiro para a lista.
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../lib/db';
import ClassModel from '../db/classes/classes';
import type ICharacterClass from '../db/classes/class.d';
import type { IClassCatalogItem } from '../db/classes/class.d';

const APPLY = process.argv.includes('--apply');

const FEATURE = 'Disparo Direcionado';
const CATALOG_NAME = 'Locais de Disparo Direcionado';
const CATALOG_SLUG = 'locais-de-disparo-direcionado';

/** "Braço (-2): resto" no começo de uma linha abre uma parte do corpo. */
const PART = /^([A-Za-zÀ-ÿ][^\n(]{1,24}?)\s*\(\s*-(\d+)\s*\)\s*:/gm;

const changes: string[] = [];
const note = (s: string) => changes.push(s);

/** Corta o texto da característica nas partes do corpo que ele engole. */
function splitParts(text: string): {
  intro: string;
  items: IClassCatalogItem[];
} {
  const marks = [...text.matchAll(PART)];
  if (marks.length === 0) return { intro: text, items: [] };
  const items: IClassCatalogItem[] = [];
  marks.forEach((mark, i) => {
    const from = mark.index!;
    const to = i + 1 < marks.length ? marks[i + 1].index! : text.length;
    const body = text.slice(from + mark[0].length, to).trim();
    items.push({
      name: mark[1].trim(),
      // A debilitação fica numa linha própria: no texto corrido ela era só um
      // número entre parênteses colado no nome, fácil de ler errado.
      description: `Debilitação: –${mark[2]}\n\n${body}`,
    });
  });
  return { intro: text.slice(0, marks[0].index!).trim(), items };
}

async function main() {
  await connectDB();
  const klass = await ClassModel.findOne({ slug: 'arqueiro' });
  if (!klass) throw new Error('Classe arqueiro não encontrada.');
  const k = klass as unknown as ICharacterClass;

  // 1. O nome da tabela que não casa com a característica.
  const target = (k.features ?? []).find(
    (f) => f.name === 'Estilo de Arqueria'
  );
  if (!target) throw new Error('Característica "Estilo de Arqueria" sumiu.');
  for (const row of k.levels ?? [])
    for (const grant of row.grants ?? [])
      for (const option of grant.options)
        if (option.name.trim() === 'Estilo de Arquearia') {
          option.name = target.name;
          note(
            `Tabela nível ${row.level}: "Estilo de Arquearia" → "${target.name}" (não casava com a característica).`
          );
        }

  // 2. As partes do corpo saem do texto e viram lista.
  const feature = (k.features ?? []).find((f) => f.name === FEATURE);
  if (!feature?.description) throw new Error(`"${FEATURE}" sem descrição.`);
  const { intro, items } = splitParts(feature.description);
  // Sem partes no texto é o estado JÁ curado, não uma mudança: rodar de novo
  // não pode acusar trabalho a fazer.
  if (items.length > 0) {
    const pointer = `\n\nOs locais que podem ser mirados, com a debilitação de cada um, estão na lista “${CATALOG_NAME}”.`;
    const next = intro + pointer;
    if (feature.description !== next) {
      note(
        `"${FEATURE}": descrição ${feature.description.length} → ${next.length} caracteres (${items.length} partes saíram para a lista).`
      );
      feature.description = next;
    }
  }

  const catalog = {
    name: CATALOG_NAME,
    slug: CATALOG_SLUG,
    kind: 'habilidades' as const,
    icon: 'table',
    description:
      'As partes do corpo que o Disparo Direcionado pode mirar, a partir do 8º nível, com a debilitação, o efeito do acerto e o do crítico. A lista é só de consulta: o local é declarado antes de cada ataque, em jogo, e não fica selado na ficha.',
    pickable: false,
    items,
  };

  const catalogs = k.catalogs ?? [];
  const at = catalogs.findIndex((c) => c.slug === CATALOG_SLUG);
  // Comparação só pelo que este script escreve: o Mongoose acrescenta campos
  // próprios ao subdocumento, e compará-lo inteiro nunca daria igual.
  const shapeOf = (c: (typeof catalogs)[number]) =>
    JSON.stringify({
      name: c.name,
      slug: c.slug,
      kind: c.kind,
      icon: c.icon,
      description: c.description,
      pickable: c.pickable,
      items: (c.items ?? []).map((i) => ({
        name: i.name,
        description: i.description,
      })),
    });
  if (
    items.length > 0 &&
    (at < 0 || shapeOf(catalogs[at]) !== shapeOf(catalog))
  ) {
    if (at >= 0) catalogs[at] = catalog;
    else catalogs.push(catalog);
    k.catalogs = catalogs;
    note(
      `Lista "${CATALOG_NAME}": ${at >= 0 ? 'atualizada' : 'criada'} com ${items.length} itens (só consulta, pickable: false) — ${items.map((i) => i.name).join(', ')}.`
    );
  }

  console.log(
    changes.length === 0
      ? 'Nada a mudar: a classe já está curada.'
      : changes.map((c) => `• ${c}`).join('\n')
  );

  if (!APPLY) {
    console.log('\n(dry-run: nada foi gravado. Rode com --apply para gravar.)');
  } else if (changes.length > 0) {
    klass.markModified('features');
    klass.markModified('levels');
    klass.markModified('catalogs');
    await klass.save();
    console.log('\n✅ Gravado em `classes`.');
  }
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
