/** Conteúdo da tela inicial: gravação estrita, leitura tolerante. */
import assert from 'node:assert/strict';
import { HOME_DEFAULTS } from '../lib/homeContent';
import { readHomeContent, validateHomeContent } from '../lib/homeValidate';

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

// Loosely typed on purpose: the cases below break the shape.
/* eslint-disable @typescript-eslint/no-explicit-any */
const sample = (): any => structuredClone(HOME_DEFAULTS);

const pathsOf = (input: unknown) => {
  const result = validateHomeContent(input);
  return result.ok ? [] : result.errors.map((error) => error.path);
};

test('o padrão é válido e volta igual', () => {
  const result = validateHomeContent(sample());
  assert.equal(result.ok, true);
  assert.deepEqual(result.ok && result.content, HOME_DEFAULTS);
});

test('arredonda para uma casa decimal', () => {
  const input = sample();
  input.plates.mundo = { x: 33.3333, y: 66.66 };
  assert.deepEqual(readHomeContent(input).plates.mundo, { x: 33.3, y: 66.7 });
});

test('recusa NaN, infinito, texto e fora do limite', () => {
  for (const x of [NaN, Infinity, '50', null, 1.9, 98.1]) {
    const input = sample();
    input.plates.conta.x = x;
    assert.deepEqual(pathsOf(input), ['plates.conta.x'], String(x));
  }
  const low = sample();
  low.plates.conta.y = 9.9;
  assert.deepEqual(pathsOf(low), ['plates.conta.y']);
});

test('aceita os limites; o enquadramento vai de 0 a 100', () => {
  const input = sample();
  input.plates.conta = { x: 2, y: 10 };
  input.plates.admin = { x: 98, y: 100 };
  input.background.focus = { x: 0, y: 100 };
  assert.deepEqual(pathsOf(input), []);
});

test('recusa chave extra ou faltando', () => {
  const extra = sample();
  extra.plates.loja = { x: 50, y: 50 };
  extra.background.zoom = 2;
  assert.deepEqual(pathsOf(extra), ['background.zoom', 'plates.loja']);

  const missing = sample();
  delete missing.plates.admin;
  assert.deepEqual(pathsOf(missing), [
    'plates.admin',
    'plates.admin.x',
    'plates.admin.y',
  ]);
});

test('imagem: só arte do app ou envio', () => {
  for (const image of [
    'https://example.com/a.png',
    'javascript:alert(1)',
    '//example.com/a.png',
    '/portal/nao-existe.webp',
    '',
  ]) {
    const input = sample();
    input.background.image = image;
    assert.deepEqual(pathsOf(input), ['background.image'], image);
    assert.equal(
      readHomeContent(input).background.image,
      HOME_DEFAULTS.background.image
    );
  }
  const uploaded = sample();
  uploaded.background.image = `/api/images/${'a'.repeat(24)}`;
  assert.deepEqual(pathsOf(uploaded), []);
});

test('leitura completa documento parcial e descarta chave desconhecida', () => {
  const content = readHomeContent({
    plates: { mundo: { x: 40 }, loja: { x: 1, y: 1 } },
  });
  assert.deepEqual(content.plates.mundo, {
    x: 40,
    y: HOME_DEFAULTS.plates.mundo.y,
  });
  assert.deepEqual(content.plates.admin, HOME_DEFAULTS.plates.admin);
  assert.equal('loja' in content.plates, false);
  assert.deepEqual(content.background, HOME_DEFAULTS.background);
});

test('leitura nunca falha com lixo', () => {
  for (const input of [undefined, null, 1, 'x', []]) {
    assert.deepEqual(readHomeContent(input), HOME_DEFAULTS);
    assert.equal(validateHomeContent(input).ok, false);
  }
});
test('the tip side: up is kept, down is dropped, others are refused', () => {
  const input = structuredClone(HOME_DEFAULTS) as any;
  input.plates.conta.tip = 'up';
  input.plates.admin.tip = 'down';
  const content = readHomeContent(input);
  assert.equal(content.plates.conta.tip, 'up');
  assert.equal('tip' in content.plates.admin, false);
  input.plates.conta.tip = 'left';
  assert.deepEqual(pathsOf(input), ['plates.conta.tip']);
});

process.exit(failed ? 1 : 0);
