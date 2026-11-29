/**
 * Transições de status/resposta das dúvidas. Puro: `npm run test:questions`.
 */
import assert from 'node:assert/strict';
import { nextQuestionState } from '../lib/questionState';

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

const ok = (r: ReturnType<typeof nextQuestionState>) => {
  assert.equal(r.ok, true, JSON.stringify(r));
  return r as Extract<typeof r, { ok: true }>;
};
const denied = (r: ReturnType<typeof nextQuestionState>, code: string) => {
  assert.equal(r.ok, false);
  assert.equal((r as { code: string }).code, code);
};

test('salvar resposta numa aberta vira respondida', () => {
  const r = ok(
    nextQuestionState({ answer: '', status: 'open' }, { answer: ' sim ' })
  );
  assert.equal(r.answer, 'sim');
  assert.equal(r.status, 'answered');
  assert.ok(r.answerChanged && r.statusChanged);
});

test('editar a resposta de uma aplicada volta para respondida', () => {
  const r = ok(
    nextQuestionState({ answer: 'a', status: 'applied' }, { answer: 'b' })
  );
  assert.equal(r.status, 'answered');
});

test('editar a resposta de uma respondida mantém respondida', () => {
  const r = ok(
    nextQuestionState({ answer: 'a', status: 'answered' }, { answer: 'b' })
  );
  assert.equal(r.status, 'answered');
  assert.equal(r.statusChanged, false);
});

test('resposta vazia volta para aberta', () => {
  const r = ok(
    nextQuestionState({ answer: 'a', status: 'applied' }, { answer: '   ' })
  );
  assert.equal(r.status, 'open');
  assert.equal(r.answer, '');
});

test('resposta vazia com status respondida é erro', () => {
  denied(
    nextQuestionState(
      { answer: 'a', status: 'answered' },
      { answer: '', status: 'answered' }
    ),
    'transition'
  );
});

test('respondida sem resposta é erro', () => {
  denied(
    nextQuestionState({ answer: '', status: 'open' }, { status: 'answered' }),
    'transition'
  );
});

test('aplicada só a partir de respondida', () => {
  denied(
    nextQuestionState({ answer: '', status: 'open' }, { status: 'applied' }),
    'transition'
  );
  denied(
    nextQuestionState({ answer: 'a', status: 'open' }, { status: 'applied' }),
    'transition'
  );
  assert.equal(
    ok(
      nextQuestionState(
        { answer: 'a', status: 'answered' },
        { status: 'applied' }
      )
    ).status,
    'applied'
  );
});

test('continuar aplicada não muda nada', () => {
  const r = ok(
    nextQuestionState({ answer: 'a', status: 'applied' }, { status: 'applied' })
  );
  assert.ok(!r.answerChanged && !r.statusChanged);
});

test('mudar a resposta e marcar aplicada junto é recusado', () => {
  denied(
    nextQuestionState(
      { answer: 'a', status: 'answered' },
      { answer: 'b', status: 'applied' }
    ),
    'transition'
  );
});

test('reabrir é permitido e guarda a resposta', () => {
  for (const status of ['answered', 'applied'] as const) {
    const r = ok(
      nextQuestionState({ answer: 'a', status }, { status: 'open' })
    );
    assert.equal(r.status, 'open');
    assert.equal(r.answer, 'a');
  }
  const back = ok(
    nextQuestionState(
      { answer: 'a', status: 'applied' },
      { status: 'answered' }
    )
  );
  assert.equal(back.status, 'answered');
});

test('limite de 4000 caracteres (depois de aparar)', () => {
  const at = 'x'.repeat(4000);
  ok(nextQuestionState({ answer: '', status: 'open' }, { answer: ` ${at} ` }));
  denied(
    nextQuestionState(
      { answer: '', status: 'open' },
      { answer: 'x'.repeat(4001) }
    ),
    'too-long'
  );
});

test('patch vazio ou igual não muda nada', () => {
  const same = ok(nextQuestionState({ answer: 'a', status: 'answered' }, {}));
  assert.ok(!same.answerChanged && !same.statusChanged);
  const equal = ok(
    nextQuestionState({ answer: 'a', status: 'answered' }, { answer: 'a ' })
  );
  assert.ok(!equal.answerChanged && !equal.statusChanged);
});

if (failed) process.exit(1);
console.log('questionState: tudo certo');
