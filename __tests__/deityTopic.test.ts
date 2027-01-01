/**
 * Parser of the deities topic.
 *
 * Run with: npx tsx __tests__/deityTopic.test.ts
 *
 * The fixture holds the opening post and Bahamut's post as the forum serves
 * them; the label variants of other posts are written inline.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { DOMAIN_NAMES, resolveDomain } from '../db/l10n/domains';
import {
  deityLines,
  findDeityPost,
  parseDeityPost,
  parseDeitySummary,
  summaryGender,
  topicMessages,
} from '../services/deityTopic.service';

let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    console.log(`  ✓ ${name}`);
  } catch (error) {
    failed++;
    console.error(`  ✗ ${name}`);
    console.error(error instanceof Error ? error.message : error);
  }
}

const posts = topicMessages(
  readFileSync(path.join(__dirname, 'fixtures/deities/topic.html'), 'utf8')
);
const summary = parseDeitySummary(posts[0].content);
const bahamut = parseDeityPost(posts[1], 'maior');
const { deity } = bahamut;

test('the summary lists 32 deities by category', () => {
  assert.equal(summary.length, 32);
  const count = (c: string) => summary.filter((e) => e.category === c).length;
  assert.deepEqual(
    [count('maior'), count('antigo'), count('novo')],
    [10, 10, 12]
  );
});

test('a wrong summary link does not win over the post heading', () => {
  const alexander = summary.find((e) => e.name === 'Alexander')!;
  const heading = (id: number, name: string) => ({
    id,
    content: `<h3><strong>${name}</strong></h3>`,
  });
  const found = findDeityPost(alexander, [
    heading(alexander.postId, 'Zomala'),
    heading(2582, 'Alexander'),
  ]);
  assert.equal(found?.id, 2582);
});

test('Bahamut parses with nothing missing', () => {
  assert.deepEqual(bahamut.missing, []);
  assert.deepEqual(bahamut.warnings, []);
  assert.equal(deity.slug, 'bahamut');
  assert.equal(deity.summary, 'Deus da justiça, proteção, nobreza e honra.');
  assert.equal(deity.image, 'https://2img.net/i.imgur.com/lCUXWP1.jpeg');
});

test('gender comes from the summary, unknown when it does not settle', () => {
  assert.equal(deity.gender, 'm');
  assert.equal(summaryGender('Deusa neutra do gelo.'), 'f');
  assert.equal(summaryGender('Verdadeira neutra deusa da vida'), 'f');
  assert.equal(summaryGender('deus antigo neutro'), 'm');
  assert.equal(summaryGender('Neutro e Bom deus da vida'), undefined);
});

test('lore sections keep order and paragraphs', () => {
  assert.deepEqual(
    deity.sections.map((s) => s.title),
    [
      'História',
      'Relações',
      'Aparência',
      'Reino',
      'Seguidores',
      'Raças',
      'Classes',
      'Ritos',
    ]
  );
  assert.equal(deity.sections[0].text.split('\n\n').length, 4);
  assert.match(deity.sections[5].text, /^Draconatos frequentemente/);
});

test('fields', () => {
  assert.equal(deity.powerLevel, 'Maior');
  assert.equal(deity.tendency, 'Leal e Bom');
  assert.equal(deity.plane, 'Astral');
  assert.equal(deity.orderName, 'Draconiana');
  assert.equal(deity.artifact, 'Garra de Bahamut');
  assert.deepEqual(
    deity.allies.refs.map((r) => r.slug),
    ['althena', 'asura', 'menphina', 'phoenix']
  );
  assert.deepEqual(deity.favoriteWeapons, ['Espada de Cavaleiro']);
  assert.deepEqual(
    deity.domains.map((d) => d.slug),
    ['destruicao', 'bem', 'conhecimento', 'lei', 'nobreza', 'escamosos']
  );
});

test('the divine trait is legacy content to be reviewed', () => {
  const trait = deity.divineTrait!;
  assert.equal(trait.name, 'Pernas de Bahamut');
  assert.match(trait.text, /^Você se tornou um devoto/);
  assert.match(trait.effect, /^Você recebe \+2 de bônus/);
  assert.equal(trait.legacy, true);
  assert.equal(trait.needsReview, true);
});

test('label variants', () => {
  const content =
    '<h3><strong>Chaos</strong></h3><br />Resumo<br /><br />' +
    '<strong>Traços:</strong> <strong>Marca</strong><br />Sabor.<br />' +
    'Beneficios: +2.<br /><strong>Ritos</strong><br />Rito.<br />' +
    '<strong>Títulos</strong>: Um, Dois<br />' +
    '<strong>Alinhamento</strong>: Neutro<br />' +
    '<strong>Deidades Inimigas</strong>: Rhalgr, o Destruidor, Eden (x, y)<br />' +
    '<strong>Relíquia</strong>: Tear<br />' +
    '<strong>Armas Favoritas</strong>: Falchion, Lança ou Arco Longo<br />' +
    '<strong>Domínios</strong>: Reposo, Trevas';
  const parsed = parseDeityPost({ id: 1, content }, 'maior');
  assert.equal(parsed.deity.divineTrait?.name, 'Marca');
  assert.equal(parsed.deity.divineTrait?.effect, '+2.');
  assert.equal(parsed.deity.tendency, 'Neutro');
  assert.equal(parsed.deity.artifact, 'Tear');
  assert.deepEqual(
    parsed.deity.rivals.refs.map((r) => [r.name, r.note]),
    [
      ['Rhalgr', undefined],
      ['Eden', 'x, y'],
    ]
  );
  assert.deepEqual(parsed.deity.favoriteWeapons, [
    'Falchion',
    'Lança',
    'Arco Longo',
  ]);
  assert.deepEqual(parsed.deity.domains, [
    { label: 'Reposo', slug: 'repouso' },
    { label: 'Trevas', slug: 'escuridao' },
  ]);
});

test('weapons split on "ou" outside parentheses only', () => {
  const content =
    '<h3><strong>Luz</strong></h3><br />Resumo<br /><br />' +
    '<strong>Títulos</strong>: Um<br />' +
    '<strong>Arma Predileta</strong>: Falchion, Lança ou Arco Longo, Espada (Curta ou Longa)';
  const parsed = parseDeityPost({ id: 1, content }, 'novo');
  assert.deepEqual(parsed.deity.favoriteWeapons, [
    'Falchion',
    'Lança',
    'Arco Longo',
    'Espada (Curta ou Longa)',
  ]);
});

test('bold is closed on every line', () => {
  assert.deepEqual(deityLines('<strong>Cosmos<br /></strong> a <b>b </b>c'), [
    '**Cosmos**',
    'a **b** c',
  ]);
});

test('the canonical domains are the 43 of .cursor/dominios.md', () => {
  const listed = readFileSync(
    path.join(__dirname, '../.cursor/dominios.md'),
    'utf8'
  )
    .split('\n')
    .flatMap((line) => /^Domínio (?:d[aoe]s? )?(.+)$/.exec(line)?.[1] ?? [])
    .map((name) => name.trim())
    // Renamed with the narrator's approval; the list file keeps the old word.
    .map((name) => (name === 'Escamados' ? 'Escamosos' : name));
  assert.equal(DOMAIN_NAMES.length, 43);
  assert.deepEqual([...DOMAIN_NAMES], listed);
  for (const [written, slug] of [
    ['Escamados', 'escamosos'],
    ['Trevas', 'escuridao'],
    ['Eletricidade', 'relampago'],
  ]) {
    assert.equal(resolveDomain(written)?.slug, slug);
  }
});

if (failed) process.exit(1);
