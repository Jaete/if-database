/**
 * The game text format, pure: `npx tsx __tests__/gameText.test.ts`. Made-up
 * texts only; no real rule text belongs in the repository.
 */
import assert from 'node:assert/strict';
import { fromBbcode, toBbcode } from '../lib/gameText/bbcode';
import { excerptOf } from '../lib/gameText/excerpt';
import { normalize } from '../lib/gameText/normalize';
import { parse, parseInline, type TBlock } from '../lib/gameText/parse';
import { plainOf, shortText, stripMarks } from '../lib/gameText/plain';

let passed = 0;
const test = (name: string, fn: () => void) => {
  try {
    fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (error) {
    console.log(`FAIL  ${name}`);
    console.log(error);
    process.exitCode = 1;
  }
};

/** A block in one string, so that each case reads in a line. */
const inline = (line: ReturnType<typeof parseInline>): string =>
  line
    .map((p) => {
      let text = p.text;
      if (p.href) text = `<a ${text}>`;
      if (p.code) text = `<code ${text}>`;
      if (p.italic) text = `<i ${text}>`;
      if (p.bold) text = `<b ${text}>`;
      return text;
    })
    .join('');
function show(block: TBlock): string {
  switch (block.type) {
    case 'p':
      return `p(${block.lines.map(inline).join('/')})`;
    case 'h2':
    case 'h3':
      return `${block.type}(${inline(block.inline)})`;
    case 'list': {
      const items = block.items.map((item) => {
        const box =
          item.checked === undefined ? '' : item.checked ? '[x]' : '[ ]';
        const value = item.value === undefined ? '' : `=${item.value} `;
        const subs = (item.sublists ?? []).map(show).join('');
        return `${value}${box}${item.lines.map(inline).join('/')}${subs}`;
      });
      const tag = block.ordered ? `ol${block.start}` : 'ul';
      return `${tag}(${items.join(';')})`;
    }
    case 'table':
      return `table(${[block.head, ...block.rows]
        .map((row) => row.map(inline).join('|'))
        .join(';')})`;
    case 'tableRef':
      return `ref(${block.index})`;
  }
}
const is = (text: string, expected: string, tables = 0) =>
  assert.equal(parse(text, tables).map(show).join(' '), expected);
const literal = (text: string) => is(text, `p(${text})`);

console.log('blocks');

test('parágrafo: linha em branco separa', () => is('a\n\nb', 'p(a) p(b)'));
test('quebra simples: nova linha no mesmo parágrafo', () =>
  is('a\nb', 'p(a/b)'));
test('várias linhas em branco contam como uma', () =>
  is('a\n\n\n \n\nb', 'p(a) p(b)'));
test('título e subtítulo', () =>
  is('## Um\ntexto\n### Dois', 'h2(Um) p(texto) h3(Dois)'));
test('lista com -, •, · e *', () => is('- a\n• b\n· c\n* d', 'ul(a;b;c;d)'));
test('sublista por -- ou 2 espaços, um nível só', () => {
  is('- a\n-- b\n- c', 'ul(aul(b);c)');
  is('- a\n  - b', 'ul(aul(b))');
  is('- a\n  - b\n      - c\n---- d', 'ul(aul(b;c;d))');
});
test('lista toda recuada não vira sublista', () =>
  is('  - a\n  - b', 'ul(a;b)'));
test('sublista numerada', () => is('- a\n  1. b\n  2. c', 'ul(aol1(b;c))'));
test('lista numerada a partir do número escrito', () => {
  is('3. a\n4) b', 'ol3(a;b)');
  is('1. a\n1. b\n7. c', 'ol1(a;=1 b;=7 c)');
});
test('lista logo após uma frase', () => is('Pode:\n- a', 'p(Pode:) ul(a)'));
test('item com várias linhas', () => is('- a\n  segue\n- b', 'ul(a/segue;b)'));
test('linha não recuada após um item vira parágrafo', () =>
  is('- a\nfim', 'ul(a) p(fim)'));
test('itens separados por uma linha em branco são a mesma lista', () =>
  is('- a\n\n- b\n\nfim', 'ul(a;b) p(fim)'));
test('caixa de marcar', () => is('- [ ] a\n- [x] b', 'ul([ ]a;[x]b)'));
test('tabela', () =>
  is(
    'antes\n| a | b |\n|---|:---:|\n| 1 | 2 |\n\ndepois',
    'p(antes) table(a|b;1|2) p(depois)'
  ));
test('tabela sem barras nas pontas', () =>
  is('a | b\n---|---\n1 | 2', 'table(a|b;1|2)'));
test('células a menos são completadas, a mais ficam na última', () => {
  is('a|b|c\n---|---|---\n1|2', 'table(a|b|c;1|2|)');
  is('a|b\n---|---\n1|2|3|4', 'table(a|b;1|2 | 3 | 4)');
  is('| a | b |\n|---|---|\n| 1 | 2', 'table(a|b;1|2)');
  is('a|b\n---|---\n| 2', 'table(a|b;|2)');
});
test('frase com | no meio, logo abaixo, não entra na tabela', () =>
  is(
    '| a | b |\n|---|---|\n| 1 | 2 |\nUse 3 | 4 aqui.',
    'table(a|b;1|2) p(Use 3 | 4 aqui.)'
  ));
test('sem a linha |---| continua texto', () => {
  literal('| a | b |');
  is('| a | b |\n| 1 | 2 |', 'p(| a | b |/| 1 | 2 |)');
});
test('tabela cadastrada no ponto do marcador', () =>
  is('a\n[[tabela:0]]\nb', 'p(a) ref(0) p(b)', 1));
test('marcador no meio da linha também quebra em bloco', () =>
  is('a [[tabela:0]] b', 'p(a) ref(0) p(b)', 1));
test('tabela sem marcador vai para o fim', () =>
  is('a [[tabela:1]]', 'p(a) ref(1) ref(0) ref(2)', 3));
test('referência a tabela inexistente fica marcada para a tela', () =>
  is('[[tabela:9]]', 'ref(9)'));
test('campo vazio ou só com espaços', () => {
  is('', '');
  is('  \n\n \t', '');
});
test('CRLF e tabulação são lidos', () => is('- a\r\n\t- b', 'ul(aul(b))'));

console.log('inline');

test('negrito e itálico', () =>
  is('**a** e *b*, ***c***', 'p(<b a> e <i b>, <b <i c>>)'));
test('itálico dentro de negrito', () =>
  is('**a *b* c**', 'p(<b a ><b <i b>><b  c>)'));
test('marcação sem par fica como texto', () => {
  literal('**texto');
  literal('texto*');
  literal('a ** b');
  literal('**** e **a*');
  is('**a *b** c*', 'p(<b a *b> c*)');
});
test('ênfase só em borda de palavra', () => {
  literal('d6*2 e d8*3');
  literal('2 * 3 * 4');
  literal('**PV:**10');
  literal('Ataque*, depois*');
  is('(**PV:**) 10', 'p((<b PV:>) 10)');
});
test('ênfase vale dentro de uma linha', () => is('**a\nb**', 'p(**a/b**)'));
test('link sem a pontuação final', () => {
  is('veja https://a.com/x_y.', 'p(veja <a https://a.com/x_y>.)');
  is('(http://a.com/b_(c))', 'p((<a http://a.com/b_(c)>))');
  is('**https://a.com**', 'p(<b <a https://a.com>>)');
  literal('ftp://a.com https://');
});
test('código', () => {
  is('`nome_do_*arquivo*` ok', 'p(<code nome_do_*arquivo*> ok)');
  literal('``` e `a');
});
test('HTML nunca é interpretado', () => literal('<b>a</b> &amp;'));

console.log('texto comum');

test('o que continua sendo texto', () => {
  for (const text of [
    '-2 no ataque',
    '− 1 PC',
    '— diálogo',
    'Rótulo: texto',
    'LINHA EM MAIÚSCULAS',
    'd6, 2d8+3, → >= × máx(4, …) [n]',
    '_texto_',
    'um # no meio | e outro',
    '(1) a (2) b',
    '> texto',
    '---',
    '```',
    '#### x',
    '# x',
  ]) {
    literal(text);
  }
  is('## ', 'p(##)');
});

console.log('sem marcas');

test('plainOf tira a marcação e mantém as linhas', () => {
  assert.equal(
    plainOf('## T\n**Mana**: *1*\n- a\n  3. b\n\nfim [[tabela:0]]'),
    'T\nMana: 1\na\n3. b\nfim'
  );
  assert.equal(plainOf('x|y\n---|---\n1|2'), 'x y\n1 2');
});
test('plainOf não muda texto sem marcação', () => {
  const text = 'Escolha uma técnica geral conhecida.\nFOR; falha: cai.';
  assert.equal(plainOf(text), text);
});
test('stripMarks: uma linha só, para campos curtos', () => {
  assert.equal(stripMarks('**2 PC**,\n *fixo*'), '2 PC, fixo');
  assert.equal(stripMarks('d6*2'), 'd6*2');
});
test('a busca encontra a palavra em negrito', () =>
  assert.ok(plainOf('gasta **Mana** agora').includes('gasta Mana agora')));

console.log('colagem e BBCode');

test('normalize: CRLF, tabulação e espaço sem quebra', () =>
  assert.equal(normalize('a\u00a0b\r\n\t- c\td'), 'a b\n  - c d'));
test('normalize mantém •, que já vira lista', () => {
  assert.equal(normalize('•\ta\n· b'), '• a\n· b');
  is(normalize('•\ta\n· b'), 'ul(a;b)');
});
test('fórum: [b], [i], [list], [*]', () => {
  assert.equal(fromBbcode('[b]a[/b] [i]b[/i]'), '**a** *b*');
  assert.equal(fromBbcode('[B][i]a[/i][/B]'), '***a***');
  assert.equal(fromBbcode('[b]a[/b][b]b[/b]'), '**ab**');
  assert.equal(fromBbcode('[b]PV: [/b]10'), '**PV:** 10');
  assert.equal(fromBbcode('[b]PV:[/b]10'), '**PV:** 10');
  assert.equal(fromBbcode('[b]um\ndois[/b]'), '**um**\n**dois**');
  assert.equal(
    fromBbcode('Pode:[list][*]a[*]b[/list]fim'),
    'Pode:\n\n- a\n- b\n\nfim'
  );
  assert.equal(
    fromBbcode('[list=1]\n[*]a\nsegue\n[*]b\n[list]\n[*]c\n[/list]\n[/list]'),
    '1. a\n  segue\n2. b\n  - c'
  );
});
test('BBCode sem par, desconhecido ou dentro de palavra fica como texto', () => {
  for (const text of [
    '[b]a',
    '[u]a[/u] [color=red]b[/color]',
    'pa[b]lav[/b]ra',
    '[list] sem itens',
    'a[/list]',
  ]) {
    assert.equal(fromBbcode(text), text);
  }
});
test('normalizar duas vezes não muda nada', () => {
  for (const text of [
    '[b]a[/b]\r\n[list][*][i]b[/i][/list]\tc',
    'x[b][i]y[/i][/b]',
    '[*]solto\n\noutro',
    'a[i]b[/i] [b]c[/b]',
  ]) {
    assert.equal(normalize(normalize(text)), normalize(text));
  }
});
test('toBbcode para o post', () => {
  assert.equal(
    toBbcode('## T\n**a *b*** c\n\n- d\n-- e\n\n1. f'),
    '[b]T[/b]\n\n[b]a [i]b[/i][/b] c\n\n[list]\n[*]d\n[list]\n[*]e\n[/list]\n[/list]\n\n[list=1]\n[*]f\n[/list]'
  );
  assert.equal(toBbcode('3. a\n4. b'), '3. a\n4. b');
  assert.equal(
    toBbcode('x [[tabela:0]]', [{ head: ['a'], rows: [['**1**']] }]),
    'x\n\n[table]\n[tr][th]a[/th][/tr]\n[tr][td][b]1[/b][/td][/tr]\n[/table]'
  );
  assert.equal(toBbcode('[[tabela:4]]'), '');
});
test('ida e volta do BBCode', () => {
  const text = '**a** *b*\nc\n\n- d\n  - e\n- f';
  assert.equal(fromBbcode(toBbcode(text)), text);
});
test('trecho corta entre blocos', () => {
  const cut = excerptOf(parse('um dois\n\n## T\n\n- três quatro cinco'), 10);
  assert.equal(cut.truncated, true);
  assert.deepEqual(cut.blocks, parse('um dois'));
  assert.equal(excerptOf(parse('curto'), 100).truncated, false);
});
test('trecho de parágrafo longo corta em frase ou palavra', () => {
  const text = (value: string, limit: number) =>
    excerptOf(parse(value), limit)
      .blocks.flatMap((b) => (b.type === 'p' ? b.lines.flat() : []))
      .map((part) => part.text)
      .join('');
  assert.equal(text('**Um dois.** Três quatro cinco', 12), 'Um dois.');
  assert.equal(text('palavra outra mais uma', 16), 'palavra outra…');
});
test('campo curto só muda quando tem marca', () => {
  assert.equal(shortText('Nome  duplo'), 'Nome  duplo');
  assert.equal(shortText('**a**\n- b'), 'a b');
});

console.log(`\n${passed} passed`);
