/**
 * Class document importer, pure rules: `npm run test:class-doc`. The fixture
 * is a made-up class; no real rule text belongs in the repository.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildClassDoc,
  diffPaths,
  parseCosts,
  removedIds,
  typeFromText,
  type IClassOverlay,
} from '../lib/classDoc';
import {
  activationGroup,
  classificationProblems,
  classifyActivation,
} from '../lib/classDoc/activation';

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

const FIXTURES = path.join(__dirname, 'fixtures', 'classDoc');
const load = (file: string) =>
  fs.readFileSync(path.join(FIXTURES, file), 'utf8');
const DOC = load('valido.md');
const OVERLAY = JSON.parse(load('valido.overlay.json')) as IClassOverlay;

const edit = (from: string, to: string) => {
  assert.ok(DOC.includes(from), `fixture does not contain ${from}`);
  return DOC.replace(from, to);
};
const messages = (text: string, overlay = OVERLAY) =>
  buildClassDoc(text, overlay)
    .issues.map((i) => `${i.where}: ${i.message}`)
    .join('\n');

const result = buildClassDoc(DOC, OVERLAY);
const kit = result.kit!;
const power = (ref: string) => kit.powers.find((p) => p.ref === ref)!;

test('valid document: no errors, unused numbers only warn', () => {
  assert.deepEqual(
    result.issues.map((i) => `${i.level}:${i.where}`),
    ['warning:Numeração']
  );
});

test('unsettled values are pending, never zero or empty', () => {
  const first = kit.progression[0];
  assert.equal(first.baseAbilities, 'Posturas do Tear; Olho de Agulha');
  assert.equal(kit.progression[1].baseAbilities, undefined);
  assert.equal(kit.progression[1].abilityScorePoints, 2);
  assert.ok(result.pendings.some((p) => p.text.includes('Proficiências')));
  assert.ok(result.pendings.some((p) => p.target === 'P11'));
});

test('summary-only text is flagged and kept literal', () => {
  assert.equal(power('P10').description, 'prende um fio.');
  assert.equal(power('P10').status, 'pending');
});

test('tables, shared rule and costs', () => {
  assert.equal(power('P11').description.endsWith('[[tabela:0]]'), true);
  assert.deepEqual(power('P11').tables?.[0].head, ['Fio', 'Efeito']);
  assert.equal(power('P12').origin, 'shared');
  assert.deepEqual(parseCosts('—'), []);
  assert.deepEqual(parseCosts('2 PC + 3 marcas'), [
    { text: '2 PC', resource: 'pc', amount: 2 },
    { text: '3 marcas', resource: 'marcas', amount: 3 },
  ]);
  assert.deepEqual(parseCosts('CA'), [{ text: 'CA', resource: 'ca' }]);
  assert.deepEqual(parseCosts('Depósito dobrado'), [
    { text: 'Depósito dobrado' },
  ]);
});

test('action type only from the opening of the text', () => {
  assert.equal(typeFromText('Requer X. Reação, 1 PL.'), 'Reação');
  assert.equal(typeFromText('Amplia X: Ação Bônus.'), undefined);
  assert.equal(power('P22').type, 'Reação');
  assert.ok(power('P22').pending.length);
});

test('requirements, upgrades and limits', () => {
  assert.deepEqual(power('P22').requires, [
    { kind: 'archetype', id: 'bordador' },
    { kind: 'power', id: 'ponto-atras' },
  ]);
  assert.deepEqual(power('P22').improves, ['no-cego']);
  assert.deepEqual(power('P22').limits, [{ max: 1, per: 'combat' }]);
  assert.equal(kit.archetypes[0].requires[0].kind, 'race');
});

test('reserved slot, editorial review and missing P numbers', () => {
  assert.equal(kit.archetypes[1].status, 'reserved');
  assert.deepEqual(
    result.review.map((r) => r.target),
    ['P11']
  );
  assert.ok(power('P11').description.includes('Confirmar'));
  assert.match(result.issues[0].message, /P21/);
});

test('a renamed power keeps its id', () => {
  const next = buildClassDoc(DOC.replaceAll('Mão Firme', 'Mão Leve'), OVERLAY, {
    previous: [{ id: 'mao-firme', ref: 'P20', name: 'Mão Firme' }],
  });
  const renamed = next.kit!.powers.find((p) => p.ref === 'P20')!;
  assert.equal(renamed.name, 'Mão Leve');
  assert.equal(renamed.id, 'mao-firme');
});

const named = (name: string) => kit.powers.find((p) => p.name === name)!;

test('unnumbered powers: summary, full text, ids by current name', () => {
  const quick = named('Laço Rápido');
  assert.equal(quick.ref, undefined);
  assert.equal(quick.origin, 'general');
  assert.equal(quick.summary, 'Laça na hora.');
  assert.equal(quick.description, 'O laço sai antes do aviso.');
  assert.deepEqual(quick.limits, [{ max: 1, per: 'turn' }]);
  const next = buildClassDoc(DOC, OVERLAY, {
    previous: [{ id: 'antigo', ref: 'P99', name: 'Laço Rápido' }],
  });
  assert.equal(
    next.kit!.powers.find((p) => p.name === quick.name)!.id,
    'antigo'
  );
  const gone = buildClassDoc(DOC, OVERLAY, {
    previous: [{ id: 'sumido', name: 'Outro' }],
  });
  assert.ok(gone.issues.some((i) => /sumiu/.test(i.message)));
});

test('stance cost: the second number replaces the first', () => {
  // "PL" is not a resource the importer knows: add one that is.
  const doc = DOC.replace('3 PL; Calma 2', '3 PC; Calma 2');
  const costs = buildClassDoc(doc, OVERLAY).kit!.powers.find(
    (p) => p.name === 'Laço Rápido'
  )!.costs;
  assert.deepEqual(costs, [
    {
      text: '3 PC (2 PC em postura Calma)',
      resource: 'pc',
      amount: 3,
      stance: { id: 'calma', amount: 2 },
    },
  ]);
  // Not a stance: literal, and pending.
  const slow = named('Laço Lento');
  assert.deepEqual(slow.costs, [{ text: '3 PL; Pressa 2' }]);
  assert.ok(slow.pending.some((p) => p.includes('Pressa 2')));
});

test('base abilities and stances', () => {
  assert.equal(named('Posturas do Tear').level, 1);
  assert.equal(named('Posturas do Tear').type, 'Escolha');
  assert.equal(named('Olho de Agulha').origin, 'base');
  assert.equal(
    kit.stances[0].summary,
    'Níveis 1: Esperar. Níveis 2: Esperar mais.'
  );
  assert.equal(kit.stanceSwitch?.text, 'A troca custa um respiro.');
  assert.match(
    messages(edit('|     1 | Olho de Agulha  |', '|     1 | Olho Cego |')),
    /não tem texto/
  );
});

test('list items and the closing paragraph of an archetype', () => {
  assert.equal(
    named('Arremate').description,
    'Escolha um fim:\n- Cortar: solta o fio.\n- Atar: prende o fio.\nVale um só.'
  );
  assert.equal(
    kit.archetypes[0].description.at(-1),
    'O Bordador guarda as sobras. Os benefícios do arquétipo não se acumulam.'
  );
  assert.ok(kit.notes.some((n) => n.text === 'E1 — Linha — Uma por vez'));
});

test('unread lines fail the import', () => {
  assert.match(
    messages(`${DOC}\n## Apêndice\n\nSobrou.\n`),
    /Linha não lida: Sobrou/
  );
});

test('table and text names must agree', () => {
  assert.match(
    messages(edit('|  20 | Mão Firme |', '|  20 | Mão Fraca |')),
    /difere do texto/
  );
  assert.match(
    messages(edit('|     6 | Ponto Atrás |', '|     6 | Ponto Adiante |')),
    /não tem texto/
  );
});

test('the overlay must quote the document', () => {
  const overlay: IClassOverlay = {
    ...OVERLAY,
    pendings: [{ target: 'P11', text: 'x', quote: 'frase inventada' }],
  };
  assert.match(messages(DOC, overlay), /não existe no documento/);
});

test('counts and requirements are mandatory', () => {
  const counts = { ...OVERLAY, expected: { levels: 20 } };
  assert.match(messages(DOC, counts), /levels: esperado 20, lido 2/);
  const bare = { ...OVERLAY, requirements: [] };
  assert.match(messages(DOC, bare), /Requisito sem estrutura/);
});

test('diffPaths points at what changed', () => {
  assert.deepEqual(diffPaths({ a: [{ b: 1 }] }, { a: [{ b: 2 }] }), ['a.0.b']);
  assert.deepEqual(diffPaths(kit, structuredClone(kit)), []);
});

test('prose the player must read is a visible rule, literally', () => {
  const doc = edit(
    '## Progressão\n',
    '## Progressão\n\nPode adiar o arquétipo.\n\n- PV no máximo.\n\nNota editorial: só a equipe.\n'
  );
  const read = buildClassDoc(doc, OVERLAY).kit!;
  assert.deepEqual(read.sharedRules, [
    'Pode adiar o arquétipo.',
    'PV no máximo.',
    'Fios não cortam aliados.',
  ]);
  assert.ok(read.notes.some((n) => n.text === 'Nota editorial: só a equipe.'));
  assert.ok(!kit.sharedRules.some((r) => /tear/i.test(r)));
});

test('an editorial sentence stays public and is listed for review', () => {
  const sentence =
    'Aplicar a regra de Agarrão vigente, sem criar uma regra substituta.';
  const read = buildClassDoc(
    edit('Refaz um nó.', `Refaz um nó. ${sentence}`),
    OVERLAY
  );
  assert.ok(read.review.some((r) => r.excerpt === sentence));
  const found = read.kit!.powers.find((p) => p.ref === 'P11')!;
  assert.ok(found.description.includes(sentence));
});

test('an unrecognised closing paragraph stays in the ability and warns', () => {
  const doc = edit(' Os benefícios do arquétipo não se acumulam.', '');
  const read = buildClassDoc(doc, OVERLAY);
  const last = read.kit!.powers.find((p) => p.name === 'Arremate')!;
  assert.ok(last.description.endsWith('\n\nO Bordador guarda as sobras.'));
  assert.ok(!read.kit!.archetypes[0].description.join().includes('sobras'));
  assert.ok(
    read.issues.some((i) => i.level === 'warning' && i.where === 'Arremate')
  );
});

test('ids that would disappear are listed, renames included', () => {
  assert.deepEqual(removedIds(undefined, kit), []);
  assert.deepEqual(removedIds(kit, structuredClone(kit)), []);
  const renamed = buildClassDoc(DOC.replaceAll('Laço Lento', 'Laço Manso'), {
    ...OVERLAY,
  }).kit!;
  assert.deepEqual(removedIds(kit, renamed), [
    'power:laco-lento ("Laço Lento")',
  ]);
});

test('an energy die must be quoted by its own archetype', () => {
  const overlay: IClassOverlay = {
    ...OVERLAY,
    archetypeEnergy: [
      {
        id: 'nada',
        pool: 'chi',
        die: 'd12',
        attribute: 'con',
        fromLevel: 3,
        quote: 'não está no documento',
      },
    ],
  };
  assert.match(messages(DOC, overlay), /não existe no documento/);
});

test('a power entry must quote that power, not just the document', () => {
  const overlay: IClassOverlay = {
    ...OVERLAY,
    powers: [{ ref: 'P22', quote: 'o laço sai antes do aviso' }],
  };
  assert.match(messages(DOC, overlay), /não está em "Nó Duplo"/);
});

test('a tagless leveled paragraph is a base ability, one per rank', () => {
  const text = edit(
    '**Olho de Agulha.** [Fio]',
    '**Laçada I e II — níveis 2 e 4.** Puxa a linha.\n\n**Olho de Agulha.** [Fio]'
  ).replace(
    '|     1 | Olho de Agulha  | Passiva | —     |',
    '|     1 | Olho de Agulha  | Passiva | —     |\n|     2 | Laçada I | Passiva | — |\n|     4 | Laçada II | Passiva | — |'
  );
  const powers = buildClassDoc(text, OVERLAY).kit!.powers.filter((p) =>
    p.name.startsWith('Laçada')
  );
  assert.deepEqual(
    powers.map((p) => [p.name, p.level, p.description]),
    [
      ['Laçada I', 2, 'Puxa a linha.'],
      ['Laçada II', 4, 'Puxa a linha.'],
    ]
  );
});

test('retraining at the current level marks every technique', () => {
  const quote = 'O Tecelão costura o campo.';
  const marked = buildClassDoc(DOC, {
    ...OVERLAY,
    retrainAtCurrentLevel: { quote },
  }).kit!.powers;
  for (const p of marked) {
    const technique = p.origin === 'general' || p.origin === 'exclusive';
    assert.equal(!!p.retrainByLevel, technique && p.level !== undefined);
  }
});

test('an archetype proficiency is quoted by its own ability', () => {
  const read = (
    entry: NonNullable<IClassOverlay['archetypeProficiencies']>[number]
  ) => ({ ...OVERLAY, archetypeProficiencies: [entry] });
  const doc = edit(
    'prende um fio.',
    'prende um fio. Ganha proficiência em Arcanismo.'
  );
  const entry = {
    id: 'bordador',
    ref: 'P10',
    skill: 'Arcanismo',
    quote: 'Ganha proficiência em Arcanismo.',
  };
  assert.deepEqual(
    buildClassDoc(doc, read(entry)).kit!.archetypes[0].proficiencies,
    [
      {
        powerId: buildClassDoc(doc, OVERLAY).kit!.powers.find(
          (p) => p.ref === 'P10'
        )!.id,
        skill: 'Arcanismo',
      },
    ]
  );
  assert.match(messages(DOC, read(entry)), /não existe no documento/);
  assert.match(
    messages(doc, read({ ...entry, skill: 'Medicina' })),
    /fora do trecho citado/
  );
  assert.match(
    messages(doc, read({ ...entry, ref: 'P11' })),
    /não está em "Ponto Atrás"/
  );
  assert.match(
    messages(doc, read({ ...entry, skill: undefined })),
    /perícia OU a linha/
  );
});

// ── Second layout: numbered sections and technique rows ──

const COMPACT = load('compacto.md');
const COMPACT_OVERLAY: IClassOverlay = {
  requirements: [
    {
      target: 'archetype:bordador',
      requirement: { kind: 'text', text: 'Tamanho pequeno.' },
      quote: 'tamanho pequeno',
    },
  ],
};
const compact = buildClassDoc(COMPACT, COMPACT_OVERLAY);
const woven = compact.kit!;
const piece = (name: string) => woven.powers.find((p) => p.name === name)!;

test('compact layout: no errors and nothing left unread', () => {
  assert.deepEqual(compact.issues, []);
  assert.equal(woven.slug, 'tecelao');
  assert.equal(woven.docVersion, '0.3');
  assert.deepEqual(woven.roles, ['Controle', 'Apoio', 'Mobilidade']);
  assert.equal(woven.identity, 'O Tecelão luta com fios.');
  assert.equal(woven.resourceLabel, 'Chi (PC)');
  assert.ok(woven.info.some((i) => i.label === 'Proficiências em armas'));
  assert.deepEqual(
    woven.sharedRules.map((r) => r.split(':')[0]),
    ['Agulhas', 'As notas usam a escala de um a cinco.', 'Seleção']
  );
  assert.ok(woven.notes.some((n) => /dependências editoriais/.test(n.text)));
});

test('compact layout: ranks are named by the progression', () => {
  assert.deepEqual(
    woven.powers
      .filter((p) => p.origin === 'base')
      .map((p) => [p.name, p.level]),
    [
      ['Nó', 1],
      ['Laçada I', 1],
      ['Laçada II', 5],
    ]
  );
  assert.equal(piece('Nó').summary, 'Prende.');
  assert.equal(piece('Nó').description, 'Prende o fio ao alvo.');
  assert.deepEqual(piece('Laçada I').limits, [{ max: 1, per: 'long-rest' }]);
  assert.match(
    messages(COMPACT.replace('Laçada II', 'Outra'), COMPACT_OVERLAY),
    /não nomeia o estágio do nível 5/
  );
});

test('compact layout: archetype profile and ability tags', () => {
  const [a] = woven.archetypes;
  assert.deepEqual(a.roles, ['Pontos', 'Remendos', 'Costura fina']);
  assert.equal(a.availability, 'Tamanho pequeno.');
  assert.equal(a.profile?.protection, 5);
  assert.deepEqual(a.description, ['Não é alfaiate.', 'Trabalha sentado.']);
  assert.equal(a.notes.length, 1);
  const back = piece('Ponto Atrás');
  assert.equal(back.level, 3);
  assert.equal(back.type, 'Reação');
  assert.deepEqual(back.costs, [{ text: '1 PC', resource: 'pc', amount: 1 }]);
});

test('compact layout: a technique row gives id, cost, limit and need', () => {
  const long = piece('Fio Longo');
  assert.equal(long.ref, 'TEC-T02');
  assert.equal(long.origin, 'exclusive');
  assert.equal(long.type, undefined);
  assert.deepEqual(long.costs, [{ text: '+1 PC', resource: 'pc', amount: 1 }]);
  assert.deepEqual(long.limits, [{ max: 1, per: 'own-turn' }]);
  assert.deepEqual(long.requires, [
    { kind: 'archetype', id: 'bordador' },
    { kind: 'power', id: 'ponto-atras' },
  ]);
  assert.equal(piece('Fio Curto').type, 'Passiva');
  assert.equal(woven.image?.url, 'https://i.imgur.com/capa.png');
  assert.equal(woven.archetypes[0].image?.alt, 'Bordador');
});

// ── Activations and triggers ─────────────────────────────

const groupOf = (label: string | undefined, description?: string) => {
  const read = classifyActivation(label, description);
  return 'reason' in read ? 'pendente' : activationGroup(read);
};

test('activation: every label of the four classes', () => {
  const table: Record<string, string[]> = {
    standard: [
      'Ação Padrão',
      'Ação Padrão (aprimoramento)',
      'Ação Padrão, integrada ao ataque',
      'Ação Padrão integrada ao ataque',
    ],
    bonus: ['Ação Bônus', 'Ação Bônus (aprimoramento)'],
    reaction: ['Reação', 'Reação (aprimoramento)', 'Reação condicional'],
    full: ['Ação Completa'],
    passive: [
      'Passiva',
      'Passiva condicional',
      'Passiva (escolha)',
      'Passiva, escolha',
      'Passiva / escolhas',
      'Passiva (aprimoramento)',
      'Passiva (escolha/aprimoramento)',
      'Passiva (configuração)',
      'Escolha / passiva',
    ],
    free: ['Livre', 'Ativação livre'],
    conditional: [
      'Condicional',
      'Aprimoramento de Leitura Marcial',
      'Condicional integrada ao acerto',
      'Condicional integrada ao segundo acerto',
      'Condicional, integrada ao ataque',
      'Condicional, integrada à manobra Desarmar',
      'Condicional, integrada à segunda transição',
      'Condicional, ataque básico imediato',
      'Condicional, após falha própria',
      'Condicional, efeito de Entre a Cruz e a Espada',
      'Condicional, aprimoramento de Juramento da Tempestade',
      'Condicional, Feito Marcante',
    ],
    combined: [
      'Ação Padrão + Movimentação',
      'Movimentação + Ação Padrão de ataque',
    ],
    alternative: ['Ação Bônus ou Reação'],
    parts: [
      'Ação Bônus / condicional',
      'Ação Bônus; canalização por Reação',
      'Ação Bônus; interceptação por Reação',
      'Passiva; Reação para combinação',
    ],
    variable: [
      'Variável por perfil',
      'Variável conforme divindade',
      'Ação variável (original da técnica copiada)',
      'Condicional / Reação do Guardião',
    ],
    feature: ['Recurso exclusivo', 'Evolução'],
    pendente: [
      'Especial',
      'Escolha / Ação Bônus',
      'Integrada ou Ação Bônus',
      'Integrada',
      'Integrada ao Switch',
      'Integrada à Ação Padrão',
      'Integrada a Um por Todos',
    ],
  };
  for (const [group, labels] of Object.entries(table)) {
    for (const label of labels) assert.equal(groupOf(label), group, label);
  }
});

test('activation: combined, "or", "and" and variable are told apart', () => {
  assert.deepEqual(classifyActivation('Ação Padrão + Movimentação'), {
    activations: [{ kind: 'combined', resources: ['standard', 'movement'] }],
  });
  assert.deepEqual(classifyActivation('Ação Bônus ou Reação'), {
    activations: [{ kind: 'bonus' }, { kind: 'reaction' }],
    activationMode: 'or',
  });
  assert.deepEqual(classifyActivation('Passiva; Reação para combinação'), {
    activations: [
      { kind: 'passive' },
      { kind: 'reaction', note: 'combinação' },
    ],
    activationMode: 'and',
  });
  assert.deepEqual(classifyActivation('Variável conforme divindade'), {
    activationVariesBy: 'divindade',
  });
  assert.deepEqual(classifyActivation('Escolha / passiva'), {
    activations: [{ kind: 'passive', note: 'escolha na aquisição' }],
  });
});

test('activation: the acquisition note only where the texts confirm it', () => {
  const noteOf = (label: string) => {
    const read = classifyActivation(label);
    assert.ok(!('reason' in read), label);
    return read.activations?.[0].note;
  };
  for (const label of [
    'Escolha / passiva',
    'Passiva, escolha',
    'Passiva (escolha/aprimoramento)',
  ]) {
    assert.equal(noteOf(label), 'escolha na aquisição', label);
  }
  // Some abilities with these labels pick in play.
  for (const label of ['Passiva (escolha)', 'Passiva / escolhas']) {
    assert.equal(noteOf(label), undefined, label);
  }
});

test('activation: an upgrade with no label is Condicional', () => {
  const upgrade = '+1 PC ao usar Impacto de Ruptura; acrescenta Prof.';
  assert.equal(groupOf(undefined, upgrade), 'conditional');
  for (const label of ['Ação Relâmpago', 'Ação Padrão + Fôlego', undefined]) {
    assert.equal(groupOf(label), 'pendente', label);
  }
});

test('activation: hand-written classifications are checked', () => {
  const ok = (value: unknown) =>
    assert.deepEqual(classificationProblems(value as never), []);
  const bad = (value: unknown) =>
    assert.ok(
      classificationProblems(value as never).length > 0,
      JSON.stringify(value)
    );
  const two = [{ kind: 'passive' }, { kind: 'reaction' }];
  ok({ activations: [{ kind: 'free', note: 'x', trigger: 'y' }] });
  ok({ activations: two, activationMode: 'and' });
  ok({ activationVariesBy: 'perfil' });
  ok({ activationVariesBy: 'executor', activations: two });
  ok({ feature: true });
  bad({ activations: 'passive' });
  bad({ activations: { kind: 'passive' } });
  bad({ activations: [] });
  bad({ activations: [null] });
  bad({ activations: [{ kind: 'toString' }] });
  bad({ activations: [{ kind: 'passive', resources: ['bonus'] }] });
  bad({ activations: [{ kind: 'combined', resources: ['bonus'] }] });
  bad({ activations: [{ kind: 'combined', resources: 'ab' }] });
  bad({ activations: [{ kind: 'passive', note: 2 }] });
  bad({ activations: [{ kind: 'passive', gatilho: 'x' }] });
  bad({ activations: [{ kind: ['passive'] }] });
  bad({
    activations: [
      { kind: 'combined', resources: ['bonus', 'movement', 'bonus'] },
    ],
  });
  bad({ activations: [{ kind: 'passive', trigger: ' ' }] });
  bad({ activations: [{ kind: 'passive', note: '' }] });
  bad({ activations: two });
  bad({ activations: two, activationMode: 'ou' });
  bad({ activations: [two[0]], activationMode: 'or' });
  bad({ activationMode: 'and' });
  bad({ activations: two, activationMode: 'or', activationVariesBy: 'x' });
  bad({ activationVariesBy: '' });
  bad({ activationVariesBy: 3 });
  bad({ feature: false });
  bad({ feature: true, activations: two });
});

test('costs: MP, ammunition and amounts joined by "e"', () => {
  assert.deepEqual(parseCosts('2 PC e 3 munições'), [
    { text: '2 PC', resource: 'pc', amount: 2 },
    { text: '3 munições', resource: 'municao', amount: 3 },
  ]);
  assert.deepEqual(parseCosts('2 MP'), [
    { text: '2 MP', resource: 'pm', amount: 2 },
  ]);
  assert.equal(parseCosts('Depósito e espera').length, 1);
});

/** The narrator's examples, as a document with labelled lines would be. */
const LABELLED = COMPACT.replace(
  '## 3. Arquétipos',
  `**Disparo em Movimento — nível 1.** [Passiva]
Move e atira.
Gatilho: Acertar o primeiro disparo elegível.

**Selo de Ressonância — nível 1.** [2 MP] [3 turnos próprios] [12 m] [1/ativação do Selo]
Ativação: Condicional.
Gatilho: Acertar um disparo com munição arcana.

Marca o alvo.

**Rajada de Infantaria — nível 1.** [Ação Padrão] [2 PC e 3 munições]
Atira muitas vezes.

**Impacto de Ruptura — nível 1.**  [Impacto]
Rompe.
Ativação: Condicional.
Custo: 2 PC.
Limite: Uma vez por turno próprio.
Duração: Instantânea.
Alcance: Toque.
Requisitos: Alvo marcado.

**Sem Custo — nível 1.** [Após acerto] [0 PC]
Nada.

## 3. Arquétipos`
);
const labelled = buildClassDoc(LABELLED);
const shot = (name: string) =>
  labelled.kit!.powers.find((p) => p.name === name)!;

test('labelled lines and tags fill each field apart', () => {
  const moving = shot('Disparo em Movimento');
  assert.deepEqual(moving.activations, [{ kind: 'passive' }]);
  assert.equal(moving.trigger, 'Acertar o primeiro disparo elegível');
  assert.deepEqual(moving.costs, []);

  const seal = shot('Selo de Ressonância');
  assert.deepEqual(seal.activations, [{ kind: 'conditional' }]);
  assert.equal(seal.type, 'Condicional');
  assert.equal(seal.trigger, 'Acertar um disparo com munição arcana');
  assert.deepEqual(seal.costs, [{ text: '2 MP', resource: 'pm', amount: 2 }]);
  assert.equal(seal.duration, '3 turnos próprios');
  assert.equal(seal.range, '12 m');
  assert.equal(seal.limitNote, '1/ativação do Selo');

  const volley = shot('Rajada de Infantaria');
  assert.deepEqual(volley.activations, [{ kind: 'standard' }]);
  assert.deepEqual(
    volley.costs.map((c) => [c.amount, c.resource]),
    [
      [2, 'pc'],
      [3, 'municao'],
    ]
  );

  const breach = shot('Impacto de Ruptura');
  assert.deepEqual(breach.limits, [{ max: 1, per: 'own-turn' }]);
  assert.equal(breach.duration, 'Instantânea');
  assert.equal(breach.range, 'Toque');
  assert.deepEqual(breach.requires, [{ kind: 'text', text: 'Alvo marcado' }]);
  assert.deepEqual(breach.costs, [{ text: '2 PC', resource: 'pc', amount: 2 }]);
});

test('no cost is not Passiva, and undefined fields stay absent', () => {
  const free = shot('Sem Custo');
  assert.equal(free.activations, undefined);
  assert.equal(free.trigger, undefined);
  assert.equal(free.status, 'draft');
  assert.ok(labelled.unclassified.some((u) => u.target === 'power:sem-custo'));
  assert.equal(labelled.counts['activation:none'] > 0, true);
});

test('a technique table may bring the labelled columns', () => {
  const doc = buildClassDoc(
    COMPACT.replace(
      /\| ID \| Técnica \| Nível \| Descrição completa \|\n\|---\|---\|---:\|---\|\n\| TEC-T01 .*\n/,
      `| ID | Técnica | Nível | Descrição completa | Ativação | Gatilho |
|---|---|---:|---|---|---|
| TEC-T01 | Fio Curto | 1 | Encurta o fio. | Reação | Ao receber dano |
`
    )
  );
  const short = doc.kit!.powers.find((p) => p.ref === 'TEC-T01')!;
  assert.deepEqual(short.activations, [{ kind: 'reaction' }]);
  assert.equal(short.trigger, 'Ao receber dano');
});

test('overlay declares activation and trigger, only with a true quote', () => {
  const entry = {
    ref: 'P10',
    activations: [{ kind: 'conditional' as const }],
    trigger: 'Ao prender um fio',
    quote: 'prende um fio.',
  };
  const done = buildClassDoc(DOC, {
    ...OVERLAY,
    powers: [...(OVERLAY.powers ?? []), entry],
  });
  const target = done.kit!.powers.find((p) => p.ref === 'P10')!;
  assert.deepEqual(target.activations, entry.activations);
  assert.equal(target.trigger, entry.trigger);
  assert.ok(!done.unclassified.some((u) => u.target === 'P10'));
  const fake = messages(DOC, {
    ...OVERLAY,
    powers: [{ ...entry, quote: 'frase inventada' }],
  });
  assert.match(fake, /Trecho citado não existe/);
});

/** `lines` as the text of one extra base ability. */
const readLines = (lines: string) => {
  const doc = buildClassDoc(
    COMPACT.replace(
      '## 3. Arquétipos',
      `**Nó de Prova — nível 1.** [Passiva]\n${lines}\n\n## 3. Arquétipos`
    )
  );
  const power = doc.kit!.powers.find((p) => p.name === 'Nó de Prova')!;
  return { power, issues: doc.issues.map((i) => i.message).join('\n') };
};

test('a labelled line stays out of the summary decision', () => {
  const only = readLines('Resumo: faz algo.\nAtivação: Reação').power;
  assert.equal(only.summary, undefined);
  assert.equal(only.description, 'faz algo.\n\nAtivação: Reação');
  assert.ok(only.pending.some((p) => /resumo/i.test(p)));

  const first = readLines(
    'Ativação: Reação\nResumo: faz algo.\nDescrição completa: faz tudo.'
  ).power;
  assert.equal(first.summary, 'Faz algo.');
  assert.equal(first.description, 'Ativação: Reação\n\nFaz tudo.');

  const alone = readLines('Ativação: Reação\nResumo: faz algo.').power;
  assert.equal(alone.description, 'Ativação: Reação\n\nfaz algo.');
});

test('a labelled line followed by loose text is ambiguous, not cut', () => {
  const wrapped = readLines('Gatilho: quando um aliado\nsofre dano.');
  assert.equal(wrapped.power.trigger, undefined);
  assert.equal(
    wrapped.power.description,
    'Gatilho: quando um aliado sofre dano.'
  );
  assert.match(wrapped.issues, /"Gatilho:" seguido de texto/);

  const apart = readLines('Gatilho: ao sofrer dano.\nAlcance: 3 m.\n\nRevida.');
  assert.equal(apart.power.trigger, 'ao sofrer dano');
  assert.equal(apart.power.range, '3 m');
  assert.doesNotMatch(apart.issues, /seguido de texto/);
});

test('the colon of a label may sit outside the bold', () => {
  const { power } = readLines('**Ativação**: Reação');
  assert.deepEqual(power.activations, [{ kind: 'reaction' }]);
});

test('"Até" is a duration only before an expression of time', () => {
  const duration = (tag: string) =>
    buildClassDoc(
      COMPACT.replace(
        '## 3. Arquétipos',
        `**Nó de Prova — nível 1.** [${tag}]\nAmarra.\n\n## 3. Arquétipos`
      )
    ).kit!.powers.find((p) => p.name === 'Nó de Prova')!.duration;
  for (const tag of [
    'Até início do próximo turno próprio',
    'Até o fim do combate',
    'Até 3 rodadas',
    '2 turnos',
  ]) {
    assert.equal(duration(tag), tag);
  }
  for (const tag of ['Até 3 alvos', 'Até a metade do dano']) {
    assert.equal(duration(tag), undefined, tag);
  }
});

test('overlay activations that are not a list are an issue', () => {
  const broken = messages(DOC, {
    ...OVERLAY,
    powers: [
      { ref: 'P10', activations: 'reaction' as never, quote: 'prende um fio.' },
    ],
  });
  assert.match(broken, /precisam ser uma lista/);
});

const declared = (...powers: object[]) =>
  buildClassDoc(DOC, {
    ...OVERLAY,
    powers: [...(OVERLAY.powers ?? []), ...(powers as never[])],
  });
const p10 = (entry: object) =>
  declared({ ref: 'P10', quote: 'prende um fio.', ...entry });
const read = (doc: ReturnType<typeof declared>) => {
  const power = doc.kit!.powers.find((p) => p.ref === 'P10')!;
  const { activations, activationMode, activationVariesBy, feature } = power;
  return JSON.parse(
    JSON.stringify({
      activations,
      activationMode,
      activationVariesBy,
      feature,
    })
  );
};

test('overlay declares parts, a dependency or a characteristic', () => {
  const parts = {
    activations: [
      { kind: 'passive', note: 'benefício automático', trigger: 'Ao errar' },
      { kind: 'conditional', note: 'gasto', trigger: 'Ao acertar' },
    ],
    activationMode: 'and',
  };
  for (const value of [
    parts,
    { activationVariesBy: 'divindade' },
    { feature: true },
  ]) {
    const doc = p10(value);
    assert.deepEqual(read(doc), value);
    assert.ok(!doc.unclassified.some((u) => u.target === 'P10'));
  }
  assert.equal(p10({ feature: true }).counts['activation:feature'], 1);
  assert.equal(
    p10({ activationVariesBy: 'x' }).counts['activation:variable'],
    1
  );
  assert.equal(p10(parts).counts['activation:parts'], 1);
});

test('overlay replaces the whole classification, or none of it', () => {
  const both = declared(
    {
      ref: 'P10',
      quote: 'prende um fio.',
      activations: [{ kind: 'bonus' }, { kind: 'reaction' }],
      activationMode: 'or',
    },
    { ref: 'P10', quote: 'prende um fio.', activationVariesBy: 'perfil' }
  );
  assert.deepEqual(read(both), { activationVariesBy: 'perfil' });

  const broken = p10({ activations: [{ kind: 'free' }], feature: true });
  assert.deepEqual(read(broken), read(declared()));
  assert.ok(broken.issues.some((i) => /Característica/.test(i.message)));
});

test('the unclassified list carries id, name, label and reason', () => {
  const free = labelled.unclassified.find((u) => u.id === 'sem-custo')!;
  assert.equal(free.name, 'Sem Custo');
  assert.equal(free.target, 'power:sem-custo');
  assert.ok(free.text);
});

test('overlay text fields that are not filled text are an issue', () => {
  for (const field of ['trigger', 'duration', 'range', 'limitNote']) {
    for (const value of [5, ['x'], '', '  ', null]) {
      const doc = p10({ [field]: value });
      assert.ok(
        doc.issues.some(
          (i) =>
            i.level === 'error' &&
            i.message === `"${field}" precisa ser um texto.`
        ),
        `${field}: ${JSON.stringify(value)}`
      );
    }
  }
});

test('a quote that is not text is reported, not thrown', () => {
  const doc = p10({ quote: 5, trigger: 'Acertar' });
  assert.ok(doc.issues.some((i) => /Trecho citado não existe/.test(i.message)));
});

test('an unknown field in a power of the overlay is named', () => {
  const doc = p10({ activation: 'passive' });
  assert.ok(
    doc.issues.some(
      (i) => i.level === 'error' && /"activation"/.test(i.message)
    )
  );
});

test('a costed ability read as Passiva only warns, unless declared', () => {
  const doc = COMPACT.replace(
    '## 3. Arquétipos',
    `**Nó Pago — nível 1.** [2 PC] [Passiva]
Amarra.

**Nó Grátis — nível 1.** [Passiva]
Amarra.

**Nó Zerado — nível 1.** [0 PC] [Passiva]
Amarra.

## 3. Arquétipos`
  );
  const warned = (overlay: IClassOverlay) =>
    buildClassDoc(doc, overlay)
      .issues.filter((i) => /gasto opcional/.test(i.message))
      .map((i) => `${i.level}:${i.where}`);
  assert.deepEqual(warned({}), ['warning:power:no-pago']);
  assert.deepEqual(
    warned({
      powers: [
        {
          ref: 'power:no-pago',
          activations: [{ kind: 'passive' }],
          quote: 'Amarra.',
        },
      ],
    }),
    []
  );
});

test('class weapon rule: the quote must exist and name what it grants', () => {
  const quote = 'Armas simples e marciais de Acuidade.';
  const text = `${DOC}\n${quote}\n`;
  const rule = (
    clauses: NonNullable<
      NonNullable<IClassOverlay['combat']>['weaponProficiency']
    >['clauses'],
    cited = quote
  ): IClassOverlay => ({
    ...OVERLAY,
    combat: { weaponProficiency: { clauses, quote: cited } },
  });
  const clauses = [
    { training: ['Simples'] },
    { training: ['Marcial'], properties: ['Acuidade'] },
  ];
  assert.deepEqual(
    buildClassDoc(text, rule(clauses)).kit!.combat?.weaponProficiency,
    { clauses }
  );
  for (const [overlay, message] of [
    [rule(clauses, 'Armas de cerco.'), /Trecho citado não existe/],
    [rule([{ training: ['Exótica'] }]), /fora do trecho citado/],
    [rule([{ properties: ['Versátil'] }]), /fora do trecho citado/],
    [rule([{}]), /Cláusula vazia/],
  ] as const) {
    assert.match(messages(text, overlay), message);
    assert.equal(
      buildClassDoc(text, overlay).kit!.combat?.weaponProficiency,
      undefined
    );
  }
});

console.log(`\n${passed} testes passaram.`);
