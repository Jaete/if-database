/**
 * Funções puras do portal (/embed/portal). Roda com `npm run test:portal`.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type {
  IPortalContent,
  IPortalListBlock,
  IPortalCharactersBlock,
  IPortalEventsBlock,
  IPortalNewsBlock,
  IPortalQuestsBlock,
  IPortalTopicsBlock,
} from '../db/portal/portal';
import { PORTAL_CONTENT } from '../lib/portalContent';
import {
  allItems,
  avatarTone,
  bannerBlock,
  buildIndex,
  homeItems,
  scrollsOnHome,
  initials,
  resolvePortalHref,
  topicDetail,
  wrapSlide,
} from '../lib/portalView';

const blockOf = <T extends IPortalListBlock>(id: string) => {
  const found = PORTAL_CONTENT.rows
    .flatMap((r) => r.blocks)
    .find((b) => b?.id === id);
  assert.ok(found, id);
  return found as T;
};
const clone = (): IPortalContent => structuredClone(PORTAL_CONTENT);

let failed = 0;
const test = (name: string, fn: () => void) => {
  try {
    fn();
    console.log(`  ok  ${name}`);
  } catch (e) {
    failed += 1;
    console.error(`FAIL  ${name}\n`, e);
  }
};

test('initials usa as duas primeiras palavras', () => {
  assert.equal(initials('Seren D’Ivory'), 'SD');
  assert.equal(initials('henry garcia silva'), 'HG');
  assert.equal(initials('Caelith'), 'C');
});

test('avatarTone bate com o forum.js (soma de charCodes mod 5)', () => {
  // Valores calculados com a fórmula do forum.js: todos caem no índice 3.
  for (const name of [
    'Henry Garcia',
    'Aelin Valmont',
    'Seren D’Ivory',
    'Nyx Aranei',
    'Roderic Thorne',
  ]) {
    assert.equal(avatarTone(name), 'indigo', name);
  }
  // A = 65 -> 0, B = 66 -> 1, C = 67 -> 2, E = 69 -> 4
  assert.equal(avatarTone('A'), 'oxblood');
  assert.equal(avatarTone('B'), 'slate');
  assert.equal(avatarTone('C'), 'forest');
  assert.equal(avatarTone('E'), 'rust');
});

test('buildIndex: aventuras, notícias, personagens', () => {
  const quests = buildIndex(blockOf<IPortalQuestsBlock>('aventuras'));
  assert.equal(quests.title, 'Aventuras em destaque');
  assert.deepEqual(
    quests.items.map((i) => [i.name, i.subtitle]),
    [
      ['A ameaça das Sombras de Yggdran', 'Sy’kar · Vagas abertas'],
      ['Os segredos da Ruína Celeste', 'Torre de Prata · Recrutamento'],
      ['Caçada ao Bando da Garra Rubra', 'Luvret · Em andamento'],
    ]
  );
  const news = buildIndex(blockOf<IPortalNewsBlock>('avisos'));
  assert.equal(news.title, 'Notícias e atualizações');
  assert.equal(news.items[0].subtitle, '14/01/2025');
  assert.equal(news.items[0].name, 'Lançamento do Sistema 2.0');
  const roster = buildIndex(blockOf<IPortalCharactersBlock>('personagens'));
  assert.equal(roster.title, 'Personagens em foco');
  assert.deepEqual(
    roster.items.map((i) => [i.name, i.subtitle]),
    [
      ['Kael Draven', 'Cavaleiro de Sy’kar'],
      ['Lirien Vael', 'Arcanista de Luvret'],
      ['Zafira Arani', 'Guerreira das Amazonas'],
    ]
  );
});

test('buildIndex: agenda junta dia e mês', () => {
  const agenda = buildIndex(blockOf<IPortalEventsBlock>('eventos'));
  assert.equal(agenda.title, 'Calendário de eventos');
  assert.deepEqual(
    agenda.items.map((i) => [i.name, i.subtitle]),
    [
      ['Festival das Nações', '19 JAN'],
      ['Torneio das Guildas', '26 JAN'],
      ['Invasão da Fenda', '02 FEV'],
    ]
  );
});

test('buildIndex: postagens usam a categoria e não levam "Publicado por"', () => {
  const topics = buildIndex(blockOf<IPortalTopicsBlock>('forum'));
  assert.equal(topics.title, 'Últimas postagens');
  assert.equal(topics.items.length, 5);
  assert.equal(topics.items[0].subtitle, 'Em jogo');
  for (const item of topics.items) {
    assert.ok(!item.copy.includes('Publicado por'), item.name);
  }
});

test('topicDetail acrescenta o autor só no detalhe', () => {
  const detail = topicDetail(blockOf<IPortalTopicsBlock>('forum').items[0]);
  assert.equal(detail.label, 'Em jogo');
  assert.ok(
    detail.copy?.endsWith(
      'ou espera a tempestade passar.\n\nPublicado por Aelin Valmont.'
    )
  );
});

test('resolvePortalHref: âncora, fórum, externo e pendente', () => {
  assert.deepEqual(resolvePortalHref('#mundo', 'https://f.example'), {
    kind: 'anchor',
    href: '#mundo',
  });
  assert.deepEqual(resolvePortalHref('/t12-x', 'https://f.example'), {
    kind: 'forum',
    href: 'https://f.example/t12-x',
    target: '_top',
    rel: 'noopener',
  });
  assert.deepEqual(
    resolvePortalHref('https://discord.gg/x', 'https://f.example'),
    {
      kind: 'external',
      href: 'https://discord.gg/x',
      target: '_blank',
      rel: 'noopener noreferrer',
    }
  );
  assert.deepEqual(resolvePortalHref(null, 'https://f.example'), {
    kind: 'pending',
  });
  assert.deepEqual(resolvePortalHref('//evil.example', ''), {
    kind: 'pending',
  });
});

test('homeItems corta pela contagem do tipo e allItems devolve tudo', () => {
  const quests = blockOf<IPortalQuestsBlock>('aventuras');
  const many = {
    ...quests,
    items: Array.from({ length: 8 }, (_, i) => ({
      ...quests.items[0],
      id: `quest-${i}`,
    })),
  };
  assert.equal(homeItems(many).length, 3);
  assert.equal(allItems(many).length, 8);
  assert.equal(homeItems(blockOf<IPortalTopicsBlock>('forum')).length, 5);
});

test('homeItems de bloco automático mostra tudo e rola acima de 5', () => {
  const quests = blockOf<IPortalQuestsBlock>('aventuras');
  const auto = (count: number): IPortalQuestsBlock => ({
    ...quests,
    source: {
      mode: 'auto',
      feed: 'recentes',
      limit: count,
      exclude: [],
      images: [],
    },
    items: Array.from({ length: count }, (_, i) => ({
      ...quests.items[0],
      id: `quest-${i}`,
    })),
  });
  assert.equal(homeItems(auto(12)).length, 12);
  assert.equal(scrollsOnHome(auto(5)), false);
  assert.equal(scrollsOnHome(auto(6)), true);
  assert.equal(scrollsOnHome(quests), false);
});

test('bannerBlock: Guia só entra no Banner na 1ª linha única', () => {
  assert.equal(bannerBlock(PORTAL_CONTENT)?.id, 'guia');

  // Guide moved to the second row: ordinary block.
  const second = clone();
  second.rows = [second.rows[1], second.rows[0], ...second.rows.slice(2)];
  assert.equal(bannerBlock(second), null);

  // First row is a pair holding the Guide: ordinary block.
  const pair = clone();
  const [guide, regions] = [pair.rows[0].blocks[0], pair.rows[1].blocks[0]];
  pair.rows = [
    { id: 'linha-1', kind: 'pair', blocks: [guide, regions] },
    ...pair.rows.slice(2),
  ];
  assert.equal(bannerBlock(pair), null);

  // First row single but not a Guide: no Guide in the banner.
  const other = clone();
  other.rows = other.rows.slice(1);
  assert.equal(bannerBlock(other), null);
});

test('espaçamento entre linhas: 23px, e 18px só single+single (desktop)', () => {
  const css = readFileSync('styles/components/portal/_sections.scss', 'utf8');
  const rule = (selector: string) =>
    css.slice(css.indexOf(selector)).match(/margin-top: (\d+px)/)?.[1];
  assert.equal(rule('.portalHomeRow + .portalHomeRow {'), '23px');
  assert.equal(
    rule('.portalHomeRow--single + .portalHomeRow--single {'),
    '18px'
  );
  assert.match(
    css,
    /\.portalHomeRow--pair \{[^}]*grid-template-columns: 1fr 1fr;/
  );
});

test('wrapSlide: avança e volta em círculo; sem slides fica em 0', () => {
  assert.equal(wrapSlide(0, 1, 3), 1);
  assert.equal(wrapSlide(2, 1, 3), 0);
  assert.equal(wrapSlide(0, -1, 3), 2);
  assert.equal(wrapSlide(1, -1, 1), 0);
  assert.equal(wrapSlide(4, 1, 0), 0);
});

if (failed) {
  console.error(`\n${failed} teste(s) falharam`);
  process.exit(1);
}
console.log('\nportalView: tudo certo');
