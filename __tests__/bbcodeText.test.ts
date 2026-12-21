import assert from 'node:assert/strict';
import { parseRich, stripBbcode } from '../lib/bbcodeText';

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

const text = (parts: { text: string }[]) => parts.map((p) => p.text).join('');

test('o texto com [*] vira parágrafo e lista de marcadores', () => {
  const blocks = parseRich(`Características gerais:

[*]Ocupação: Mãos.
[*]Não concedem bônus de CA automaticamente.
[*]Os valores e pesos apresentados correspondem ao par.`);
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].type, 'p');
  const list = blocks[1];
  assert.equal(list.type, 'list');
  if (list.type !== 'list') return;
  assert.equal(list.ordered, false);
  assert.deepEqual(list.items.map(text), [
    'Ocupação: Mãos.',
    'Não concedem bônus de CA automaticamente.',
    'Os valores e pesos apresentados correspondem ao par.',
  ]);
});

test('[list] e [list=1], com item na mesma linha e [/list] colado', () => {
  const blocks = parseRich('[list=1][*]Um[*]Dois[/list]Depois');
  assert.equal(blocks[0].type, 'list');
  if (blocks[0].type === 'list') {
    assert.equal(blocks[0].ordered, true);
    assert.deepEqual(blocks[0].items.map(text), ['Um', 'Dois']);
  }
  assert.equal(blocks[1].type, 'p');
});

test('dentro de [list], a linha seguinte continua o item', () => {
  const blocks = parseRich('[list]\n[*]Um\ncontinua\n[*]Dois\n[/list]');
  assert.equal(blocks.length, 1);
  if (blocks[0].type === 'list') {
    assert.deepEqual(blocks[0].items.map(text), ['Um continua', 'Dois']);
  }
});

test('negrito, itálico e sublinhado; tag sem par vale até o fim', () => {
  const [p] = parseRich('a [b]forte[/b] e [i]leve[/i] [u]sub');
  assert.equal(p.type, 'p');
  if (p.type !== 'p') return;
  assert.deepEqual(p.inline, [
    { text: 'a ' },
    { text: 'forte', bold: true },
    { text: ' e ' },
    { text: 'leve', italic: true },
    { text: ' ' },
    { text: 'sub', underline: true },
  ]);
});

test('texto sem BBCode continua um parágrafo, com as quebras', () => {
  const blocks = parseRich('Linha um\nLinha dois');
  assert.equal(blocks.length, 1);
  assert.equal(
    text((blocks[0] as { inline: { text: string }[] }).inline),
    'Linha um\nLinha dois'
  );
});

test('vazio não gera bloco e tags desconhecidas ficam como texto', () => {
  assert.deepEqual(parseRich(''), []);
  assert.equal(stripBbcode('[url=x]link[/url]'), '[url=x]link[/url]');
});

test('stripBbcode: resumo numa linha', () => {
  assert.equal(
    stripBbcode('Gerais:\n[*]Mãos.\n[*]Sem CA.'),
    'Gerais: Mãos. · Sem CA.'
  );
  assert.equal(stripBbcode('[b]Oi[/b]'), 'Oi');
});

if (failed) process.exit(1);
