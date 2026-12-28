/** Parser do documento de importação de medalhas (puro). */
import assert from 'node:assert/strict';
import { parseMedalDoc } from '../lib/medalImport';
import { MEDAL_DOC_TEMPLATE } from '../lib/medalImportTemplate';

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
const messages = (text: string) =>
  parseMedalDoc(text).items.flatMap((i) =>
    i.problems.map((p) => `${p.line}:${p.message}`)
  );

test('o modelo passa no próprio parser, sem problemas', () => {
  const { items, error } = parseMedalDoc(MEDAL_DOC_TEMPLATE);
  assert.equal(error, null);
  assert.deepEqual(
    items.map((i) => [i.title, i.problems.length, !!i.icon]),
    [
      ['Primeira jornada (exemplo)', 0, false],
      ['Olho do dragão (exemplo)', 0, true],
      ['Cronista (exemplo)', 0, false],
    ]
  );
  assert.equal(
    items[2].description,
    'Escreveu o resumo de uma aventura para quem chegou depois.'
  );
});

test('tolera BOM, CRLF, acentos, caixa, negrito e listas', () => {
  const { items } = parseMedalDoc(
    '\uFEFF# Medalhas\r\n\r\n## **Um**\r\n- **ICONE:** <https://exemplo.com.br/a.png>\r\n- **Descricao**: primeira\r\n\r\ncontinua\r\n## Dois\r\nícone: [a](https://exemplo.com.br/b.png)\r\nDESCRIÇÃO: segunda\r\n'
  );
  assert.deepEqual(
    items.map((i) => [i.title, i.description, i.icon, i.problems.length]),
    [
      ['Um', 'primeira continua', 'https://exemplo.com.br/a.png', 0],
      ['Dois', 'segunda', 'https://exemplo.com.br/b.png', 0],
    ]
  );
});

test('negrito do rótulo sai; o que abre a descrição fica', () => {
  const read = (line: string) =>
    parseMedalDoc(`## Um\n${line}\n`).items[0].description;
  for (const [line, expected] of [
    ['**Descrição:** texto', 'texto'],
    ['**Descrição**: texto', 'texto'],
    ['__Descrição:__ texto', 'texto'],
    ['- **Descrição:** **Muito** bravo', '**Muito** bravo'],
    ['**Descrição**: **Muito** bravo', '**Muito** bravo'],
    ['Descrição: **Muito** bravo', '**Muito** bravo'],
    ['Descrição: __x__ y', '__x__ y'],
    ['Descrição:**Muito** bravo', '**Muito** bravo'],
  ]) {
    assert.equal(read(line), expected, line);
  }
});

test('sem rótulo, o texto solto é a descrição; comentários são ignorados', () => {
  const { items } = parseMedalDoc(
    '<!--\n## Fantasma\n-->\n## Um\n\ntexto solto\n'
  );
  assert.equal(items.length, 1);
  assert.equal(items[0].line, 4);
  assert.equal(items[0].description, 'texto solto');
});

test('cada problema vem com a linha e nada é cortado', () => {
  const long = 'x'.repeat(201);
  const title = 't'.repeat(61);
  const doc = `## \ndesc\n## Sem texto\n## ${title}\nDescrição: ${long}\n## Ícone ruim\nÍcone: http://exemplo.com.br/a.png\nDescrição: ok\n## Acao\nDescrição: a\n## AÇÃO\nDescrição: b`;
  assert.deepEqual(messages(doc), [
    '1:Sem título.',
    '3:Sem descrição.',
    '4:Título com 61 caracteres; o máximo é 60.',
    '4:Descrição com 201 caracteres; o máximo é 200.',
    '7:Ícone inválido: use um link https://.',
    '11:Título repetido no documento (já está na linha 9).',
  ]);
  assert.equal(parseMedalDoc(doc).items[2].description.length, 201);
});

test('limites exatos passam; documento vazio e grande demais têm erro', () => {
  assert.deepEqual(messages(`## ${'t'.repeat(60)}\n${'x'.repeat(200)}`), []);
  assert.ok(parseMedalDoc('só texto').error);
  const many = Array.from({ length: 201 }, (_, i) => `## M${i}\nd`).join('\n');
  assert.match(parseMedalDoc(many).error ?? '', /201/);
});

process.exit(failed ? 1 : 0);
