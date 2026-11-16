/**
 * Escolhas pendentes da ficha (concessão `oneOf` e característica com `choice`
 * de um nível já alcançado), só puras: `npm run test:pendingpicks`.
 */
import assert from 'node:assert/strict';
import {
  LOCKED_REASON_MIN,
  checkGrantNames,
  derivePendingFeaturePicks,
} from '../lib/pendingPicks';
import {
  checkAnswers,
  checkStaffPicksAgainst,
  parseAnswers,
  PendingPickError,
  type IPendingState,
} from '../services/pendingPicks.service';
import type { IPlanGrant } from '../lib/levelUp';
import type { IClassFeature, IClassLevel } from '../db/classes/class.d';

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

const opt = (name: string, requiresPrerequisite = false) => ({
  name,
  requiresPrerequisite,
});

const levels = [
  { level: 1, grants: [{ options: [opt('Armeiro')] }] },
  { level: 2, grants: [{ options: [opt('Ação Surta')] }] },
  { level: 3, grants: [{ options: [opt('Armeiro (escolha 1)')] }] },
  {
    level: 4,
    // Mais de uma opção é escolha da tabela, não característica ganha.
    grants: [{ options: [opt('Armeiro'), opt('Ação Surta')] }],
  },
  { level: 5, grants: [{ options: [opt('Armeiro', true)] }] },
] as unknown as IClassLevel[];

const features = [
  {
    name: 'Armeiro',
    choice: { label: 'Arma inicial', options: ['Pistola', 'Rifle'] },
  },
  { name: 'Ação Surta' },
] as unknown as IClassFeature[];
const klass = { levels, features };
const key = 'armeiro';

console.log('derivePendingFeaturePicks');

test('característica com choice ganha e sem resposta fica pendente', () => {
  const [one, ...rest] = derivePendingFeaturePicks(
    { level: 2, featurePicks: [] },
    klass
  );
  assert.equal(rest.length, 0);
  assert.equal(one.feature, key);
  assert.equal(one.level, 1);
  assert.equal(one.label, 'Arma inicial');
  assert.deepEqual(one.options, ['Pistola', 'Rifle']);
  assert.equal(one.freeText, false);
});

test('característica sem choice e nível ainda não alcançado não entram', () => {
  assert.deepEqual(
    derivePendingFeaturePicks({ level: 1, featurePicks: [] }, klass).map(
      (p) => p.level
    ),
    [1]
  );
  assert.equal(
    derivePendingFeaturePicks({ level: 2, featurePicks: [] }, klass).some(
      (p) => p.name === 'Ação Surta'
    ),
    false
  );
});

test('respondida no mesmo nível sai da lista', () => {
  assert.deepEqual(
    derivePendingFeaturePicks(
      {
        level: 2,
        featurePicks: [{ feature: key, value: 'Pistola', level: 1 }],
      },
      klass
    ),
    []
  );
});

test('o nível da resposta conta: reaparecer num nível mais alto pede de novo', () => {
  const pending = derivePendingFeaturePicks(
    { level: 3, featurePicks: [{ feature: key, value: 'Pistola', level: 1 }] },
    klass
  );
  assert.deepEqual(
    pending.map((p) => [p.feature, p.level]),
    [[key, 3]]
  );
});

test('opção que exige pré-requisito e célula de várias opções não valem', () => {
  const pending = derivePendingFeaturePicks(
    { level: 5, featurePicks: [] },
    klass
  );
  assert.deepEqual(
    pending.map((p) => p.level),
    [1, 3]
  );
});

test('sem classe ou sem choice nenhum: nada pendente', () => {
  assert.deepEqual(
    derivePendingFeaturePicks({ level: 9, featurePicks: [] }, null),
    []
  );
  assert.deepEqual(
    derivePendingFeaturePicks(
      { level: 9 },
      { levels, features: [{ name: 'Armeiro' }] as IClassFeature[] }
    ),
    []
  );
});

console.log('checkGrantNames');

const plan: IPlanGrant = {
  id: 'feature:atirador:estilo#g1',
  origin: 'Estilo do Atirador',
  need: 1,
  options: [
    { name: 'Pontaria', description: '', ok: true, missing: [] },
    { name: 'Saque Rápido', description: '', ok: false, missing: ['nível 5'] },
    {
      name: 'Fora do Catálogo',
      description: '',
      offCatalog: true,
      ok: true,
      missing: [],
    },
  ],
};

test('opção livre passa; fora do catálogo passa pelo nome', () => {
  assert.deepEqual(checkGrantNames(plan, ['Pontaria'], false), {
    ok: true,
    locked: [],
  });
  assert.equal(checkGrantNames(plan, ['Fora do Catálogo'], false).ok, true);
});

test('opção travada: recusada para o dono, aceita (e marcada) para a staff', () => {
  assert.deepEqual(checkGrantNames(plan, ['Saque Rápido'], false), {
    ok: false,
    reason: 'invalid',
    name: 'Saque Rápido',
  });
  assert.deepEqual(checkGrantNames(plan, ['Saque Rápido'], true), {
    ok: true,
    locked: ['Saque Rápido'],
  });
});

test('nome fora das opções, repetido e contagem errada são recusados', () => {
  assert.equal(checkGrantNames(plan, ['Inventado'], true).ok, false);
  const two = { ...plan, need: 2 };
  assert.deepEqual(checkGrantNames(two, ['Pontaria', 'Pontaria'], true), {
    ok: false,
    reason: 'invalid',
    name: 'Pontaria',
  });
  assert.deepEqual(
    checkGrantNames(plan, ['Pontaria', 'Fora do Catálogo'], true),
    {
      ok: false,
      reason: 'count',
    }
  );
  assert.deepEqual(checkGrantNames(plan, [], true), {
    ok: false,
    reason: 'count',
  });
});

console.log('checkAnswers');

const state = {
  player: { _id: 'x' },
  level: 4,
  grants: [{ ...plan, level: 1 }],
  features: derivePendingFeaturePicks({ level: 2, featurePicks: [] }, klass),
  storedGrantPicks: [],
  storedFeaturePicks: [],
} as unknown as IPendingState;

const refuses = (fn: () => unknown, status?: number) => {
  try {
    fn();
  } catch (e) {
    assert.ok(e instanceof PendingPickError);
    if (status) assert.equal(e.status, status);
    return;
  }
  assert.fail('devia recusar');
};

test('grava no formato do selo, com o nível da origem (não o da ficha)', () => {
  const out = checkAnswers(
    state,
    {
      grants: [{ grant: plan.id, names: ['Pontaria'] }],
      features: [{ feature: key, value: ' Rifle ' }],
    },
    false
  );
  assert.deepEqual(out.grantPicks, [
    { grant: plan.id, name: 'Pontaria', level: 1 },
  ]);
  assert.deepEqual(out.featurePicks, [
    { feature: key, value: 'Rifle', level: 1 },
  ]);
  assert.deepEqual(out.locked, []);
});

test('dono não escolhe opção travada; staff sim, e ela vem em `locked`', () => {
  const answers = {
    grants: [{ grant: plan.id, names: ['Saque Rápido'] }],
    features: [],
  };
  refuses(() => checkAnswers(state, answers, false));
  assert.deepEqual(checkAnswers(state, answers, true).locked, [
    { origin: 'Estilo do Atirador', name: 'Saque Rápido' },
  ]);
});

test('concessão ou característica que não está pendente é recusada (409)', () => {
  refuses(
    () =>
      checkAnswers(
        state,
        { grants: [{ grant: 'outra#g', names: ['Pontaria'] }], features: [] },
        true
      ),
    409
  );
  refuses(
    () =>
      checkAnswers(
        state,
        { grants: [], features: [{ feature: 'acao-surta', value: 'x' }] },
        true
      ),
    409
  );
  // Já respondida: some do pendente, então responder de novo é recusado.
  refuses(
    () =>
      checkAnswers(
        { ...state, features: [] },
        { grants: [], features: [{ feature: key, value: 'Rifle' }] },
        true
      ),
    409
  );
});

test('escolha a mais, repetida na mesma concessão ou valor fora da lista', () => {
  refuses(() =>
    checkAnswers(
      state,
      {
        grants: [{ grant: plan.id, names: ['Pontaria', 'Fora do Catálogo'] }],
        features: [],
      },
      true
    )
  );
  refuses(() =>
    checkAnswers(
      state,
      {
        grants: [
          { grant: plan.id, names: ['Pontaria'] },
          { grant: plan.id, names: ['Pontaria'] },
        ],
        features: [],
      },
      true
    )
  );
  refuses(() =>
    checkAnswers(
      state,
      { grants: [], features: [{ feature: key, value: 'Canhão' }] },
      false
    )
  );
});

test('parseAnswers exige algo e normaliza tipos', () => {
  refuses(() => parseAnswers({}));
  refuses(() => parseAnswers(null));
  assert.deepEqual(
    parseAnswers({
      grants: [{ grant: 'a', names: ['x', 3] }],
      features: [{ feature: 7, value: 'v' }],
    }),
    {
      grants: [{ grant: 'a', names: ['x', ''] }],
      features: [{ feature: '', value: 'v' }],
    }
  );
});

console.log('checkStaffPicksAgainst (rascunho da staff)');

const saved = { grant: 'velha#g', name: 'Selado', level: 1 };
const staffState = {
  ...state,
  storedGrantPicks: [saved],
} as unknown as IPendingState;
const draftGrant = (name: string, reason?: string) => ({
  grant: plan.id,
  name,
  level: 1,
  ...(reason === undefined ? {} : { reason }),
});

test('rascunho sem as listas não é conferido', () => {
  assert.equal(checkStaffPicksAgainst(staffState, {}), null);
});

test('acrescenta a escolha pendente, mantém as gravadas e ignora o nível do cliente', () => {
  const out = checkStaffPicksAgainst(staffState, {
    grantPicks: [saved, { ...draftGrant('Pontaria'), level: 99 }],
  });
  assert.deepEqual(out?.grantPicks, [
    saved,
    { grant: plan.id, name: 'Pontaria', level: 1 },
  ]);
  assert.equal(out?.reason, undefined);
});

test('o motivo transitório não é gravado e opção travada o exige', () => {
  refuses(
    () =>
      checkStaffPicksAgainst(staffState, {
        grantPicks: [saved, draftGrant('Saque Rápido')],
      }),
    400
  );
  refuses(() =>
    checkStaffPicksAgainst(staffState, {
      grantPicks: [
        saved,
        draftGrant('Saque Rápido', 'x'.repeat(LOCKED_REASON_MIN - 1)),
      ],
    })
  );
  const out = checkStaffPicksAgainst(staffState, {
    grantPicks: [saved, draftGrant('Saque Rápido', 'Combinado com o mestre')],
  });
  assert.deepEqual(out?.grantPicks?.[1], {
    grant: plan.id,
    name: 'Saque Rápido',
    level: 1,
  });
  assert.match(out?.reason ?? '', /Saque Rápido.*Combinado com o mestre/);
});

test('remover ou trocar uma escolha já gravada é recusado (409)', () => {
  refuses(
    () =>
      checkStaffPicksAgainst(staffState, {
        grantPicks: [draftGrant('Pontaria')],
      }),
    409
  );
  refuses(
    () =>
      checkStaffPicksAgainst(staffState, {
        grantPicks: [{ ...saved, name: 'Outro' }, draftGrant('Pontaria')],
      }),
    409
  );
});

test('característica: grava com o nível da origem e recusa valor fora da lista', () => {
  const out = checkStaffPicksAgainst(staffState, {
    featurePicks: [{ feature: key, value: 'Pistola', level: 7 }],
  });
  assert.deepEqual(out?.featurePicks, [
    { feature: key, value: 'Pistola', level: 1 },
  ]);
  assert.equal(out?.grantPicks, undefined);
  refuses(() =>
    checkStaffPicksAgainst(staffState, {
      featurePicks: [{ feature: key, value: 'Canhão', level: 1 }],
    })
  );
});

test('o motivo mínimo é um número positivo', () => {
  assert.ok(LOCKED_REASON_MIN > 0);
});

if (failed > 0) {
  console.error(`${failed} falha(s)`);
  process.exit(1);
}
console.log('ok');
process.exit(0);
