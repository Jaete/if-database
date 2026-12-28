/**
 * On-screen edits of 2.0 classes, pure: `npm run test:class-kit-edits`.
 * Made-up classes only; no real rule text belongs in the repository.
 */
import assert from 'node:assert/strict';
import type { IClassKit } from '../db/classes/classKit.d';
import {
  applyKitEdits,
  cardFieldValue,
  classifyKitEdits,
  documentValue,
  matchesDocument,
  validateKitEdit,
  type IKitEditValue,
} from '../lib/classKitEdits';
import {
  parseTables,
  tablesText,
  withLooseTables,
} from '../lib/classKitEdits/tables';
import { planKitPublish } from '../lib/classKitEdits/publish';
import {
  archetypeTarget,
  changedFields,
  editLabel,
  powerTarget,
  saveFields,
  targetValues,
} from '../lib/classKitEdits/screen';
import { classFields, publishedKit } from '../lib/classPublish';
import { publicClass, selectClassView } from '../lib/classView';
import { bordado } from './helpers/testKit';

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

const draft = bordado('bordadeiro', 'Bordadeiro');
const base = publishedKit(draft);
const edit = (target: string, field: string, value: string): IKitEditValue => ({
  target,
  field,
  value,
});

test('applies every kind of field without touching the base', () => {
  const before = JSON.stringify(base);
  const { kit, orphans } = applyKitEdits(base, [
    edit('class', 'presentation', 'Um.\n\nDois.'),
    edit('class', 'identity', 'outra coisa. E mais.'),
    edit('class', 'roles', 'Proteção, Off-Tank'),
    edit('class', 'rules', 'R1.\n\nR2.'),
    edit('class', 'armor', 'Leves'),
    edit('class', 'shields', ''),
    edit('class', 'image', `/api/images/${'a'.repeat(24)}`),
    edit('archetype:tecelao', 'tagline', 'Fio a fio.'),
    edit('archetype:tecelao', 'description', 'A.\n\nB.'),
    edit('power:ponto', 'summary', 'Curto.'),
    edit('power:ponto', 'description', 'Novo [[tabela:0]].'),
  ]);
  assert.deepEqual(orphans, []);
  assert.deepEqual(kit.description, ['Um.', 'Dois.']);
  assert.deepEqual(kit.roles, ['Proteção', 'Off-Tank']);
  assert.deepEqual(kit.sharedRules, ['R1.', 'R2.']);
  assert.equal(kit.image?.imageId, 'a'.repeat(24));
  assert.equal(kit.image?.alt, 'Capa');
  assert.equal(kit.archetypes[0].quote, 'Fio a fio.');
  assert.deepEqual(kit.archetypes[0].description, ['A.', 'B.']);
  assert.equal(kit.powers[0].summary, 'Curto.');
  assert.equal(
    classFields(kit).proficiencies &&
      (classFields(kit).proficiencies as { armor: string }).armor,
    'Leves'
  );
  assert.equal(JSON.stringify(base), before);
});

test('paragraph lists round trip by blank line', () => {
  for (const [target, field] of [
    ['class', 'presentation'],
    ['class', 'rules'],
    ['archetype:tecelao', 'description'],
    ['power:ponto', 'description'],
    ['class', 'roles'],
    ['archetype:tecelao', 'name'],
  ]) {
    const value = documentValue(base, { target, field });
    const { kit } = applyKitEdits(base, [edit(target, field, value)]);
    assert.deepEqual(kit, base, `${target} ${field}`);
  }
  assert.equal(
    validateKitEdit(
      base,
      { target: 'class', field: 'rules' },
      ' A.\r\n\r\n\r\nB. \n'
    ),
    'A.\n\nB.'
  );
});

test('order of the edits does not matter; reverting restores the base', () => {
  const edits = [
    edit('power:ponto', 'name', 'Alinhavo'),
    edit('class', 'identity', 'x.'),
    edit('power:casa', 'name', 'Ponto Atrás'),
  ];
  assert.deepEqual(
    applyKitEdits(base, edits).kit,
    applyKitEdits(base, [...edits].reverse()).kit
  );
  assert.deepEqual(applyKitEdits(base, []).kit, base);
  const rest = applyKitEdits(base, edits.slice(1)).kit;
  assert.equal(rest.powers[0].name, 'Nome ponto');
  assert.equal(rest.identity, 'x.');
});

test('an edit of a piece that is gone is an orphan', () => {
  const gone = edit('power:sumiu', 'name', 'X');
  const { kit, orphans } = applyKitEdits(base, [gone]);
  assert.deepEqual(orphans, [gone]);
  assert.deepEqual(kit, base);
});

test('refuses fields outside the list, unknown pieces and bad values', () => {
  const refused = (target: string, field: string, value: unknown) =>
    assert.throws(
      () => validateKitEdit(base, { target, field }, value),
      { name: 'KitEditError' },
      `${target} ${field}`
    );
  refused('class', 'name', 'Outro');
  refused('class', 'hitDie', 'd20');
  refused('class', 'constructor', 'x');
  refused('class', 'cardImage', 'x');
  refused('power:ponto', 'level', '2');
  refused('power:ponto', 'costs', '1');
  refused('archetype:tecelao', 'profile', 'x');
  refused('stance:firme', 'name', 'x');
  refused('power:sumiu', 'name', 'x');
  refused('power:ponto', 'name', '   ');
  refused('class', 'presentation', '\n\n');
  refused('class', 'image', 'javascript:alert(1)');
  refused('class', 'identity', 3);
});

test('refuses a table marker that does not exist', () => {
  const at = (target: string, field: string, value: string) => () =>
    validateKitEdit(base, { target, field }, value);
  assert.doesNotThrow(at('power:ponto', 'description', 'A [[tabela:0]].'));
  assert.throws(at('power:ponto', 'description', '[[tabela:1]]'), /tabela:1/);
  assert.throws(at('power:casa', 'description', '[[tabela:0]]'), /tabela:0/);
  assert.throws(at('class', 'presentation', '[[tabela:0]]'), /tabela:0/);
});

test('tables are a field of their own, as text', () => {
  const key = { target: 'power:casa', field: 'tables' };
  const typed = 'd4 | Cor\r\n1|Azul\n2 | \n\n\n| A | B |\n|---|---|\n| | x |';
  const value = validateKitEdit(base, key, typed);
  const tables = [
    {
      head: ['d4', 'Cor'],
      rows: [
        ['1', 'Azul'],
        ['2', ''],
      ],
    },
    { head: ['A', 'B'], rows: [['', 'x']] },
  ];
  const { kit } = applyKitEdits(base, [{ ...key, value }]);
  const casa = kit.powers.find((p) => p.id === 'casa')!;
  assert.deepEqual(casa.tables, tables);
  assert.deepEqual(parseTables(tablesText(tables)), tables);
  const edges = [{ head: ['', 'x', ''], rows: [['', '', '']] }];
  assert.deepEqual(parseTables(tablesText(edges)), edges);

  // Changing the description leaves the tables alone.
  const both = applyKitEdits(kit, [edit('power:casa', 'description', 'Oi.')]);
  assert.deepEqual(
    both.kit.powers.find((p) => p.id === 'casa')!.tables,
    tables
  );
  assert.equal(withLooseTables('Oi.', 1), 'Oi.\n\n[[tabela:0]]');
  assert.equal(withLooseTables('A [[tabela:0]] b', 1), 'A [[tabela:0]] b');

  const bad = (text: string, pattern: RegExp, on = base) =>
    assert.throws(() => validateKitEdit(on, key, text), pattern);
  bad('só um texto', /separe as colunas/);
  bad('a | b', /falta ao menos uma linha/);
  bad('a | b\n1 | 2 | 3', /linha 1 tem 3 colunas/);
  const placed = applyKitEdits(kit, [
    edit('power:casa', 'description', 'Veja [[tabela:1]].'),
  ]).kit;
  assert.throws(
    () => validateKitEdit(base, key, 'a | b\n1 | 2', placed),
    /ainda mostra \[\[tabela:1\]\]/
  );
  assert.doesNotThrow(() =>
    validateKitEdit(
      base,
      { target: 'power:casa', field: 'description' },
      '[[tabela:1]]',
      kit
    )
  );
});

const refusal = (
  kit: IClassKit,
  target: string,
  field: string,
  value: string,
  pattern: RegExp,
  current = kit
) =>
  assert.throws(
    () => validateKitEdit(kit, { target, field }, value, current),
    pattern
  );
const accepts = (
  kit: IClassKit,
  target: string,
  field: string,
  value: string,
  current = kit
) =>
  assert.doesNotThrow(() =>
    validateKitEdit(kit, { target, field }, value, current)
  );
const changed = (change: (kit: IClassKit) => void): IClassKit => {
  const kit: IClassKit = JSON.parse(JSON.stringify(base));
  change(kit);
  return kit;
};

test('keeps the phrase that opens a choice of known technique', () => {
  const phrase = 'Escolha uma técnica ativa iniciante conhecida.';
  const asks = changed((k) => (k.powers[0].description = phrase));
  const at = ['power:ponto', 'description'] as const;
  refusal(asks, ...at, 'Outro texto.', /Mantenha na descrição o trecho/);
  refusal(base, ...at, phrase, /Não acrescente o trecho/);
  accepts(asks, ...at, `${phrase} E mais.`);
  accepts(asks, 'power:ponto', 'summary', 'Curto.');
});

test('keeps what decides the archetype save DC', () => {
  const kit = changed((k) => {
    k.archetypes[0].dc = '8 + proficiência + DES';
    k.powers[0].summary = 'Teste de resistência de CON.';
    k.powers[0].description = 'Alvo faz resistência de CON.';
  });
  const at = ['power:ponto', 'description'] as const;
  // The summary still says it: the description may change.
  accepts(kit, ...at, 'Nada.');
  const current = applyKitEdits(kit, [edit(...at, 'Nada.')]).kit;
  refusal(
    kit,
    'power:ponto',
    'summary',
    'Nada.',
    /deixaria de.*Mantenha o trecho “resistência de CON”/,
    current
  );
  refusal(
    kit,
    ...at,
    'CD 8 + proficiência + SAB, resistência de CON.',
    /deixaria de.*Não acrescente o trecho “8 \+ proficiência \+ SAB”/
  );
  const plain = changed((k) => (k.archetypes[0].dc = 'x DES'));
  refusal(
    plain,
    ...at,
    'Alvo contra CD.',
    /passaria a.*Não acrescente o trecho “contra CD”/
  );
  // No DC in the archetype: nothing to guard.
  accepts(base, ...at, 'Resistência de CON.');
});

test('refuses ";" in a power name and names the sheet would confuse', () => {
  refusal(base, 'power:casa', 'name', 'A; B', /ponto e vírgula/);
  accepts(base, 'archetype:tecelao', 'name', 'A; B');
  const racial = changed((k) => {
    k.powers[0].requires = [
      { kind: 'race', anyOf: [{ race: 'x' }], mestico: 'dominant' },
    ];
  });
  refusal(racial, 'power:casa', 'name', 'Nome ponto', /se confunde/);
  refusal(racial, 'power:casa', 'name', 'Nome ponto: dois', /se confunde/);
  accepts(racial, 'power:casa', 'name', 'Outro');
  accepts(base, 'power:casa', 'name', 'Nome ponto');
});

test('renaming a base ability renames it in the progression', () => {
  const { kit } = applyKitEdits(base, [
    edit('power:casa', 'name', 'Nome nó'),
    edit('power:no', 'name', 'Nome casa'),
  ]);
  assert.equal(kit.progression[0].baseAbilities, 'Nome nó; Nome casa');
  assert.equal(kit.progression[1].baseAbilities, 'Nome casa e algo mais');
});

test('a value equal to the document says nothing', () => {
  assert.ok(matchesDocument(base, edit('power:ponto', 'name', 'Nome ponto')));
  assert.ok(matchesDocument(base, edit('class', 'shortDescription', 'Borda.')));
  assert.ok(!matchesDocument(base, edit('class', 'identity', 'outro')));
});

test('the short description compares with the edited identity', () => {
  const identity = edit('class', 'identity', 'derivada. resto.');
  const typed = edit('class', 'shortDescription', 'Borda.');
  assert.ok(!matchesDocument(base, typed, [identity]));
  assert.ok(
    matchesDocument(base, edit('class', 'shortDescription', 'Derivada.'), [
      identity,
    ])
  );
  // The edit being judged does not count as context for itself.
  assert.ok(matchesDocument(base, typed, [typed]));
  const plan = planKitPublish(draft, {
    kitBase: base,
    kitEdits: [identity, typed],
  });
  assert.deepEqual(plan.edits, [identity, typed]);
  assert.equal(plan.fields.shortDescription, 'Borda.');
});

test('publishing without edits writes what it always wrote', () => {
  const plan = planKitPublish(draft);
  assert.deepEqual(plan.report, []);
  assert.deepEqual(plan.edits, []);
  assert.deepEqual(plan.kit, base);
  assert.deepEqual(plan.fields, {
    name: 'Bordadeiro',
    edition: 2,
    description: 'Apresentação.\n\nMais.',
    shortDescription: 'Borda.',
    roles: ['suporte'],
    image: draft.image!.url,
    hitDie: 'd8',
    proficiencies: {
      armor: 'Nenhuma. Escudos: Leves',
      weapons: 'Agulhas',
      savingThrows: 'DES',
    },
    isSpellcaster: false,
    isUnique: false,
    kit: JSON.parse(JSON.stringify(base)),
  });
});

test('publishing with edits applies them; a short description wins', () => {
  const edits = [
    edit('class', 'shortDescription', 'Na tela.'),
    edit('class', 'identity', 'derivada. resto.'),
  ];
  const plan = planKitPublish(draft, { kitBase: base, kitEdits: edits });
  assert.equal(plan.fields.shortDescription, 'Na tela.');
  assert.equal(plan.kit.identity, 'derivada. resto.');
  assert.equal(plan.base.identity, 'borda. Sempre.');
  assert.deepEqual(plan.edits, edits);
  assert.equal(
    planKitPublish(draft, { kitEdits: [edits[1]] }).fields.shortDescription,
    'Derivada.'
  );
});

test('republication: kept, document changed, equal and orphan', () => {
  const next: IClassKit = JSON.parse(JSON.stringify(draft));
  next.powers[0].description = 'Documento novo.';
  next.archetypes[0].quote = 'Da tela.';
  next.powers = next.powers.filter((p) => p.id !== 'no');
  const edits = [
    edit('class', 'identity', 'minha.'),
    edit('power:ponto', 'description', 'Da tela.'),
    edit('archetype:tecelao', 'tagline', 'Da tela.'),
    edit('power:no', 'name', 'Laço'),
  ];
  const plan = planKitPublish(next, { kitBase: base, kitEdits: edits });
  assert.deepEqual(
    plan.report.map((r) => r.fate),
    ['kept', 'changed', 'same', 'orphan']
  );
  assert.equal(plan.report[1].before, 'Texto.');
  assert.equal(plan.report[1].after, 'Documento novo.');
  assert.deepEqual(plan.edits, [edits[0], edits[1], edits[3]]);
  assert.equal(plan.kit.powers[0].description, 'Da tela.');
  assert.equal(classifyKitEdits(base, base, []).length, 0);
});

const stored = () => {
  const edits = [
    {
      ...edit('power:ponto', 'name', 'Alinhavo'),
      by: 'SEGREDO',
      at: new Date(),
    },
  ];
  return {
    name: 'Bordadeiro',
    slug: 'bordadeiro',
    edition: 2 as const,
    cardImage: '/api/images/card',
    shortDescription: 'Borda.',
    kit: applyKitEdits(base, edits).kit,
    kitBase: base,
    kitEdits: edits,
    kitRev: 1,
  };
};

test('staff view carries the edits; the public one, nothing of them', () => {
  const staff = selectClassView(stored(), { isStaff: true })!;
  assert.equal(staff.staff?.edits?.[0].documentValue, 'Nome ponto');
  assert.equal(staff.staff?.edits?.[0].by, 'SEGREDO');
  assert.equal(staff.staff?.cardImage, '/api/images/card');
  assert.equal(staff.staff?.shortDescription, 'Borda.');
  const open = selectClassView(stored(), { isStaff: false })!;
  const json = JSON.stringify(open);
  assert.match(json, /Alinhavo/);
  assert.doesNotMatch(json, /SEGREDO|documentValue|"edits"|cardImage|"staff"/);
  assert.doesNotMatch(
    JSON.stringify(publicClass(stored(), false)),
    /SEGREDO|kitBase|kitEdits|kitRev|"kit"/
  );
});

test('card-only fields: stored forms and refusals', () => {
  assert.equal(cardFieldValue('isUnique', 'sim'), true);
  assert.equal(cardFieldValue('isUnique', 'nao'), false);
  assert.deepEqual(cardFieldValue('aliases', ' a, b , a,'), ['a', 'b']);
  assert.equal(cardFieldValue('hpPerLevel', ' d8\n+ 2 '), 'd8 + 2');
  assert.equal(cardFieldValue('hpAtFirstLevel', ''), undefined);
  assert.equal(cardFieldValue('cardImage', ''), undefined);
  assert.throws(() => cardFieldValue('isUnique', ''));
  assert.throws(() => cardFieldValue('cardImage', 'javascript:x'));
  assert.throws(() => cardFieldValue('kit', 'x'));
});

test('republication keeps the unique mark set on screen', () => {
  assert.equal(planKitPublish(draft, { isUnique: true }).fields.isUnique, true);
  assert.equal(planKitPublish(draft).fields.isUnique, false);
});

test('screen values are the document values; only changes are sent', () => {
  const view = selectClassView(stored(), { isStaff: true })!;
  const { kit } = stored();
  assert.equal(powerTarget(view, 'base', 99), null);
  assert.equal(archetypeTarget(view, 0), 'archetype:tecelao');
  for (const target of ['class', 'archetype:tecelao', 'power:ponto']) {
    const values = targetValues(view, target)!;
    assert.deepEqual(changedFields(values, { ...values }), [], target);
    for (const [field, value] of Object.entries(values)) {
      // `shortDescription` here is the card's stored text, not the kit's.
      if (field === 'shortDescription') continue;
      if (documentValue(kit, { target, field })) {
        assert.equal(value, documentValue(kit, { target, field }), field);
      }
    }
  }
  const values = targetValues(view, 'power:ponto')!;
  assert.deepEqual(changedFields(values, { ...values, summary: 'Novo.' }), [
    { field: 'summary', value: 'Novo.' },
  ]);
  assert.equal(
    editLabel(view, { target: 'power:ponto', field: 'name' }),
    'Alinhavo · Nome'
  );
});

const asyncTest = async () => {
  const sent: string[] = [];
  let described = false;
  const result = await saveFields(
    [
      { field: 'summary', value: '' },
      { field: 'description', value: 'x' },
      { field: 'name', value: '' },
    ],
    async ({ field }) => {
      sent.push(field);
      if (field === 'name') return 'sem nome';
      if (field === 'summary' && !described) return 'depois';
      described = true;
      return null;
    }
  );
  assert.deepEqual(
    result.saved.map((c) => c.field),
    ['description', 'summary']
  );
  assert.equal(result.error, 'sem nome');
  assert.equal(sent.length, 6);
  console.log('  ok  refused fields are retried after the others');
};

asyncTest().catch((error) => {
  console.error('FAIL  saveFields\n', error);
  process.exitCode = 1;
});

console.log(`\n${passed} testes passaram.`);
