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
  IPortalOnlineBlock,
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
  formatCount,
  initials,
  onlineCountsText,
  onlineDayText,
  onlineMembersText,
  onlineUpdatedAt,
  onlineUsersWord,
  onlineView,
  resolveNavHref,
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

test('resolveNavHref: newTab troca o target; sem ele vale o padrão', () => {
  const origin = 'https://f.example';
  const target = (href: string, newTab?: boolean) => {
    const link = resolveNavHref({ href, newTab }, origin);
    return 'target' in link ? link.target : null;
  };
  assert.equal(target('/forum'), '_top');
  assert.equal(target('/forum', true), '_blank');
  assert.equal(target('https://discord.gg/x'), '_blank');
  assert.equal(target('https://discord.gg/x', false), '_top');
  assert.equal(target('#mundo', true), null);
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

test('online: plurais das contagens', () => {
  assert.equal(onlineUsersWord(1), 'usuário');
  assert.equal(onlineUsersWord(0), 'usuários');
  assert.equal(onlineUsersWord(14), 'usuários');
  assert.equal(
    onlineCountsText(9, 1, 4),
    '9 registrados, 1 invisível e 4 visitantes'
  );
  assert.equal(
    onlineCountsText(1, 0, 1),
    '1 registrado, 0 invisíveis e 1 visitante'
  );
  assert.equal(onlineMembersText(1), '1 membro');
  assert.equal(onlineMembersText(31), '31 membros');
});

test('online: milhar com ponto, sem depender de Intl', () => {
  assert.equal(formatCount(0), '0');
  assert.equal(formatCount(999), '999');
  assert.equal(formatCount(1284), '1.284');
  assert.equal(formatCount(1234567), '1.234.567');
});

test('online: "atualizado às" em GMT-3, determinístico', () => {
  assert.deepEqual(onlineUpdatedAt('2026-12-05T17:32:10.000Z'), {
    text: '14:32',
    dateTime: '2026-12-05T14:32-03:00',
  });
  // Crosses midnight backwards.
  assert.deepEqual(onlineUpdatedAt('2026-12-05T01:05:00.000Z'), {
    text: '22:05',
    dateTime: '2026-12-04T22:05-03:00',
  });
  assert.equal(onlineUpdatedAt('ontem'), null);
});

const onlineBlock = (
  patch: Partial<IPortalOnlineBlock['show']> = {},
  snapshot?: Partial<NonNullable<IPortalOnlineBlock['snapshot']>>
): IPortalOnlineBlock => ({
  id: 'on',
  type: 'online',
  heading: {
    icon: '◎',
    title: 'Quem está no fórum',
    action: '',
    indexTitle: '',
  },
  show: { now: true, last24h: true, record: true, totals: true, ...patch },
  limit: 2,
  snapshot: {
    total: 6,
    registered: 4,
    hidden: 1,
    guests: 1,
    now: [
      { userId: 1, name: 'Aa', groupId: null },
      { userId: 2, name: 'Bb', groupId: null },
      { userId: 3, name: 'Cc', groupId: null },
    ],
    last24h: [{ userId: 9, name: 'Zz', groupId: null }],
    record: { count: 87, when: 'Sáb 12 Out 2024 - 21:14' },
    members: 1284,
    posts: null,
    fetchedAt: '2026-12-05T17:32:00.000Z',
    ...snapshot,
  },
});

test('online: sem snapshot não há visão (bloco mostra o aviso)', () => {
  const block = onlineBlock();
  delete block.snapshot;
  assert.equal(onlineView(block), null);
});

test('online: nomes cortados no limit e "e mais N" pelo que as contagens devem', () => {
  const view = onlineView(onlineBlock());
  assert.ok(view);
  assert.deepEqual(
    view.names.map((n) => n.name),
    ['Aa', 'Bb']
  );
  assert.equal(view.more, 2);
  assert.equal(view.onlyGuests, false);
  assert.equal(view.updated?.text, '14:32');
  assert.deepEqual(view.totals, { members: 1284, posts: null });
  assert.equal(view.hasAside, true);
});

test('online: interruptores escondem só a sua parte; contagens ficam', () => {
  const view = onlineView(
    onlineBlock({ now: false, last24h: false, record: false, totals: false })
  );
  assert.ok(view);
  assert.equal(view.showNow, false);
  assert.deepEqual(view.names, []);
  assert.equal(view.more, 0);
  assert.deepEqual(view.last24h, []);
  assert.equal(view.record, null);
  assert.equal(view.totals, null);
  assert.equal(view.hasAside, false);
  assert.equal(view.counts, '4 registrados, 1 invisível e 1 visitante');
});

test('online: só visitantes (sem invisíveis) marca onlyGuests, e totais sem nenhum número somem', () => {
  const view = onlineView(
    onlineBlock(
      {},
      {
        registered: 0,
        hidden: 0,
        guests: 3,
        now: [],
        members: null,
        posts: null,
        record: null,
      }
    )
  );
  assert.ok(view);
  assert.equal(view.onlyGuests, true);
  assert.equal(view.onlyHidden, false);
  assert.equal(view.totals, null);
  assert.equal(view.hasAside, false);
});

test('online: sem registrados mas com invisíveis não é "só visitantes"', () => {
  const view = onlineView(
    onlineBlock({}, { registered: 0, hidden: 2, guests: 0, now: [] })
  );
  assert.ok(view);
  assert.equal(view.onlyGuests, false);
  assert.equal(view.onlyHidden, true);
  assert.deepEqual(view.names, []);
});

test('online: com registrados nenhuma das duas mensagens', () => {
  const view = onlineView(onlineBlock());
  assert.ok(view);
  assert.equal(view.onlyGuests, false);
  assert.equal(view.onlyHidden, false);
});

test('online: "N membros ou mais" só quando bate o teto do parser', () => {
  assert.equal(onlineDayText(31), '31 membros');
  assert.equal(onlineDayText(1), '1 membro');
  assert.equal(onlineDayText(49), '49 membros');
  assert.equal(onlineDayText(50), '50 membros ou mais');
  assert.equal(onlineDayText(50, 60), '50 membros');
});

if (failed) {
  console.error(`\n${failed} teste(s) falharam`);
  process.exit(1);
}
console.log('\nportalView: tudo certo');
