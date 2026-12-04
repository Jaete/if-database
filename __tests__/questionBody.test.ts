/**
 * Corpo seguro das dúvidas: parser de whitelist. Puro: `npm run test:questions`.
 */
import assert from 'node:assert/strict';
import { parseQuestionBody, parseQuestionTable } from '../lib/questionBody';
import { bodyToPlainText } from '../lib/questionText';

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

test('texto simples com i, b e em.rec', () => {
  const [block] = parseQuestionBody(
    'Um <i>tal tipo</i> de <b>coisa</b> <em class="rec">Recomendado</em>.'
  );
  assert.deepEqual(block, {
    type: 'text',
    inline: [
      { text: 'Um ' },
      { text: 'tal tipo', italic: true },
      { text: ' de ' },
      { text: 'coisa', bold: true },
      { text: ' ' },
      { text: 'Recomendado', tag: 'rec' },
      { text: '.' },
    ],
  });
});

test('h4 vira heading', () => {
  assert.deepEqual(parseQuestionBody('<h4>Opções</h4>'), [
    { type: 'heading', text: 'Opções' },
  ]);
});

test('lista plain com negrito', () => {
  const [list] = parseQuestionBody(
    '<ul class="l"><li><b>(a)</b> Fica pendente</li><li>b</li></ul>'
  );
  assert.deepEqual(list, {
    type: 'list',
    variant: 'plain',
    items: [
      [{ text: '(a)', bold: true }, { text: ' Fica pendente' }],
      [{ text: 'b' }],
    ],
  });
});

test('lista chips', () => {
  const [list] = parseQuestionBody(
    '<ul class="l chips"><li>Conduto</li><li>lista defensiva</li></ul>'
  );
  assert.equal(list.type === 'list' && list.variant, 'chips');
  assert.equal(list.type === 'list' && list.items.length, 2);
});

test('lista pairs: esquerda, separador, direita', () => {
  const [list] = parseQuestionBody(
    '<ul class="l pairs"><li><span>Combate Montado</span><i>≈</i><span>Combatente Montado</span></li></ul>'
  );
  assert.deepEqual(list, {
    type: 'list',
    variant: 'pairs',
    items: [
      [
        [{ text: 'Combate Montado' }],
        [{ text: '≈' }],
        [{ text: 'Combatente Montado' }],
      ],
    ],
  });
});

test('blocos em sequência e entidades', () => {
  const blocks = parseQuestionBody(
    'Intro &amp; mais.<h4>T</h4><ul class="l"><li>x &lt; y</li></ul>'
  );
  assert.deepEqual(
    blocks.map((b) => b.type),
    ['text', 'heading', 'list']
  );
  assert.equal(bodyToPlainText(blocks), 'Intro & mais.\nT\n- x < y');
});

test('"<" solto é texto', () => {
  const [block] = parseQuestionBody('se a < b e 3 <= 4');
  assert.deepEqual(block, {
    type: 'text',
    inline: [{ text: 'se a < b e 3 <= 4' }],
  });
});

const rejects = [
  '<script>alert(1)</script>',
  '<img src=x onerror=alert(1)>',
  '<a href="http://x">link</a>',
  '<b style="color:red">x</b>',
  '<b onclick="x()">x</b>',
  '<ul class="l evil"><li>x</li></ul>',
  '<em class="outra">x</em>',
  '<em>x</em>',
  '<span class="c">x</span>',
  '<ul><li>x</li></ul>',
  '<b>sem fechar',
  '<b>x</i>',
  '<!-- c -->x',
  '<br/>',
  '<iframe src="x"></iframe>',
  '<ul class="l pairs"><li><span>só um</span></li></ul>',
];
for (const html of rejects) {
  test(`rejeita ${html}`, () => {
    assert.throws(() => parseQuestionBody(html), /Marcação não permitida/);
  });
}

test('tabela só texto', () => {
  const table = parseQuestionTable({
    head: ['A', 'B'],
    rows: [['1', '2']],
    note: 'nota',
  });
  assert.deepEqual(table, {
    head: ['A', 'B'],
    rows: [['1', '2']],
    note: 'nota',
  });
});

test('tabela rejeita marcação e linha torta', () => {
  assert.throws(() =>
    parseQuestionTable({ head: ['A'], rows: [['<b>x</b>']] })
  );
  assert.throws(() => parseQuestionTable({ head: ['A', 'B'], rows: [['1']] }));
  assert.throws(() => parseQuestionTable(null));
});

if (failed) process.exit(1);
console.log('questionBody: tudo certo');
