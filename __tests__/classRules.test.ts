/** Pure rules of the classes 2.0. `npx tsx __tests__/classRules.test.ts` */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildClassDoc, type IClassOverlay } from '../lib/classDoc';
import { awaitedAbilities } from '../lib/classRules/eligibility';
import {
  type IClassSheet,
  type TRulesResult,
  applyConChange,
  applyPoolChange,
  archetypeOptions,
  canCloseLevel,
  chooseArchetype,
  dueChoices,
  fixedHpGain,
  grantedPowers,
  hitDieSides,
  maxHp,
  maxPool,
  openSlots,
  pickChoice,
  pickTechnique,
  retrain,
  sheetPendings,
  sheetWarnings,
  slotLevels,
  techniqueCatalog,
  universalGains,
  validateSheet,
  optionStates,
} from '../lib/classRules';
import { NONE_KNOWN_GENERAL, optionSetOf } from '../lib/classRules/options';
import { buildKitSheet } from '../lib/classRules/sheetView';
import { judgeChoice, judgeTechnique } from '../lib/kitDraft';
import { modifierOf } from '../lib/stats';
import { kit } from './fixtures/classRules/kit';

let passed = 0;
const test = (name: string, fn: () => void) => {
  try {
    fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (error) {
    console.error(`FAIL  ${name}\n`, error);
    process.exitCode = 1;
  }
};

const sheet = (level: number, extra: Partial<IClassSheet> = {}) =>
  ({
    level,
    race: { race: 'humanos' },
    techniques: [],
    choices: [],
    ...extra,
  }) as IClassSheet;

const ok = (result: TRulesResult) => {
  if (!result.ok) assert.fail(result.errors.join(' | '));
  return result.sheet;
};
const refused = (result: TRulesResult, message: RegExp) => {
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.errors.join(' | '), message);
};

/** Fills every open slot with general techniques, in order. */
const fill = (start: IClassSheet) =>
  openSlots(kit, start).reduce(
    (current, slotLevel) =>
      ok(
        pickTechnique(kit, current, {
          slotLevel,
          powerId: `geral-${current.techniques.length}`,
        })
      ),
    start
  );

const ids = (list: { id: string }[]) => list.map((p) => p.id);
const archetypeState = (s: IClassSheet, id: string) =>
  archetypeOptions(kit, s).find((a) => a.archetype.id === id)!;

test('nove vagas de técnica no nível 20, teto de nível 20', () => {
  assert.deepEqual(slotLevels(kit, 20), [1, 1, 2, 5, 7, 11, 13, 17, 18]);
  assert.equal(slotLevels(kit, 35).length, 9);
  assert.equal(fill(sheet(20)).techniques.length, 9);
});

test('atributos e talento, os dois, em 4/8/12/16/20', () => {
  assert.deepEqual(universalGains(kit, 3), {
    abilityScorePoints: 0,
    generalTalents: 0,
  });
  assert.deepEqual(universalGains(kit, 20), {
    abilityScorePoints: 10,
    generalTalents: 5,
  });
});

test('arquétipo não antes do nível 3 e adiável', () => {
  refused(chooseArchetype(kit, sheet(2), 'livre'), /nível 3/);
  const deferred = fill(sheet(10));
  assert.ok(canCloseLevel(kit, deferred));
  assert.equal(sheetPendings(kit, deferred)[0].kind, 'archetype');
});

test('adiado até o 10: marcos 3, 6 e 10 uma vez, sem os posteriores', () => {
  const before = sheet(10);
  assert.deepEqual(ids(grantedPowers(kit, before)), ['base-1', 'base-9']);
  const after = ok(chooseArchetype(kit, before, 'livre'));
  assert.deepEqual(
    ids(grantedPowers(kit, after)).filter((id) => id.startsWith('livre')),
    ['livre-3', 'livre-6', 'livre-10']
  );
  refused(chooseArchetype(kit, after, 'feral'), /troca livre/);
});

test('retreinamento respeita o nível da vaga e só acontece uma vez', () => {
  const start = fill(sheet(10));
  const at = (index: number, powerId: string) =>
    start.techniques.map((t, i) =>
      i === index ? { slotLevel: t.slotLevel, powerId } : t
    );
  refused(
    chooseArchetype(kit, start, 'livre', { retrain: at(0, 'exclusiva-7') }),
    /Requer nível 7/
  );
  const done = ok(
    chooseArchetype(kit, start, 'livre', { retrain: at(4, 'exclusiva-7') })
  );
  assert.equal(done.techniques[4].acquiredAtLevel, 7);
  assert.deepEqual(sheetWarnings(kit, done), []);
  refused(retrain(kit, done, done.techniques), /não está mais disponível/);
});

test('vaga 1 ou 2 aceita a exclusiva de nível 3, e só ela', () => {
  const start = fill(sheet(10));
  for (const index of [0, 2]) {
    const done = ok(
      chooseArchetype(kit, start, 'livre', {
        retrain: start.techniques.map((t, i) =>
          i === index ? { slotLevel: t.slotLevel, powerId: 'exclusiva' } : t
        ),
      })
    );
    assert.equal(
      done.techniques[index].acquiredAtLevel,
      done.techniques[index].slotLevel
    );
    assert.deepEqual(validateSheet(kit, done), []);
  }
  const free = ok(chooseArchetype(kit, sheet(10), 'livre'));
  refused(
    pickTechnique(kit, free, { slotLevel: 1, powerId: 'avancada' }),
    /Requer nível 11/
  );
  refused(
    pickTechnique(kit, sheet(2), { slotLevel: 1, powerId: 'exclusiva' }),
    /arquétipo livre/
  );
  // A higher technique does not count as learned in a low slot.
  assert.match(
    validateSheet(kit, {
      ...free,
      techniques: [
        { slotLevel: 1, powerId: 'exclusiva-7', acquiredAtLevel: 10 },
      ],
    }).join(),
    /Requer nível 7/
  );
});

test('retreinamento recusado depois de dispensado, e vagas são as mesmas', () => {
  const start = fill(sheet(5));
  const kept = ok(chooseArchetype(kit, start, 'livre'));
  refused(retrain(kit, kept, kept.techniques), /não está mais disponível/);
  refused(
    chooseArchetype(kit, start, 'livre', {
      retrain: start.techniques.slice(1),
    }),
    /mesmas vagas/
  );
  refused(retrain(kit, start, start.techniques), /escolha do arquétipo/);
});

test('retreinamento não deixa dependência órfã', () => {
  let start = sheet(2);
  for (const [slotLevel, powerId] of [
    [1, 'geral-0'],
    [1, 'dependente'],
    [2, 'geral-1'],
  ] as const) {
    start = ok(pickTechnique(kit, start, { slotLevel, powerId }));
  }
  const at3 = { ...start, level: 3 };
  refused(
    chooseArchetype(kit, at3, 'livre', {
      retrain: at3.techniques.map((t, i) =>
        i === 0 ? { ...t, powerId: 'geral-2' } : t
      ),
    }),
    /Requer geral-0/
  );
});

test('técnica travada aparece com o motivo', () => {
  const catalog = techniqueCatalog(kit, sheet(2), 1);
  const reasons = (id: string) =>
    catalog.find((c) => c.power.id === id)!.reasons.join(' ');
  assert.match(reasons('avancada'), /nível 11/);
  // A shared rule of an archetype is not a technique.
  assert.ok(!catalog.some((c) => c.power.id === 'regra'));
  assert.match(reasons('exclusiva'), /arquétipo livre/);
  assert.match(reasons('dependente'), /Requer geral-0/);
  refused(
    pickTechnique(kit, sheet(1), { slotLevel: 2, powerId: 'geral-0' }),
    /vaga/
  );
});

test('mestiço conta apenas o sangue dominante', () => {
  const mixed = (dominantParent?: string) =>
    sheet(3, {
      race: {
        race: 'mesticos',
        choice: { parents: ['humanos', 'anoes'], dominantParent },
      },
    });
  refused(chooseArchetype(kit, mixed('humanos'), 'anao'), /Sangue Forte/);
  refused(chooseArchetype(kit, mixed(), 'anao'), /Requer raça/);
  ok(chooseArchetype(kit, mixed('anoes'), 'anao'));
  ok(chooseArchetype(kit, sheet(3, { race: { race: 'anoes' } }), 'anao'));
});

test('raça mudou: mantém tudo, avisa e não invalida', () => {
  const dwarf = ok(
    chooseArchetype(kit, sheet(3, { race: { race: 'anoes' } }), 'anao')
  );
  const changed = { ...dwarf, race: { race: 'elfos' } };
  assert.deepEqual(validateSheet(kit, changed), []);
  assert.equal(changed.archetype?.id, 'anao');
  assert.match(sheetWarnings(kit, changed).join(' '), /anao: Requer raça/);
});

test('raça mudou: técnica mantida avisa, nova é recusada', () => {
  const racial: typeof kit = {
    ...kit,
    powers: kit.powers.map((p) =>
      p.id === 'geral-0'
        ? {
            ...p,
            requires: [
              { kind: 'race', mestico: 'dominant', anyOf: [{ race: 'anoes' }] },
            ],
          }
        : p
    ),
  };
  const held = ok(
    pickTechnique(racial, sheet(1, { race: { race: 'anoes' } }), {
      slotLevel: 1,
      powerId: 'geral-0',
    })
  );
  const changed = { ...held, level: 3, race: { race: 'elfos' } };
  assert.deepEqual(validateSheet(racial, changed), []);
  assert.match(sheetWarnings(racial, changed).join(), /geral-0: Requer raça/);
  ok(chooseArchetype(racial, changed, 'livre', { retrain: held.techniques }));
  const none = { ...changed, techniques: [] };
  refused(
    pickTechnique(racial, none, { slotLevel: 1, powerId: 'geral-0' }),
    /Requer raça/
  );
  const other = ok(
    pickTechnique(racial, none, { slotLevel: 1, powerId: 'geral-1' })
  );
  refused(
    chooseArchetype(racial, other, 'livre', { retrain: held.techniques }),
    /Requer raça/
  );
});

test('requisito textual informa e não trava; sem pet', () => {
  const state = archetypeState(sheet(3), 'feral');
  assert.ok(state.eligible);
  assert.deepEqual(state.notes, ['Parceiro marcial.']);
});

test('arquétipo sem conteúdo escrito fica travado', () => {
  assert.match(
    archetypeState(sheet(3), 'cronista').reasons.join(' '),
    /Crônicas/
  );
});

test('repetível exige opção diferente', () => {
  const first = ok(
    pickTechnique(kit, sheet(2), {
      slotLevel: 1,
      powerId: 'anatomia',
      option: 'garras',
    })
  );
  const again = (option?: string) =>
    pickTechnique(kit, first, { slotLevel: 1, powerId: 'anatomia', option });
  refused(again('garras'), /já escolhida/);
  refused(again(), /Escolha uma opção/);
  const second = ok(again('cauda'));
  refused(
    pickTechnique(kit, second, { slotLevel: 2, powerId: 'anatomia' }),
    /Todas as opções/
  );
  refused(
    pickTechnique(kit, second, {
      slotLevel: 2,
      powerId: 'geral-0',
      option: 'x',
    }),
    /não tem opção/
  );
});

test('escolhas internas devidas pelo nível viram pendência', () => {
  assert.deepEqual(dueChoices(kit, sheet(10)), []);
  let s = ok(chooseArchetype(kit, fill(sheet(10)), 'livre'));
  assert.equal(dueChoices(kit, s)[0].missing, 3);
  assert.equal(canCloseLevel(kit, s), false);
  s = ok(pickChoice(kit, s, 'elementos', 'agua'));
  refused(pickChoice(kit, s, 'elementos', 'agua'), /já escolhida/);
  s = ok(pickChoice(kit, s, 'elementos', 'fogo'));
  s = ok(pickChoice(kit, s, 'elementos', 'terra'));
  refused(pickChoice(kit, s, 'elementos', 'vento'), /pendente/);
  assert.ok(canCloseLevel(kit, s));
});

test('vida: nível 1 cheio, depois rolagem ou metade, com CON', () => {
  assert.equal(fixedHpGain(10), 5);
  assert.equal(maxHp(10, [], 2), 12);
  assert.equal(maxHp(10, [8, null], 2), 12 + 10 + 7);
});

test('vida: CON retroativa', () => {
  const max = maxHp(10, Array(9).fill(null), 2);
  const rolls = Array<null>(9).fill(null);
  const change = (hp: { current: number; max: number }, a: number, b: number) =>
    applyConChange(hp, 10, rolls, a, b);
  assert.deepEqual(change({ current: 40, max }, 2, 3), {
    max: max + 10,
    current: 40,
  });
  assert.equal(maxHp(10, Array(9).fill(null), 3), max + 10);
  assert.equal(modifierOf(17) - modifierOf(16), 0);
  assert.deepEqual(
    change({ current: 40, max }, modifierOf(16), modifierOf(17)),
    { max, current: 40 }
  );
  assert.deepEqual(change({ current: max, max }, 2, 1), {
    max: max - 10,
    current: max - 10,
  });
});

test('vida: CON respeita o piso de 1 por nível e o ajuste manual', () => {
  const rolls = Array<number>(9).fill(1);
  const low = maxHp(10, rolls, -2);
  const flat = maxHp(10, rolls, 0);
  assert.deepEqual(
    applyConChange({ current: low, max: low }, 10, rolls, -2, 0),
    { current: low, max: flat }
  );
  assert.deepEqual(
    applyConChange({ current: flat, max: flat }, 10, rolls, 0, -2),
    { current: low, max: low }
  );
  assert.equal(
    applyConChange({ current: 9, max: flat + 5 }, 10, rolls, 0, -2).max,
    low + 5
  );
  assert.equal(applyConChange({ current: 0, max: 1 }, 10, rolls, 0, -2).max, 0);
});

test('vida: rolagens impossíveis são recusadas', () => {
  for (const bad of [[0], [11], [2.5], [NaN], ['5'], Array(20).fill(5)]) {
    assert.throws(() => maxHp(10, bad as number[], 0), RangeError);
  }
  assert.equal(maxHp(10, Array(19).fill(10), 0), 200);
});

test('Chi: d8 e CON, retroativo, sem recuperar gasto', () => {
  const chi = {
    die: hitDieSides('d8 (Chi)')!,
    attribute: 'con',
    label: 'Chi',
  } as const;
  const rolls = [null, 6];
  const max = maxPool(chi, rolls, { con: 14 });
  assert.equal(max, 10 + 6 + 8);
  const change = (before: number, after: number) =>
    applyPoolChange(
      { current: 5, max },
      chi,
      rolls,
      { con: before },
      { con: after }
    );
  assert.deepEqual(change(14, 16), { max: max + 3, current: 5 });
  assert.deepEqual(change(14, 6), { max: max - 12, current: 5 });
  assert.throws(
    () => maxPool(chi, [9], { con: 10 }),
    /Chi inválida para um d8/
  );
});

test('ficha inteira: rejeita o que não vale', () => {
  const rejects = (s: IClassSheet, message: RegExp) =>
    assert.match(validateSheet(kit, s).join(' | '), message);
  const free = ok(chooseArchetype(kit, sheet(6), 'livre'));
  const pick = (setId: string, ...options: string[]) => ({
    ...free,
    choices: options.map((optionId) => ({ setId, optionId })),
  });
  assert.deepEqual(validateSheet(kit, pick('elementos', 'agua', 'fogo')), []);
  rejects(pick('elementos', 'lava'), /inexistente/);
  rejects(pick('elementos', 'agua', 'agua'), /repetida/);
  rejects(pick('elementos', 'agua', 'fogo', 'terra', 'vento'), /cota/);
  rejects(pick('nada', 'x'), /não existe/);
  rejects(pick('anatomias', 'garras'), /própria técnica/);
  rejects(
    sheet(6, { choices: [{ setId: 'elementos', optionId: 'agua' }] }),
    /não escolhido/
  );
  const chosen = (level: number, id: string) =>
    sheet(level, { archetype: { id, chosenAtLevel: level } });
  rejects(chosen(2, 'livre'), /nível 3/);
  rejects(chosen(3, 'cronista'), /Crônicas/);
  rejects(chosen(3, 'sumido'), /não existe mais/);
  assert.match(sheetWarnings(kit, chosen(2, 'livre')).join(), /nível 3/);
  rejects(
    sheet(2, {
      techniques: [{ slotLevel: 1, powerId: 'avancada', acquiredAtLevel: 20 }],
    }),
    /acima do nível/
  );
});

test('anatomia: opções avisam que o narrador confirma', () => {
  const state = techniqueCatalog(kit, sheet(1), 1).find(
    (c) => c.power.id === 'anatomia'
  )!;
  assert.match(state.options![0].note!, /narrador/);
});

test('Técnica Lapidada escolhe uma iniciante ativa já conhecida', () => {
  const lapidada = (s: IClassSheet, option?: string) =>
    pickTechnique(kit, s, { slotLevel: 1, powerId: 'lapidada', option });
  refused(lapidada(sheet(1), 'geral-0'), /já conhecida/);
  const knows = ok(
    pickTechnique(kit, sheet(1), { slotLevel: 1, powerId: 'geral-0' })
  );
  refused(lapidada(knows), /Escolha uma opção/);
  refused(lapidada(knows, 'geral-1'), /não conhecida/);
  refused(lapidada(knows, 'avancada'), /inexistente/);
  const done = ok(lapidada(knows, 'geral-0'));
  assert.deepEqual(validateSheet(kit, done), []);
  assert.match(
    validateSheet(kit, { ...done, techniques: [done.techniques[1]] }).join(),
    /já conhecida/
  );
});

test('conjunto esgotado não trava o nível', () => {
  let s = ok(chooseArchetype(kit, sheet(15), 'livre'));
  for (const option of ['agua', 'fogo', 'terra']) {
    s = ok(pickChoice(kit, s, 'elementos', option));
  }
  const taught = {
    ...s,
    techniques: [
      {
        slotLevel: 1,
        powerId: 'estudioso',
        option: 'vento',
        acquiredAtLevel: 15,
      },
    ],
  };
  assert.equal(dueChoices(kit, taught)[0].missing, 0);
  assert.ok(!sheetPendings(kit, taught).some((p) => p.kind === 'choice'));
});

test('tipo errado é recusado com mensagem, sem lançar', () => {
  const bad = (value: unknown) => value as never;
  refused(
    pickTechnique(kit, sheet(1), {
      slotLevel: 1,
      powerId: 'anatomia',
      option: bad(5),
    }),
    /inválida/
  );
  refused(pickTechnique(kit, sheet(1), bad(null)), /inválida/);
  const open = {
    ...fill(sheet(3)),
    archetype: { id: 'livre', chosenAtLevel: 3 },
  };
  refused(retrain(kit, open, bad([null, null, null])), /inválida/);
  refused(retrain(kit, open, bad({})), /inválida/);
  refused(
    chooseArchetype(kit, fill(sheet(3)), 'livre', { retrain: bad(null) }),
    /inválida/
  );
  const s = ok(chooseArchetype(kit, sheet(3), 'livre'));
  refused(pickChoice(kit, s, 'elementos', bad(1)), /inválida/);
  assert.match(
    validateSheet(kit, { ...s, techniques: bad([null]) }).join(),
    /técnicas inválida/
  );
  assert.match(validateSheet(kit, bad(null)).join(), /Ficha inválida/);
  refused(
    pickTechnique(kit, sheet(1), {
      slotLevel: 1,
      powerId: 'livre-texto',
      option: 'a'.repeat(61),
    }),
    /60 caracteres/
  );
});

test('retreinamento: pré-requisito muda de vaga sem derrubar a dependente', () => {
  let start = sheet(2);
  for (const [slotLevel, powerId] of [
    [1, 'geral-0'],
    [1, 'dependente'],
    [2, 'geral-1'],
  ] as const) {
    start = ok(pickTechnique(kit, start, { slotLevel, powerId }));
  }
  const done = ok(
    chooseArchetype(kit, { ...start, level: 3 }, 'livre', {
      retrain: [
        { slotLevel: 2, powerId: 'geral-0' },
        { slotLevel: 1, powerId: 'dependente' },
        { slotLevel: 1, powerId: 'geral-1' },
      ],
    })
  );
  assert.equal(done.techniques[0].acquiredAtLevel, 1);
  assert.deepEqual(validateSheet(kit, done), []);
});

// ── Retraining by the character level ──

const late = structuredClone(kit);
late.powers.push({
  ...late.powers.find((p) => p.id === 'exclusiva-7')!,
  id: 'aprimora',
  name: 'aprimora',
  level: 15,
  retrainByLevel: true,
  requires: [
    { kind: 'archetype', id: 'livre' },
    { kind: 'power', id: 'livre-15' },
  ],
});
late.powers.push({
  ...late.powers.find((p) => p.id === 'exclusiva-7')!,
  id: 'comum-15',
  name: 'comum-15',
  level: 15,
});
const swapFirst = (level: number, powerId: string) => {
  let s = sheet(level);
  for (const slotLevel of openSlots(late, s)) {
    s = ok(
      pickTechnique(late, s, {
        slotLevel,
        powerId: `geral-${s.techniques.length}`,
      })
    );
  }
  const picks = s.techniques.map((t, i) =>
    i === 0 ? { slotLevel: t.slotLevel, powerId } : t
  );
  return { s, result: chooseArchetype(late, s, 'livre', { retrain: picks }) };
};

test('retreino a partir do nível 15 põe o aprimoramento em vaga antiga', () => {
  const done = ok(swapFirst(15, 'aprimora').result);
  assert.deepEqual(
    [done.techniques[0].slotLevel, done.techniques[0].acquiredAtLevel],
    [1, 15]
  );
  assert.deepEqual(validateSheet(late, done), []);
  assert.deepEqual(sheetWarnings(late, done), []);
});

test('abaixo do nível 15 o retreino recusa', () => {
  refused(swapFirst(14, 'aprimora').result, /Requer nível 15/);
});

test('técnica comum de nível alto segue presa à vaga', () => {
  refused(swapFirst(20, 'comum-15').result, /Requer nível 15/);
});

test('fora do retreino a vaga antiga não aceita', () => {
  const s = ok(chooseArchetype(late, sheet(15), 'livre'));
  refused(
    pickTechnique(late, s, { slotLevel: 1, powerId: 'aprimora' }),
    /Requer nível 15/
  );
  const locked = (retraining: boolean) =>
    techniqueCatalog(late, s, 1, retraining).find(
      (t) => t.power.id === 'aprimora'
    )!.eligible;
  assert.deepEqual([locked(false), locked(true)], [false, true]);
});

test('retreino: quem fica na vaga segue a regra antiga de nível', () => {
  const s = ok(swapFirst(15, 'aprimora').result);
  const [first, second, ...rest] = s.techniques;
  const open = {
    ...s,
    retrainClosed: false,
    techniques: [first, { ...second, acquiredAtLevel: 9 }, ...rest],
  };
  const done = ok(retrain(late, open, open.techniques));
  assert.deepEqual(
    done.techniques.slice(0, 2).map((t) => t.acquiredAtLevel),
    [15, second.slotLevel]
  );
});

/** An archetype set in place of a class set, and a technique ahead of it. */
const replaced = () => {
  const next = structuredClone(kit);
  next.choiceSets.push(
    {
      status: 'draft',
      pending: [],
      id: 'estilo',
      name: 'Estilo',
      picks: [{ level: 1, count: 1 }],
      options: [{ id: 'uma-mao', name: 'Uma mão' }],
    },
    {
      status: 'draft',
      pending: [],
      id: 'modalidade',
      name: 'Modalidade',
      archetypeId: 'feral',
      replaces: 'estilo',
      picks: [{ level: 3, count: 1 }],
      options: [{ id: 'precisao', name: 'Precisão' }],
    }
  );
  next.powers.find((p) => p.id === 'geral-0')!.requires = [
    { kind: 'choice', set: 'estilo', anyOf: ['uma-mao'] },
  ];
  next.powers.find((p) => p.id === 'geral-1')!.improves = ['base-9'];
  return next;
};

test('o conjunto do arquétipo substitui o da classe', () => {
  const kitR = replaced();
  const base = sheet(3, {
    choices: [{ setId: 'estilo', optionId: 'uma-mao' }],
    techniques: [
      { slotLevel: 1, powerId: 'geral-0', acquiredAtLevel: 1 },
      { slotLevel: 1, powerId: 'geral-2', acquiredAtLevel: 1 },
      { slotLevel: 2, powerId: 'geral-3', acquiredAtLevel: 2 },
    ],
  });
  assert.deepEqual(validateSheet(kitR, base), []);
  const taken = ok(chooseArchetype(kitR, base, 'feral'));
  // The record stays, asks for nothing and meets no requirement.
  assert.deepEqual(taken.choices, base.choices);
  assert.deepEqual(
    dueChoices(kitR, taken).map((c) => c.set.id),
    ['modalidade']
  );
  assert.match(
    validateSheet(kitR, taken).join(' | '),
    /substituída por Modalidade/
  );
  const none = sheet(3, { archetype: { id: 'feral', chosenAtLevel: 3 } });
  const [state] = techniqueCatalog(kitR, none, 1).filter(
    (t) => t.power.id === 'geral-0'
  );
  assert.equal(state.eligible, false);
  // The one retraining may swap what stopped holding, or keep it.
  ok(chooseArchetype(kitR, base, 'feral', { retrain: base.techniques }));
  const swapped = ok(
    chooseArchetype(kitR, base, 'feral', {
      retrain: [
        { slotLevel: 1, powerId: 'geral-4' },
        ...base.techniques.slice(1),
      ],
    })
  );
  assert.deepEqual(validateSheet(kitR, swapped), []);
});

test('técnica à frente da habilidade: aprende, mas avisa', () => {
  const kitR = replaced();
  const note = (level: number) =>
    techniqueCatalog(kitR, sheet(level), 1).find(
      (t) => t.power.id === 'geral-1'
    )!;
  assert.equal(note(8).eligible, true);
  assert.match(note(8).notes.join(), /só é usada com base-9 \(nível 9\)/);
  assert.deepEqual(note(9).notes, []);
});

const realKit = (slug: string) => {
  const dir = path.join(__dirname, '..', 'novas-classes');
  const read = (file: string) => fs.readFileSync(path.join(dir, file), 'utf8');
  const overlay = JSON.parse(read(`${slug}.overlay.json`)) as IClassOverlay;
  return buildClassDoc(read(overlay.document!), overlay).kit!;
};

test('classificar ativações não mexe em custo, limite, CD nem opções', () => {
  const numbers = ['guerreiro', 'cavaleiro', 'espadachim', 'monge'].map(
    (slug) => {
      const { powers } = realKit(slug);
      return [
        powers.filter((p) => p.costs.length).length,
        powers.filter((p) => p.limits).length,
        powers.filter((p) => p.usesDc).length,
      ];
    }
  );
  assert.deepEqual(numbers, [
    [121, 85, 20],
    [124, 64, 16],
    [174, 83, 9],
    [121, 83, 14],
  ]);
  const warrior = realKit('guerreiro');
  const lapidada = warrior.powers.find((p) => p.name === 'Técnica Lapidada')!;
  const options = optionSetOf(warrior, lapidada)!.options;
  assert.equal(options.length, 7);
});

test('Técnica Lapidada: ativação voluntária, condicional inclusive, com PC', () => {
  const warrior = realKit('guerreiro');
  const lapidada = warrior.powers.find((p) => p.name === 'Técnica Lapidada')!;
  const names = () =>
    optionSetOf(warrior, lapidada)!.options.map((o) => o.name);
  assert.ok(names().includes('Esforço Extraordinário'));
  assert.ok(!names().includes('Passo Preparado'));
  assert.ok(!names().includes('Prontidão Marcial'));

  const mixed = warrior.powers.find((p) => p.name === 'Prontidão Marcial')!;
  mixed.costs = [{ text: '1 PC', resource: 'pc', amount: 1 }];
  assert.ok(names().includes(mixed.name), 'mista com componente pago');
  mixed.activations = [{ kind: 'passive' }];
  assert.ok(!names().includes(mixed.name), 'só passiva');
  mixed.activations = [{ kind: 'conditional' }];
  mixed.costs = [{ text: '0 PC', resource: 'pc', amount: 0 }];
  assert.ok(!names().includes(mixed.name), 'custo 0');
  mixed.costs = [{ text: '3 Gil', resource: 'gil', amount: 3 }];
  assert.ok(!names().includes(mixed.name), 'outro recurso');
});

/** The states of a slot, as the level-up screen receives them. */
const planOf = (doc: typeof kit, s: IClassSheet, slot: number) => {
  const states = techniqueCatalog(doc, s, slot).map((t) => ({
    powerId: t.power.id,
    eligible: t.eligible,
    reasons: t.reasons,
    notes: t.notes,
    freeText: t.freeText,
    ...(t.options ? { options: t.options } : {}),
    ...(t.optionSet ? { optionSet: t.optionSet } : {}),
  }));
  return {
    openSlots: [slot],
    current: [],
    powers: doc.powers as never,
    bySlot: { [slot]: states },
  };
};

test('escola marcada no rascunho trava a técnica, e o inverso', () => {
  const warrior = realKit('guerreiro');
  const s = sheet(13, {
    archetype: { id: 'mestre-dos-estilos', chosenAtLevel: 13 },
  });
  const view = planOf(warrior, s, 13);
  const power = warrior.powers.find(
    (p) => p.id === 'estudioso-das-artes-marciais'
  )!;
  const state = view.bySlot[13].find((t) => t.powerId === power.id)!;
  const [first, second] = state.options!;
  const judged = judgeTechnique(state, power as never, [], [], {
    escolas: [first.id],
  });
  assert.equal(judged.options![0].locked, true);
  assert.equal(judged.options![0].reason, 'Já escolhida em Escolas marciais.');
  assert.equal(judged.options![1].locked, false);
  assert.deepEqual(judged.reasons, []);
  const all = judgeTechnique(state, power as never, [], [], {
    escolas: state.options!.map((o) => o.id),
  });
  assert.deepEqual(all.reasons, ['Todas as opções já foram escolhidas.']);

  const due = dueChoices(warrior, s).find((c) => c.set.id === 'escolas')!;
  const choice = {
    setId: 'escolas',
    name: due.set.name,
    due: due.due,
    missing: due.missing,
    chosen: due.chosen,
    options: due.options,
    freeText: false,
  };
  const picks = [{ powerId: power.id, option: second.id }];
  const [a, b] = judgeChoice(choice, view, picks, {}).options;
  assert.equal(a.locked, false);
  assert.equal(b.reason, `Já escolhida em ${power.name}.`);
  // Held by the choice itself: stays free, so it can be undone.
  const held = judgeChoice(choice, view, picks, { escolas: [second.id] });
  assert.equal(held.options[1].locked, false);
  // The server, which applies the choices first, agrees.
  const marked = { ...s, choices: [{ setId: 'escolas', optionId: first.id }] };
  refused(
    pickTechnique(warrior, marked, {
      slotLevel: 13,
      powerId: power.id,
      option: first.id,
    }),
    /Opção já escolhida em Escolas marciais/
  );
});

test('Disciplina Energética: técnicas gerais conhecidas que gastam PC', () => {
  const knight = realKit('cavaleiro');
  const id = 'disciplina-energetica';
  const power = knight.powers.find((p) => p.id === id)!;
  assert.equal(knight.choiceSets.find((c) => c.powerId === id)!.freeText, true);
  const set = optionSetOf(knight, power)!;
  assert.equal(set.id, 'tecnica-disciplinada');
  assert.ok(!set.freeText);
  const named = set.options.map(
    (o) => knight.powers.find((p) => p.id === o.id)!
  );
  assert.ok(named.every((p) => p.origin === 'general' && p.costs.length));
  assert.ok(named.some((p) => (p.level ?? 1) > 1));
  // The text edited on screen, as the database holds it, reads the same.
  const edited = {
    ...power,
    summary: 'Passiva.',
    description:
      'Ao adquirir, selecione uma Técnica de Cavalaria geral já conhecida que gaste PC.',
  };
  assert.ok(!optionSetOf(knight, edited)!.freeText);

  const [known, unknown] = set.options;
  const has = sheet(11, {
    techniques: [{ slotLevel: 1, powerId: known.id, acquiredAtLevel: 1 }],
  });
  const states = optionStates(knight, has, set);
  assert.equal(states[0].locked, false);
  assert.equal(states[1].reason, 'Técnica ainda não conhecida.');
  const pick = { slotLevel: 11, powerId: id };
  refused(
    pickTechnique(knight, has, { ...pick, option: unknown.id }),
    /não conhecida/
  );
  const taken = ok(pickTechnique(knight, has, { ...pick, option: known.id }));
  assert.deepEqual(validateSheet(knight, taken), []);
  const none = techniqueCatalog(knight, sheet(11), 11).find(
    (t) => t.power.id === id
  )!;
  assert.ok(none.reasons.includes(NONE_KNOWN_GENERAL));

  const shown = (option: string) =>
    buildKitSheet(
      {
        level: 11,
        classPicks: {
          techniques: [
            ...taken.techniques.slice(0, 1),
            { slotLevel: 11, powerId: id, option, acquiredAtLevel: 11 },
          ],
          choices: [],
        },
      },
      { edition: 2, kit: { ...knight, status: 'published' } }
    )!
      .slots.flatMap((s) => (s.entry ? [s.entry.name] : []))
      .find((n) => n.startsWith(power.name));
  assert.equal(shown(known.id), `${power.name}: ${known.name}`);
  // Typed while the set was free text: shown bare, nothing breaks.
  assert.equal(shown('texto antigo'), power.name);
});

test('só aguarda a técnica que não tem nada em que agir', () => {
  const waits = (slug: string, name: string, level: number) => {
    const doc = realKit(slug);
    const power = doc.powers.find((p) => p.name === name)!;
    return awaitedAbilities(doc, sheet(level), power).map((p) => p.name);
  };
  assert.deepEqual(waits('cavaleiro', 'Vínculo Longínquo', 3), []);
  assert.deepEqual(waits('cavaleiro', 'Promoção', 13), []);
  assert.deepEqual(waits('cavaleiro', 'Fios Longínquos', 3), []);
  assert.deepEqual(waits('espadachim', 'Contrapeso', 8), [
    'Dança entre Lâminas',
  ]);
  assert.deepEqual(waits('espadachim', 'Contrapeso', 9), []);
});

console.log(`\n${passed} testes passaram`);
