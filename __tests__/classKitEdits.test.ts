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
  refused('class', 'name', ' ');
  refused('class', 'hitDie', 'nenhum');
  refused('class', 'constructor', 'x');
  refused('class', 'cardImage', 'x');
  refused('power:ponto', 'level', '99');
  refused('power:ponto', 'costs', '1');
  refused('archetype:tecelao', 'profile', 'x');
  refused('stance:firme', 'name', 'x');
  refused('power:sumiu', 'name', 'x');
  refused('power:ponto', 'name', '   ');
  refused('class', 'presentation', '\n\n');
  refused('class', 'image', 'javascript:alert(1)');
  refused('class', 'identity', 3);
});

const withPieces = {
  ...base,
  energyDie: 'd8 (Chi)',
  info: [
    ...base.info,
    { label: 'CI', value: '4', pending: ['conferir'] },
    { label: 'Dado de Energia', value: 'd8 (Chi)', pending: [] },
  ],
  stances: [
    {
      id: 'firme',
      name: 'Firme',
      summary: 'Fica.',
      status: 'published' as const,
      pending: [],
    },
  ],
  choiceSets: [
    {
      id: 'cd',
      name: 'CD',
      options: [{ id: 'for', name: 'Forte' }],
      status: 'published' as const,
      pending: [],
    },
  ],
  powers: base.powers.map((p) =>
    p.id === 'ponto' ? { ...p, tags: ['Postura Firme'] } : p
  ),
};

test('edits fact rows, stances, levels, choices and archetype rules', () => {
  const edits = [
    edit('info:CI', 'value', '5'),
    edit('class', 'name', 'Outra'),
    edit('class', 'energyDie', 'd10 (Chi)'),
    edit('stance:firme', 'name', 'Rocha'),
    edit('level:2', 'techniquePicks', '1'),
    edit('level:2', 'summary', 'Outro ganho'),
    edit('choice:cd', 'options', 'Vigor'),
    edit('archetype:tecelao', 'profile', '1, 2, 3, 4, 5'),
    edit('archetype:tecelao', 'requirement', 'Ter agulha.'),
    edit('power:casa', 'level', '2'),
  ];
  const saved = edits.map((e) => ({
    ...e,
    value: validateKitEdit(withPieces, e, e.value),
  }));
  const { kit, orphans } = applyKitEdits(withPieces, saved);
  assert.deepEqual(orphans, []);
  assert.equal(kit.name, 'Outra');
  const row = (label: string) => kit.info.find((i) => i.label === label);
  assert.deepEqual(row('CI'), { label: 'CI', value: '5', pending: [] });
  assert.equal(row('Dado de Energia')?.value, 'd10 (Chi)');
  assert.deepEqual(kit.powers[0].tags, ['Postura Rocha']);
  assert.equal(kit.progression[1].techniquePicks, 1);
  assert.equal(kit.progression[0].baseAbilities, 'Nome nó');
  assert.deepEqual(kit.choiceSets[0].options, [{ id: 'for', name: 'Vigor' }]);
  assert.equal(kit.archetypes[0].profile?.protection, 5);
  assert.equal(kit.archetypes[0].availability, 'Ter agulha.');
  const view = selectClassView(
    { edition: 2, slug: kit.slug, name: kit.name, kit, kitEdits: [] } as never,
    { isStaff: true }
  )!;
  assert.equal(targetValues(view, 'info:CI')?.value, '5');
  assert.equal(targetValues(view, 'level:2')?.techniquePicks, '1');
  assert.equal(editLabel(view, edits[0]), 'CI · Valor');
});

test('confirming a pending row is an edit', () => {
  assert.equal(
    matchesDocument(withPieces, edit('info:CI', 'value', '4')),
    false
  );
});

test('refuses values the sheet could not read', () => {
  const refused = (target: string, field: string, value: string) =>
    assert.throws(
      () => validateKitEdit(withPieces, { target, field }, value),
      { name: 'KitEditError' },
      `${target} ${field}`
    );
  refused('info:Proficiências em armas', 'value', 'Todas');
  refused('class', 'energyDie', 'd8');
  refused('level:2', 'techniquePicks', 'dois');
  refused('level:2', 'archetypeMilestone', 'talvez');
  refused('choice:cd', 'options', 'A\nB');
  refused('archetype:tecelao', 'profile', '1, 2');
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
  const marked = 'Escolha uma **técnica ativa** iniciante conhecida.';
  accepts(asks, ...at, marked);
  refusal(base, ...at, marked, /Não acrescente o trecho/);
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

const trio = () =>
  changed((k) => {
    k.choiceSets = [
      {
        id: 'cd',
        name: 'CD',
        options: [
          { id: 'con', name: 'CON' },
          { id: 'des', name: 'DES' },
          { id: 'for', name: 'FOR' },
        ],
        status: 'published',
        pending: [],
      },
      {
        id: 'linha',
        name: 'Linha',
        options: [
          { id: 'a', name: 'Algodão' },
          { id: 'b', name: 'Seda' },
        ],
        status: 'published',
        pending: [],
      },
    ];
    k.powers[0].requires = [
      { kind: 'text', text: 'Ter agulha.' },
      { kind: 'level', min: 2 },
      { kind: 'size', text: 'Ser pequeno.' } as never,
    ];
  });
const saved = (kit: IClassKit, target: string, field: string, value: string) =>
  edit(target, field, validateKitEdit(kit, { target, field }, value));

test('option names follow their ids through a reimport', () => {
  const kit = trio();
  const rename = saved(kit, 'choice:linha', 'options', 'Juta\nSeda');
  const reordered: IClassKit = JSON.parse(JSON.stringify(kit));
  reordered.choiceSets[1].options.reverse();
  assert.deepEqual(
    applyKitEdits(reordered, [rename]).kit.choiceSets[1].options,
    [
      { id: 'b', name: 'Seda' },
      { id: 'a', name: 'Juta' },
    ]
  );
  const grown: IClassKit = JSON.parse(JSON.stringify(kit));
  grown.choiceSets[1].options.unshift({ id: 'c', name: 'Lã' });
  const { kit: after, orphans } = applyKitEdits(grown, [rename]);
  assert.deepEqual(after.choiceSets, grown.choiceSets);
  assert.deepEqual(orphans, [rename]);
  assert.equal(classifyKitEdits(kit, grown, [rename])[0].fate, 'orphan');
  const caught = applyKitEdits(kit, [rename]).kit;
  assert.equal(classifyKitEdits(kit, caught, [rename])[0].fate, 'same');
});

test('requirement wordings follow the line they replaced', () => {
  const kit = trio();
  const typed = 'Levar agulha.\nSer pequeno.';
  const rename = saved(kit, 'power:ponto', 'requirementText', typed);
  const texts = (k: IClassKit) =>
    k.powers[0].requires!.flatMap((r) => ('text' in r ? [r.text] : []));
  const reordered: IClassKit = JSON.parse(JSON.stringify(kit));
  reordered.powers[0].requires!.reverse();
  assert.deepEqual(texts(applyKitEdits(reordered, [rename]).kit), [
    'Ser pequeno.',
    'Levar agulha.',
  ]);
  const replaced: IClassKit = JSON.parse(JSON.stringify(kit));
  replaced.powers[0].requires![0] = { kind: 'text', text: 'Outro.' };
  const { kit: after, orphans } = applyKitEdits(replaced, [rename]);
  assert.deepEqual(after.powers[0].requires, replaced.powers[0].requires);
  assert.deepEqual(orphans, [rename]);
  // Editing again over the edited wording still binds to the document's.
  const standing = applyKitEdits(kit, [rename]).kit;
  const again = edit(
    'power:ponto',
    'requirementText',
    validateKitEdit(kit, rename, 'Usar dedal.\nSer pequeno.', standing)
  );
  assert.equal(texts(applyKitEdits(kit, [again]).kit)[0], 'Usar dedal.');
  const view = selectClassView(
    {
      edition: 2,
      slug: kit.slug,
      name: kit.name,
      kit: standing,
      kitBase: kit,
      kitEdits: [{ ...rename, by: 'a', at: new Date() }],
    } as never,
    { isStaff: true }
  )!;
  assert.equal(view.staff?.edits?.[0].value, typed);
});

test('attribute options cannot trade places', () => {
  const kit = trio();
  const at = ['choice:cd', 'options'] as const;
  refusal(kit, ...at, 'DES\nCON\nFOR', /não pode virar/);
  refusal(kit, ...at, 'SAB\nDES\nFOR', /não pode virar/);
  accepts(kit, ...at, 'CON\nDES\nFOR');
});

test('the DC guard reads abbreviations as the sheet does', () => {
  const kit = changed((k) => (k.archetypes[0].dc = '8 + CON'));
  const at = ['archetype:tecelao', 'dc'] as const;
  refusal(kit, ...at, '8 + con', /Mantenha um atributo/);
  accepts(kit, ...at, '8 + DES');
  accepts(kit, ...at, '8 + MOD energético');
});

test('a summary edit settles only what was pending about it', () => {
  const kit = changed((k) => {
    k.progression[1].pending = [
      'Desenvolvimento universal: x',
      'Habilidades-base: a definir',
    ];
  });
  const { kit: after } = applyKitEdits(kit, [
    edit('level:2', 'summary', 'Ganho novo'),
  ]);
  assert.deepEqual(after.progression[1].pending, [
    'Desenvolvimento universal: x',
  ]);
  const open = selectClassView(
    {
      edition: 2,
      slug: kit.slug,
      name: kit.name,
      kit: { ...after, status: 'published' },
    } as never,
    { isStaff: false }
  )!;
  assert.equal(open.progression[1].summary, 'Ganho novo');
});

test('dice and attributes a class lacks can be filled', () => {
  const kit = changed((k) => {
    delete k.hitDie;
    delete k.energyDie;
    k.info = k.info.filter((i) => i.label !== 'Atributos');
  });
  const edits = [
    saved(kit, 'class', 'hitDie', 'd10'),
    saved(kit, 'class', 'energyDie', 'd6'),
    saved(kit, 'class', 'attributes', 'DES e CON'),
  ];
  const { kit: after } = applyKitEdits(kit, edits);
  const view = selectClassView(
    { edition: 2, slug: kit.slug, name: kit.name, kit: after } as never,
    { isStaff: true }
  )!;
  assert.equal(view.header.hitDie, 'd10');
  assert.equal(view.header.energy?.die, 'd6');
  assert.equal(view.header.attributes, 'DES e CON');
  assert.equal(targetValues(view, 'class')?.attributes, 'DES e CON');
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
