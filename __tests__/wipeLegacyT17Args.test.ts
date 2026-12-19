import assert from 'node:assert/strict';
import { parseArgs } from '../scripts/wipeLegacyT17Args';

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

const err = (argv: string[]) => {
  const r = parseArgs(argv);
  assert.equal(r.ok, false, `esperava erro para ${argv.join(' ')}`);
  return r.ok ? '' : r.message;
};
const good = (argv: string[]) => {
  const r = parseArgs(argv);
  assert.equal(r.ok, true, `esperava sucesso para ${argv.join(' ')}`);
  if (!r.ok) throw new Error('unreachable');
  return r.opts;
};

test('--apply --restore sem valor é erro', () => {
  assert.match(err(['--apply', '--restore']), /--restore precisa do caminho/);
});

test('--restore seguido de flag é erro (valor começando com --)', () => {
  assert.match(err(['--restore', '--apply']), /--restore precisa do caminho/);
});

test('--restore com caminho válido parseia', () => {
  const o = good(['--restore', '/tmp/x.json']);
  assert.equal(o.restoreFile, '/tmp/x.json');
  assert.equal(o.apply, false);
});

test('--restore <arquivo> --apply parseia com apply', () => {
  const o = good(['--restore', 'a.json', '--apply']);
  assert.equal(o.restoreFile, 'a.json');
  assert.equal(o.apply, true);
});

test('--backup-dir sem valor é erro', () => {
  assert.match(err(['--apply', '--backup-dir']), /--backup-dir precisa/);
});

test('--backup-dir seguido de flag é erro', () => {
  assert.match(err(['--backup-dir', '--apply']), /--backup-dir precisa/);
});

test('--backup-dir com valor parseia', () => {
  assert.equal(good(['--backup-dir', '/bk']).backupDir, '/bk');
});

test('--expect-items abc é erro', () => {
  assert.match(
    err(['--expect-items', 'abc']),
    /--expect-items precisa de um inteiro/
  );
});

test('--expect-items sem valor é erro', () => {
  assert.match(err(['--expect-items']), /--expect-items precisa de um inteiro/);
});

test('--expect-items -3 e 1.5 são erro', () => {
  err(['--expect-items', '-3']);
  err(['--expect-items', '1.5']);
});

test('--expect-categories seguido de flag é erro', () => {
  assert.match(
    err(['--expect-categories', '--apply']),
    /--expect-categories precisa de um inteiro/
  );
});

test('--expect-categories 19 --expect-items 155 parseiam como números', () => {
  const o = good(['--expect-categories', '19', '--expect-items', '155']);
  assert.equal(o.expectCategories, 19);
  assert.equal(o.expectItems, 155);
});

test('--expect-items 0 é válido', () => {
  assert.equal(good(['--expect-items', '0']).expectItems, 0);
});

test('sem argumentos: dry-run com defaults', () => {
  const o = good([]);
  assert.equal(o.apply, false);
  assert.equal(o.allowNoTransaction, false);
  assert.equal(o.restoreFile, undefined);
  assert.equal(o.backupDir, undefined);
});

test('--apply --allow-no-transaction parseia', () => {
  const o = good(['--apply', '--allow-no-transaction']);
  assert.equal(o.apply, true);
  assert.equal(o.allowNoTransaction, true);
});

test('--shops parseia a lista', () => {
  assert.deepEqual(good(['--shops', 't18,t20']).shops, ['t18', 't20']);
  assert.equal(good([]).shops, undefined);
});

test('--shops inválido é erro (vazio, t17, repetido, texto)', () => {
  assert.match(err(['--shops']), /--shops precisa/);
  assert.match(err(['--shops', '--apply']), /--shops precisa/);
  assert.match(err(['--shops', 't17']), /só tópicos do fórum/);
  assert.match(err(['--shops', 't18,app']), /só tópicos do fórum/);
  assert.match(err(['--shops', 't18,t18']), /repetida/);
});

test('--expect-<loja>-items/categories por loja', () => {
  const o = good([
    '--shops',
    't20,t24',
    '--expect-t20-items',
    '70',
    '--expect-t24-categories',
    '3',
  ]);
  assert.deepEqual(o.expectShops, {
    t20: { items: 70 },
    t24: { categories: 3 },
  });
});

test('--expect-<loja>-* exige a loja em --shops e inteiro', () => {
  assert.match(err(['--expect-t20-items', '1']), /só vale com t20/);
  assert.match(
    err(['--shops', 't18', '--expect-t20-items', '1']),
    /só vale com t20/
  );
  assert.match(
    err(['--shops', 't20', '--expect-t20-items', 'x']),
    /precisa de um inteiro/
  );
});

if (failed) process.exit(1);
console.log('wipeLegacyT17Args: ok');
