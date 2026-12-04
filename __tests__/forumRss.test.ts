/**
 * Parser do RSS do fórum (puro). Roda com `npm run test:portal`.
 * Rede real só com ALLOW_NET_TESTS=1.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  cleanForumExcerpt,
  cleanForumTitle,
  parseForumRss,
} from '../lib/forumRss';

const ORIGIN = 'https://isekaifantasy.forumbrasil.net';
const xml = readFileSync(
  path.join(process.cwd(), '__tests__/fixtures/forumRss.xml'),
  'utf8'
);

let failed = 0;
const test = async (name: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    console.log(`  ok  ${name}`);
  } catch (e) {
    failed += 1;
    console.error(`FAIL  ${name}\n`, e);
  }
};

async function main() {
  const entries = parseForumRss(xml, ORIGIN);
  const byId = (id: number) => entries.find((e) => e.topicId === id);

  await test('lê um item normal e reconstrói o caminho', () => {
    const e = byId(316);
    assert.ok(e);
    assert.equal(e.path, '/t316-aventura-espiritos-que-vagam');
    assert.equal(e.author, 'Nocturne');
    assert.equal(e.category, 'Reino Luvret');
    assert.equal(e.lastPostAt, '2026-12-04T00:20:17.000Z');
  });

  await test('decodifica entidades e CDATA', () => {
    assert.equal(byId(422)?.rawTitle, 'Narração & cia');
    assert.equal(byId(15)?.rawTitle, 'Com cdata & tudo');
  });

  await test('descarta outra origem, javascript:, link sem tópico e data inválida', () => {
    for (const id of [10, 11, 12, 14])
      assert.equal(byId(id), undefined, `${id}`);
  });

  await test('corta título enorme', () => {
    const e = byId(13);
    assert.ok(e && e.rawTitle.length <= 240);
  });

  await test('limita a 50 itens', () => {
    const one = /<item>[\s\S]*?<\/item>/.exec(xml)![0];
    const copies = Array.from({ length: 80 }, (_, i) =>
      one.replace(/\/t\d+(p\d+)?-/, `/t${1000 + i}-`)
    );
    const many = `<rss><channel>${copies.join('')}</channel></rss>`;
    assert.equal(parseForumRss(many, ORIGIN).length, 50);
  });

  await test('xml sem itens devolve lista vazia', () => {
    assert.deepEqual(parseForumRss('<rss></rss>', ORIGIN), []);
  });

  await test('cleanForumExcerpt: prosa passa, sem reticências finais', () => {
    assert.equal(
      cleanForumExcerpt(byId(316)!.excerpt),
      'Uma fenda surgiu ao norte e o destacamento precisa de reforços urgentes'
    );
  });

  await test('cleanForumExcerpt: trecho só de CSS vira vazio', () => {
    assert.equal(cleanForumExcerpt(byId(2)!.excerpt), '');
  });

  await test('cleanForumExcerpt: remove tags BBCode e mantém o texto', () => {
    const out = cleanForumExcerpt(byId(422)!.excerpt);
    assert.ok(out.includes('O frio era uma companhia'));
    assert.ok(!out.includes('[') && !out.includes('2img.net'));
  });

  await test('cleanForumTitle tira prefixos de situação', () => {
    assert.equal(cleanForumTitle('[Aventura] - Espíritos'), 'Espíritos');
    assert.equal(cleanForumTitle('[Concluido] - [Aventura] - Fim'), 'Fim');
    assert.equal(cleanForumTitle('(Concluído) - [Aventura] - Outro'), 'Outro');
    assert.equal(cleanForumTitle('[Cancelada] - [Aventura] - Nada'), 'Nada');
    assert.equal(cleanForumTitle('Magias e recursos'), 'Magias e recursos');
    assert.equal(cleanForumTitle('[Aventura]'), '[Aventura]');
  });

  await test('ignora tópicos repetidos (mesmo topicId)', () => {
    const item = (t: string) =>
      `<item><title>${t}</title><link>${ORIGIN}/t77-x</link><pubDate>Mon, 01 Jan 2024 10:00:00 GMT</pubDate></item>`;
    const out = parseForumRss(
      `<rss><channel>${item('Primeiro')}${item('Segundo')}</channel></rss>`,
      ORIGIN
    );
    assert.equal(out.length, 1);
    assert.equal(out[0].rawTitle, 'Primeiro');
  });

  if (process.env.ALLOW_NET_TESTS === '1') {
    await test('rede: /rss real traz ao menos um item', async () => {
      const origin = process.env.FORUM_ORIGIN || ORIGIN;
      const res = await fetch(`${origin}/rss`, {
        headers: { 'user-agent': 'if-database portal feed' },
      });
      assert.ok(res.ok);
      assert.ok(
        parseForumRss(await res.text(), new URL(origin).origin).length > 0
      );
    });
  }

  if (failed > 0) {
    console.error(`\n${failed} teste(s) falharam`);
    process.exit(1);
  }
}

void main();
