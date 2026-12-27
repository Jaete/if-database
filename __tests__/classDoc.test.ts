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

console.log(`\n${passed} testes passaram.`);
