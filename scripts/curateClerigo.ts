/**
 * Curadoria do Clérigo, só com o que o texto do fórum resolve.
 *
 *   npx tsx scripts/curateClerigo.ts            # dry-run (padrão)
 *   npx tsx scripts/curateClerigo.ts --apply    # grava (idempotente)
 *
 * Ordem: este script primeiro, depois `splitTalentRequirements.ts
 * --class=clerigo` (tira o "Pré-requisito:" do começo da descrição dos 15
 * talentos) e `applyTalentGrants.ts --class=clerigo`.
 *
 * O que faz:
 * 1. Ordem Deífica (nível 1): "No 1º nível, um clérigo deve cultuar uma
 *    divindade específica" e a lista Ordens & Domínios traz as 11 ordens. A
 *    característica ganha `choice` com os nomes das ordens, para a ficha
 *    pedir a ordem (criação e pendências).
 * 2. Cinco "talentos" fantasma (Escola x2, Duração, Teste de Resistência x2)
 *    eram o cabeçalho das magias Sinal da Morte e Maldição Imposta, coladas
 *    depois de Julgamento Divino e Retribuição Divina. Eram escolhíveis como
 *    talento de fé. Saem (as duas magias já existem no grimório).
 * 3. Bispo: o julgamento "Perfuração" virou uma habilidade de arquétipo sem
 *    nível, com o texto de Perfuração, Proteção, Pureza, Resiliência,
 *    Resistência e Golpe Divino dentro (o importador cortou o texto no ":").
 *    O texto volta para Julgamento e os 9 tipos viram a lista consultável
 *    "Julgamentos" (a escolha é feita em jogo, ao ativar, e pode ser trocada).
 * 4. Guarda Negro (Dádiva Infernal, nv 18) e Cruzado (Vínculo Divino, nv 16):
 *    "esse vínculo pode assumir uma de duas formas, e uma vez escolhida não
 *    pode ser alterada" (arma OU montaria). Cada um vira uma lista de escolha
 *    com 2 itens, no nível do texto. Sem `requiresFeature`: a tabela dá uma
 *    vaga de habilidade de arquétipo por nível (e nenhuma no 16 do Cruzado),
 *    o texto dá todas; exigir a habilidade deixaria a escolha órfã.
 *
 * NÃO faz (dúbio ou sem fonte, ver relatório):
 * - escolha dos 2 domínios (nv 1), do domínio extra (nv 8) e do quarto domínio
 *   (talento Fé Verdadeira): a lista de domínios depende da ordem, e `choice`
 *   guarda um valor de lista plana;
 * - alinhamento neutro (energia luminosa ou sombria; bem/mal ou caos/lei nas
 *   magias): só vale para quem é neutro;
 * - "Profanar" do Guarda Negro e "Bênção" do Cruzado ("como um cavaleiro negro"
 *   / "como um paladino"): dependem das listas de outras classes;
 * - vagas de habilidade de arquétipo (a tabela dá 1 por nível; o texto dá todas);
 * - "Talento de Canalização" (talento bônus escolhido entre os que pedem
 *   Canalizar Energia).
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../lib/db';
import ClassModel from '../db/classes/classes';
import type ICharacterClass from '../db/classes/class.d';
import type {
  IClassCatalog,
  IClassFeature,
  IClassFeatureChoice,
  ITalent,
} from '../db/classes/class.d';
import { featureKey } from '../db/l10n/classes';
import { splitInlineList } from '../lib/inlineCatalog';
import { describeSchedule } from '../lib/catalogPicks';

const APPLY = process.argv.includes('--apply');
const out: string[] = [];
const note = (s: string) => out.push(s);

const withDot = (s: string) => s.trimEnd().replace(/:\s*$/, '.');

/** Cabeçalhos de magia colados na lista de talentos. */
const JUNK_TALENTS = new Set(['Escola', 'Duração', 'Teste de Resistência']);

interface IListSpec {
  archetype: string;
  feature: string;
  names: string[];
  catalog: Omit<IClassCatalog, 'items'>;
  bridge: string;
}

const SPECS: IListSpec[] = [
  {
    archetype: 'bispo',
    feature: 'Julgamento',
    names: [
      'Destruição',
      'Cura',
      'Justiça',
      'Perfuração',
      'Proteção',
      'Pureza',
      'Resiliência',
      'Resistência',
      'Golpe Divino',
    ],
    catalog: {
      name: 'Julgamentos',
      slug: 'julgamentos',
      kind: 'habilidades',
      pickable: false,
      requiresArchetype: 'bispo',
      description:
        'Ao usar a habilidade, o bispo seleciona o tipo de julgamento que vale (mais de um nos níveis seguintes, pelas habilidades de arquétipo) e pode trocá-lo em combate. Consultável: a escolha é feita em jogo.',
    },
    bridge: 'Os tipos de julgamento estão na lista Julgamentos.',
  },
  {
    archetype: 'guarda-negro',
    feature: 'Dádiva Infernal',
    names: ['Vínculo com Arma', 'Vínculo com Montaria'],
    catalog: {
      name: 'Vínculos da Dádiva Infernal',
      slug: 'vinculos-da-dadiva-infernal',
      kind: 'habilidades',
      pickable: true,
      pickLevels: [18],
      requiresArchetype: 'guarda-negro',
      description:
        'No 18º nível, o Guarda Negro forma um vínculo com sua divindade, em uma de duas formas. Uma vez escolhida, não pode ser alterada.',
    },
    bridge: 'As duas formas estão na lista Vínculos da Dádiva Infernal.',
  },
  {
    archetype: 'cruzado',
    feature: 'Vínculo Divino',
    names: ['Vínculo com Arma Sagrada', 'Vínculo com Montaria Sagrada'],
    catalog: {
      name: 'Vínculos Divinos',
      slug: 'vinculos-divinos',
      kind: 'habilidades',
      pickable: true,
      pickLevels: [16],
      requiresArchetype: 'cruzado',
      description:
        'No 16º nível, o cruzado forma um vínculo divino com sua divindade, em uma de duas formas. Uma vez escolhida, a forma não pode ser alterada.',
    },
    bridge: 'As duas formas estão na lista Vínculos Divinos.',
  },
];

const ORDER_NAMES = [
  'Lunarianos',
  'Draconianos',
  'Arauto do Caos',
  'Cristalista',
  'Cronomante',
  'Fragmentados',
  'Guardiões Aeon',
  'Kefkanita',
  'Pastor do Vazio',
  'Protetor',
  'Harmônico de Cosmos',
];

async function main() {
  await connectDB();
  const doc = await ClassModel.findOne({ slug: 'clerigo' });
  if (!doc) throw new Error('Classe "clerigo" não existe.');
  const k = doc as unknown as ICharacterClass;
  k.features = k.features ?? [];
  k.catalogs = k.catalogs ?? [];
  k.talents = k.talents ?? [];
  const archetypes = k.archetypes ?? [];

  // 1. Ordem Deífica ---------------------------------------------------
  const relation = k.catalogs.find((c) => c.slug === 'ordens-dominios');
  const orders = relation?.groupA?.entities.map((e) => e.name) ?? [];
  if (JSON.stringify(orders) !== JSON.stringify(ORDER_NAMES)) {
    throw new Error(`As ordens do catálogo mudaram: ${orders.join(', ')}.`);
  }
  const orderFeature = k.features.find(
    (f) => featureKey(f.name) === featureKey('Ordem Deífica')
  );
  if (!orderFeature) throw new Error('Característica "Ordem Deífica" ausente.');
  const orderChoice: IClassFeatureChoice = {
    label: 'Ordem Deífica',
    options: ORDER_NAMES,
  };
  if (
    JSON.stringify(orderFeature.choice ?? null) !== JSON.stringify(orderChoice)
  ) {
    orderFeature.choice = orderChoice;
    note(`1. "Ordem Deífica": escolha com ${ORDER_NAMES.length} ordens.`);
  } else {
    note('1. "Ordem Deífica": escolha já existe.');
  }

  // 2. talentos fantasma -----------------------------------------------
  const talents = k.talents as ITalent[];
  const junk = talents.filter((t) => JUNK_TALENTS.has(t.name.trim()));
  if (junk.length > 0) {
    note(
      `2. ${junk.length} talento(s) fantasma removido(s) (cabeçalho de magia): ${junk.map((t) => t.name).join(', ')}.`
    );
    k.talents = talents.filter((t) => !junk.includes(t));
  } else {
    note('2. Talentos fantasma: já removidos.');
  }

  // 3 e 4. listas ------------------------------------------------------
  const putCatalog = (c: IClassCatalog) => {
    const i = k.catalogs!.findIndex((x) => x.slug === c.slug);
    if (i >= 0) k.catalogs![i] = c;
    else k.catalogs!.push(c);
  };

  // Bispo: Perfuração volta para dentro de Julgamento.
  const bispo = archetypes.find((a) => a.slug === 'bispo');
  if (!bispo) throw new Error('Arquétipo bispo ausente.');
  const julgamento = bispo.features?.find(
    (f) => featureKey(f.name) === featureKey('Julgamento')
  );
  const perfuracao = bispo.features?.find(
    (f) => featureKey(f.name) === featureKey('Perfuração')
  );
  if (!julgamento) throw new Error('Julgamento ausente.');
  if (perfuracao) {
    if (perfuracao.level) {
      throw new Error('Perfuração tem nível: não é o fragmento esperado.');
    }
    julgamento.description = `${(julgamento.description ?? '').trimEnd()}\n\nPerfuração: ${(perfuracao.description ?? '').replace(/^\s*:\s*/, '').trim()}`;
    bispo.features = (bispo.features ?? []).filter((f) => f !== perfuracao);
    note(
      '3. Bispo: o texto de "Perfuração" (e dos 5 julgamentos depois dele) volta para "Julgamento"; a habilidade sem nível sai.'
    );
  }

  const holder = (slug: string, name: string): IClassFeature | undefined =>
    archetypes
      .find((a) => a.slug === slug)
      ?.features?.find((f) => featureKey(f.name) === featureKey(name));

  for (const spec of SPECS) {
    const f = holder(spec.archetype, spec.feature);
    if (!f) throw new Error(`Habilidade "${spec.feature}" não existe.`);
    const text = f.description ?? '';
    if (text.includes(spec.bridge)) {
      note(`4. "${spec.feature}": já é texto-ponte.`);
      continue;
    }
    const split = splitInlineList(text, spec.names);
    if (split.missing.length > 0) {
      throw new Error(
        `"${spec.feature}": itens não achados no texto: ${split.missing.join(', ')}.`
      );
    }
    putCatalog({ ...spec.catalog, items: split.items } as IClassCatalog);
    f.description = `${withDot(split.intro)}\n\n${spec.bridge}`;
    note(
      `4. "${spec.feature}": lista "${spec.catalog.name}" com ${split.items.length} itens (${split.items.map((i) => i.name).join(', ')}); texto-ponte.`
    );
  }

  // conferências -------------------------------------------------------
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
  const noLevel = archetypes.flatMap((a) =>
    (a.features ?? []).filter((f) => !f.level).map((f) => `${a.slug}/${f.name}`)
  );
  note(
    noLevel.length
      ? `Conferência: habilidades de arquétipo sem nível: ${noLevel.join(', ')}.`
      : 'Conferência: toda habilidade de arquétipo tem nível.'
  );
  for (const c of k.catalogs) {
    note(
      `Conferência: lista "${c.name}" — ${c.items?.length ?? 0} itens, pickable=${c.pickable}, cronograma [${describeSchedule(c) || 'nenhum'}]${c.requiresArchetype ? `, só ${c.requiresArchetype}` : ''}${c.requiresFeature ? `, requer "${c.requiresFeature}"` : ''}.`
    );
  }

  console.log(`== clerigo ${APPLY ? '(APPLY)' : '(dry-run)'} ==`);
  for (const l of out) console.log(`  ${l}`);

  if (APPLY) {
    for (const p of ['features', 'archetypes', 'talents', 'catalogs']) {
      doc.markModified(p);
    }
    await doc.save();
    console.log('\nGravado em `classes` (clerigo).');
  } else {
    console.log('\n(dry-run: nada foi gravado. Rode com --apply para gravar.)');
  }
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
