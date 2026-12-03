/**
 * Funções puras do portal (/embed/portal). Roda com `npm run test:portal`.
 */
import assert from 'node:assert/strict';
import { PORTAL_CONTENT } from '../lib/portalContent';
import {
  avatarTone,
  buildIndex,
  initials,
  resolvePortalHref,
  topicDetail,
} from '../lib/portalView';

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
  const quests = buildIndex(PORTAL_CONTENT, 'quests');
  assert.equal(quests.title, 'Aventuras em destaque');
  assert.deepEqual(
    quests.items.map((i) => [i.name, i.subtitle]),
    [
      ['A ameaça das Sombras de Yggdran', 'Sy’kar · Vagas abertas'],
      ['Os segredos da Ruína Celeste', 'Torre de Prata · Recrutamento'],
      ['Caçada ao Bando da Garra Rubra', 'Luvret · Em andamento'],
    ]
  );
  const news = buildIndex(PORTAL_CONTENT, 'news');
  assert.equal(news.title, 'Notícias e atualizações');
  assert.equal(news.items[0].subtitle, '14/01/2025');
  assert.equal(news.items[0].name, 'Lançamento do Sistema 2.0');
  const roster = buildIndex(PORTAL_CONTENT, 'roster');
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
  const agenda = buildIndex(PORTAL_CONTENT, 'agenda');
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
  const topics = buildIndex(PORTAL_CONTENT, 'topics');
  assert.equal(topics.title, 'Últimas postagens');
  assert.equal(topics.items.length, 5);
  assert.equal(topics.items[0].subtitle, 'Em jogo');
  for (const item of topics.items) {
    assert.ok(!item.copy.includes('Publicado por'), item.name);
  }
});

test('topicDetail acrescenta o autor só no detalhe', () => {
  const detail = topicDetail(PORTAL_CONTENT.topics[0]);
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

if (failed) {
  console.error(`\n${failed} teste(s) falharam`);
  process.exit(1);
}
console.log('\nportalView: tudo certo');
