/**
 * Quem acessa as dúvidas. Puro: `npm run test:questions`.
 */
import assert from 'node:assert/strict';
import { allowedQuestionUsers, canUseQuestions } from '../lib/questionAccess';

let failed = 0;
const test = (name: string, fn: () => void) => {
  const saved = process.env.QUESTIONS_ALLOWED_USERS;
  try {
    delete process.env.QUESTIONS_ALLOWED_USERS;
    fn();
    console.log(`  ok  ${name}`);
  } catch (e) {
    failed += 1;
    console.error(`FAIL  ${name}\n`, e);
  } finally {
    if (saved === undefined) delete process.env.QUESTIONS_ALLOWED_USERS;
    else process.env.QUESTIONS_ALLOWED_USERS = saved;
  }
};

test('jaete e Nocturne admin passam', () => {
  assert.equal(canUseQuestions({ username: 'jaete', role: 'admin' }), true);
  assert.equal(canUseQuestions({ username: 'Nocturne', role: 'admin' }), true);
});

test('outro admin nega', () => {
  assert.equal(canUseQuestions({ username: 'outro', role: 'admin' }), false);
});

test('nome com outra caixa nega', () => {
  assert.equal(canUseQuestions({ username: 'nocturne', role: 'admin' }), false);
});

test('viewer da lista nega (exige staff)', () => {
  assert.equal(
    canUseQuestions({ username: 'Nocturne', role: 'viewer' }),
    false
  );
});

test('sem sessão nega', () => {
  assert.equal(canUseQuestions(null), false);
  assert.equal(canUseQuestions(undefined), false);
});

test('variável vazia nega todos', () => {
  process.env.QUESTIONS_ALLOWED_USERS = '';
  assert.deepEqual(allowedQuestionUsers(), []);
  assert.equal(canUseQuestions({ username: 'jaete', role: 'admin' }), false);
});

test('variável customizada vale no lugar do padrão', () => {
  process.env.QUESTIONS_ALLOWED_USERS = ' ana , bia ';
  assert.equal(canUseQuestions({ username: 'ana', role: 'editor' }), true);
  assert.equal(canUseQuestions({ username: 'bia', role: 'admin' }), true);
  assert.equal(canUseQuestions({ username: 'jaete', role: 'admin' }), false);
});

if (failed) process.exit(1);
console.log('questionAccess: tudo certo');
