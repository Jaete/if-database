import assert from 'node:assert/strict';
import {
  isTopicSlug,
  parseMercadoTopics,
} from '../services/itemForumTopics.service';
import { parseShopTopic } from '../services/itemTopic.service';

let failed = false;
const test = (name: string, fn: () => void) => {
  try {
    fn();
    console.log(`  ok  ${name}`);
  } catch (error) {
    failed = true;
    console.error(`FAIL  ${name}\n`, error);
  }
};

// Trechos do f8: a lista (`topictitle2`), o "última mensagem" (#id) e o bloco
// "Últimos assuntos" da lateral, que repete tópicos e traz páginas (p75).
const html = `
<div class="rectitle"> <a href="/t316p75-aventura-espiritos#3508" title="x" >[Aventura]</a></div>
<h2><a class="topictitle2" href="/t17-loja-de-armas"> Loja de Armas</a></h2>
<a href="/t17-loja-de-armas#194"><img alt="Ver a última mensagem" /></a>
<h2><a class="topictitle2" href="/t20-loja-de-alquimia"> LOJA DE &amp; ALQUIMIA</a></h2>
<h2><a class="topictitle2" href="/t17-loja-de-armas"> Loja de Armas</a></h2>
<h2><a class="topictitle2" href="/t316p75-aventura-espiritos">Aventura</a></h2>`;

test('lê só os links de título e junta os repetidos', () => {
  assert.deepEqual(parseMercadoTopics(html), [
    { id: 't17', slug: 't17-loja-de-armas', title: 'Loja de Armas' },
    { id: 't20', slug: 't20-loja-de-alquimia', title: 'LOJA DE & ALQUIMIA' },
    { id: 't316', slug: 't316-aventura-espiritos', title: 'Aventura' },
  ]);
});

test('só aceita o fim do endereço de um tópico', () => {
  assert.ok(isTopicSlug('t442-loja-arcana'));
  assert.ok(isTopicSlug('t17'));
  assert.ok(!isTopicSlug('https://x.com/t17'));
  assert.ok(!isTopicSlug('../t17'));
  assert.ok(!isTopicSlug('f8-mercado'));
});

test('o id da seção vence o número do link (tópico refeito)', () => {
  const result = parseShopTopic('<html></html>', 'https://f/t500-nova', 't17');
  assert.equal(result.items.length, 0);
  const other = parseShopTopic('<html></html>', 'https://f/t500-nova');
  assert.equal(other.items.length, 0);
});

if (failed) process.exit(1);
