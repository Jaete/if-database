/**
 * Talentos concedidos derivados e o "possuído" único. Puro, sem banco:
 * `npm run test:talentgrants`.
 */
import assert from 'node:assert/strict';
import { deriveGrantedTalents, resolveOneOfNames } from '../lib/grantedTalents';
import type { IGrantClass, IGrantDefinition } from '../lib/grantedTalents';
import {
  buildKnownTalentNames,
  ownedTalentNames,
  talentLockReasons,
} from '../lib/talentLock';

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
const klass: IGrantClass = {
  slug: 'atirador',
  levels: [
    { level: 1, grants: [{ options: [opt('Estilo do Atirador')] }] },
    {
      level: 3,
      grants: [{ options: [opt('Mira Fria'), opt('Mão Firme')] }],
    },
    { level: 5, grants: [{ options: [opt('Olho de Águia')] }] },
  ],
  features: [
    { name: 'Estilo do Atirador' },
    { name: 'Mira Fria' },
    { name: 'Mão Firme' },
    { name: 'Olho de Águia' },
  ],
  archetypes: [
    {
      slug: 'franco',
      features: [
        { name: 'Tiro Longo', level: 5 },
        { name: 'Tiro Mestre', level: 9 },
      ],
    },
  ],
} as unknown as IGrantClass;

const def = (
  ref: string,
  sourceKind: IGrantDefinition['sourceKind'],
  sourceName: string,
  grants: IGrantDefinition['grants'],
  sourceText?: string
): IGrantDefinition => ({ ref, sourceKind, sourceName, grants, sourceText });
const named = (id: string, names: string[], extra = {}) => ({
  id,
  target: { kind: 'named' as const, names },
  ...extra,
});

const defs: IGrantDefinition[] = [
  def('talent:atirador:pontaria-critico', 'talent', 'Pontaria: Crítico', [
    named('g1', ['Foco em Crítico'], { ignorePrerequisites: true }),
  ]),
  def('feature:atirador:estilo-do-atirador', 'feature', 'Estilo do Atirador', [
    named('g1', ['Saque Rápido'], { treatAs: true, note: 'só armadura leve' }),
  ]),
  def('feature:atirador:mao-firme', 'feature', 'Mão Firme', [
    named('g1', ['Tiro Preciso'], {
      fallback: {
        kind: 'category' as const,
        category: 'combate',
      },
    }),
  ]),
  def('feature:atirador:mira-fria', 'feature', 'Mira Fria', [
    named('g1', ['Olhar Frio']),
  ]),
  def('arch:atirador/franco:tiro-longo', 'arch', 'Tiro Longo', [
    named('g1', ['Alcance Maior']),
  ]),
  def('arch:atirador/franco:tiro-mestre', 'arch', 'Tiro Mestre', [
    named('g1', ['Tiro de Mestre']),
  ]),
  def('cat:atirador/tecnicas:tecnica-um', 'cat', 'Técnica Um', [
    named('g1', ['Fôlego Curto']),
  ]),
  def('talent:atirador:truque', 'talent', 'Truque', [
    {
      id: 'g1',
      target: { kind: 'category', category: 'combate' },
    },
    {
      id: 'g2',
      target: { kind: 'named', names: ['Primeiro'] },
      onRepeat: { kind: 'named', names: ['Segundo'] },
    },
  ]),
  def('feature:atirador:olho-de-aguia', 'feature', 'Olho de Águia', [
    {
      id: 'g1',
      levels: [5, 9, 15],
      target: { kind: 'category', category: 'estilo' },
    },
  ]),
];

const sheet = (extra: object = {}) => ({
  level: 1,
  talents: [] as { key: string; level: number; name: string }[],
  ...extra,
});
const classKeys = new Set([
  'atirador:pontaria-critico',
  'atirador:truque',
  'atirador:treinamento',
]);
const run = (s: ReturnType<typeof sheet>, extra = {}) =>
  deriveGrantedTalents(s, klass, defs, {
    classTalentKeys: classKeys,
    ...extra,
  });
const names = (r: ReturnType<typeof run>) => r.granted.map((g) => g.name);

test('característica alcançada concede; a de nível acima não', () => {
  const r = run(sheet());
  assert.deepEqual(names(r), ['Saque Rápido']);
  assert.equal(r.granted[0].level, 1);
  assert.equal(r.granted[0].treatAs, true);
  assert.equal(r.granted[0].note, 'só armadura leve');
  assert.equal(r.granted[0].grantedBy.label, 'Estilo do Atirador');
  assert.deepEqual(names(run(sheet({ level: 3 }))), ['Saque Rápido']);
});
test('característica "ou": só a escolhida (featureChoices) concede', () => {
  const none = run(sheet({ level: 3 }));
  assert.ok(!names(none).includes('Olhar Frio'));
  const picked = run(
    sheet({ level: 3, featureChoices: [{ level: 3, name: 'Mira Fria' }] })
  );
  assert.ok(names(picked).includes('Olhar Frio'));
  assert.equal(picked.granted.find((g) => g.name === 'Olhar Frio')?.level, 3);
});
test('talento escolhido concede pelo nível em que foi tomado', () => {
  const r = run(
    sheet({
      level: 4,
      talents: [
        {
          key: 'atirador:pontaria-critico',
          level: 4,
          name: 'Pontaria: Crítico',
        },
      ],
    })
  );
  const g = r.granted.find((x) => x.name === 'Foco em Crítico');
  assert.equal(g?.level, 4);
  assert.equal(g?.grantedBy.ref, 'talent:atirador:pontaria-critico');
});
test('reabrir o nível (talento sai) remove o concedido', () => {
  const withIt = sheet({
    level: 4,
    talents: [
      { key: 'atirador:pontaria-critico', level: 4, name: 'Pontaria: Crítico' },
    ],
  });
  assert.ok(names(run(withIt)).includes('Foco em Crítico'));
  assert.ok(
    !names(run({ ...withIt, talents: [] })).includes('Foco em Crítico')
  );
});
test('arquétipo: só a habilidade escolhida e dentro do nível', () => {
  const arch = { slug: 'franco', features: ['Tiro Longo', 'Tiro Mestre'] };
  assert.ok(
    !names(run(sheet({ level: 4, archetype: arch }))).includes('Alcance Maior')
  );
  const at5 = run(sheet({ level: 5, archetype: arch }));
  assert.ok(names(at5).includes('Alcance Maior'));
  assert.ok(!names(at5).includes('Tiro de Mestre'));
  assert.ok(
    names(run(sheet({ level: 9, archetype: arch }))).includes('Tiro de Mestre')
  );
  // Habilidade não escolhida não concede.
  assert.ok(
    !names(
      run(sheet({ level: 9, archetype: { slug: 'franco', features: [] } }))
    ).includes('Alcance Maior')
  );
});
test('catalogPicks concedem pelo nível da escolha', () => {
  const r = run(
    sheet({
      level: 6,
      catalogPicks: [{ catalog: 'tecnicas', item: 'Técnica Um', level: 6 }],
    })
  );
  const g = r.granted.find((x) => x.name === 'Fôlego Curto');
  assert.equal(g?.level, 6);
});
test('raça entra pelas refs', () => {
  const r = deriveGrantedTalents(
    sheet({ raceRefs: ['race:humanos:vigor'] }),
    null,
    [def('race:humanos:vigor', 'race', 'Vigor', [named('g1', ['Vigoroso'])])]
  );
  assert.deepEqual(names(r), ['Vigoroso']);
});
test('já possuído: marca, e a alternativa vira pendência', () => {
  const r = run(
    sheet({
      level: 3,
      featureChoices: [{ level: 3, name: 'Mão Firme' }],
      talents: [{ key: 'geral:tiro-preciso', level: 2, name: 'Tiro Preciso' }],
    })
  );
  const g = r.granted.find((x) => x.name === 'Tiro Preciso');
  assert.equal(g?.alreadyOwned, true);
  assert.equal(
    r.pending.filter((p) => p.because === 'already-owned').length,
    1
  );
});
test('já possuído sem alternativa: só a marca, sem pendência', () => {
  const r = run(
    sheet({
      level: 1,
      talents: [
        { key: 'geral:saque', level: 1, name: 'Pontaria: Saque Rápido' },
      ],
    })
  );
  assert.equal(r.granted[0].alreadyOwned, true);
  assert.equal(r.pending.length, 0);
});
test('categoria e níveis viram pendências; só as dos níveis alcançados', () => {
  const r = run(
    sheet({
      level: 9,
      talents: [{ key: 'atirador:truque', level: 2, name: 'Truque' }],
    })
  );
  const cats = r.pending.map((p) => p.label);
  assert.ok(cats.includes('um talento de combate'));
  // Olho de Águia (nível 5): vale nos níveis 5 e 9, não no 15.
  assert.equal(
    r.pending.filter((p) => p.grantedBy.label === 'Olho de Águia').length,
    2
  );
  const ids = new Set(r.pending.map((p) => p.id));
  assert.equal(ids.size, r.pending.length);
});
test('onRepeat: a segunda vez do talento concede o outro', () => {
  const t = {
    key: 'atirador:truque',
    name: 'Truque',
  };
  const r = run(
    sheet({
      level: 6,
      talents: [
        { ...t, level: 2 },
        { ...t, level: 4 },
      ],
    })
  );
  assert.deepEqual(
    names(r).filter((n) => n === 'Primeiro' || n === 'Segundo'),
    ['Primeiro', 'Segundo']
  );
});
test('fora do catálogo: sem resolver, o trecho vem junto', () => {
  const withText = [
    def(
      'feature:atirador:estilo-do-atirador',
      'feature',
      'Estilo do Atirador',
      [named('g1', ['Saque Rápido'])],
      'recebe Saque Rápido como talento bônus'
    ),
  ];
  const off = deriveGrantedTalents(sheet(), klass, withText, {
    resolve: () => undefined,
  });
  assert.equal(off.granted[0].offCatalog, true);
  assert.equal(
    off.granted[0].excerpt,
    'recebe Saque Rápido como talento bônus'
  );
  const on = deriveGrantedTalents(sheet(), klass, withText, {
    resolve: (n) => ({ key: 'geral:saque-rapido', name: `Pontaria: ${n}` }),
  });
  assert.equal(on.granted[0].offCatalog, undefined);
  assert.equal(on.granted[0].key, 'geral:saque-rapido');
  assert.equal(on.granted[0].name, 'Pontaria: Saque Rápido');
});

// ── possuído único e trava ──
const known = buildKnownTalentNames(['Pontaria: Saque Rápido']);
const ctx = (owned: string[]) => ({
  level: 3,
  className: 'Atirador',
  known,
  owned,
});
test('Saque Rápido concedido libera Big Iron On The Hip', () => {
  const option = {
    name: 'Big Iron On The Hip',
    prerequisites: 'talento Saque Rápido',
  };
  assert.equal(talentLockReasons(option, ctx([])).length, 1);
  const owned = ownedTalentNames([], [{ name: 'Saque Rápido' }]);
  assert.deepEqual(talentLockReasons(option, ctx(owned)), []);
});
test('ownedTalentNames junta escolhidos e concedidos sem repetir', () => {
  assert.deepEqual(
    ownedTalentNames(
      [{ name: 'A' }, { name: 'B' }],
      [{ name: 'B' }, { name: 'C' }]
    ),
    ['A', 'B', 'C']
  );
});
test('nome desconhecido no catálogo TRAVA', () => {
  const option = {
    name: 'Trabalho',
    prerequisites: 'Atirador 1, talento Tiro Rápido',
  };
  assert.deepEqual(talentLockReasons(option, ctx([])), ['talento Tiro Rápido']);
  assert.deepEqual(talentLockReasons(option, ctx(['Tiro Rápido'])), []);
  // Concedido por texto também destrava.
  assert.deepEqual(
    talentLockReasons(
      option,
      ctx(ownedTalentNames([], [{ name: 'Tiro Rápido' }]))
    ),
    []
  );
});
test('"talento de artilharia Passo do X" trava pelo nome', () => {
  const option = {
    name: 'Passo Aprimorado',
    prerequisites: 'talento de artilharia Passo do Escaramuçador',
  };
  assert.deepEqual(talentLockReasons(option, ctx([])), [
    'talento Passo do Escaramuçador',
  ]);
});
test('regras de categoria (sem nome) NÃO travam', () => {
  for (const prerequisites of [
    'três talentos de metacanto',
    'talento de técnica de arma de nível 3',
    'um talento de combate',
  ]) {
    assert.deepEqual(
      talentLockReasons({ name: 'Z', prerequisites }, ctx([])),
      [],
      prerequisites
    );
  }
});

// ── Concessão com escolha (`oneOf`) ──
const oneOfDefs: IGrantDefinition[] = [
  {
    ref: 'feature:atirador:estilo',
    sourceKind: 'feature',
    sourceName: 'Estilo',
    sourceLevel: 1,
    grants: [
      {
        id: 'g1',
        target: { kind: 'oneOf', names: ['A', 'B', 'C'] },
        ignorePrerequisites: true,
        treatAs: true,
      },
    ],
  },
  {
    // Fora de ordem de propósito: a ordenação é por nível, não por posição.
    ref: 'feature:atirador:maestria',
    sourceKind: 'feature',
    sourceName: 'Maestria',
    sourceLevel: 16,
    grants: [
      {
        id: 'g1',
        target: {
          kind: 'oneOf',
          names: ['F', 'A'],
          includeFrom: ['previous:1', 'previous:2'],
        },
      },
    ],
  },
  {
    ref: 'feature:atirador:aprimorado',
    sourceKind: 'feature',
    sourceName: 'Aprimorado',
    sourceLevel: 13,
    grants: [
      {
        id: 'g1',
        target: {
          kind: 'oneOf',
          names: ['D', 'E'],
          includeFrom: ['previous:1'],
        },
      },
    ],
  },
  // Outra classe e outra origem sem `oneOf`: não entram na cadeia.
  {
    ref: 'feature:outra:estilo',
    sourceKind: 'feature',
    sourceName: 'Outra',
    sourceLevel: 10,
    grants: [{ id: 'g1', target: { kind: 'oneOf', names: ['Z'] } }],
  },
  {
    ref: 'feature:atirador:fixa',
    sourceKind: 'feature',
    sourceName: 'Fixa',
    sourceLevel: 14,
    grants: [{ id: 'g1', target: { kind: 'named', names: ['Y'] } }],
  },
];
const oneOfKlass = {
  slug: 'atirador',
  levels: [
    { level: 1, grants: [{ options: [opt('Estilo')] }] },
    { level: 13, grants: [{ options: [opt('Aprimorado')] }] },
    { level: 16, grants: [{ options: [opt('Maestria')] }] },
  ],
  features: [{ name: 'Estilo' }, { name: 'Aprimorado' }, { name: 'Maestria' }],
} as unknown as IGrantClass;
const deriveOneOf = (level: number, grantPicks: object[] = []) =>
  deriveGrantedTalents(
    { level, talents: [], grantPicks } as never,
    oneOfKlass,
    oneOfDefs
  );
const target = (ref: string) => {
  const t = oneOfDefs.find((d) => d.ref === ref)!.grants[0].target;
  assert.equal(t.kind, 'oneOf');
  return t as Extract<typeof t, { kind: 'oneOf' }>;
};

test('includeFrom: previous:N resolve por nível, só nos nomes próprios', () => {
  assert.deepEqual(
    resolveOneOfNames(
      'feature:atirador:aprimorado',
      target('feature:atirador:aprimorado'),
      oneOfDefs
    ),
    ['D', 'E', 'A', 'B', 'C']
  );
  // Maestria: F, A, + Aprimorado (D, E) + Estilo (A, B, C), sem repetir o A.
  assert.deepEqual(
    resolveOneOfNames(
      'feature:atirador:maestria',
      target('feature:atirador:maestria'),
      oneOfDefs
    ),
    ['F', 'A', 'D', 'E', 'B', 'C']
  );
});
test('previous:N sem origem correspondente é ignorado', () => {
  assert.deepEqual(
    resolveOneOfNames(
      'feature:atirador:estilo',
      { kind: 'oneOf', names: ['A'], includeFrom: ['previous:1'] },
      oneOfDefs
    ),
    ['A']
  );
});
test('oneOf sem escolha fica pendente com as opções; named segue sozinho', () => {
  const r = deriveOneOf(1);
  assert.deepEqual(r.granted, []);
  assert.equal(r.pending.length, 1);
  assert.equal(r.pending[0].id, 'feature:atirador:estilo#g1');
  assert.deepEqual(r.pending[0].options, ['A', 'B', 'C']);
});
test('oneOf com escolha gravada vira concedido e some dos pendentes', () => {
  const r = deriveOneOf(1, [
    { grant: 'feature:atirador:estilo#g1', name: 'B', level: 1 },
  ]);
  assert.deepEqual(r.pending, []);
  assert.deepEqual(
    r.granted.map((g) => g.name),
    ['B']
  );
  assert.equal(r.granted[0].treatAs, true);
  assert.equal(r.granted[0].level, 1);
  assert.equal(r.granted[0].grantedBy.label, 'Estilo');
});
test('escolha de concessão anterior sai das opções da seguinte', () => {
  const r = deriveOneOf(13, [
    { grant: 'feature:atirador:estilo#g1', name: 'B', level: 1 },
  ]);
  assert.deepEqual(
    r.pending.map((p) => p.id),
    ['feature:atirador:aprimorado#g1']
  );
  assert.deepEqual(r.pending[0].options, ['D', 'E', 'A', 'C']);
});
test('escolha órfã (origem não alcançada) é ignorada', () => {
  const r = deriveOneOf(1, [
    { grant: 'feature:atirador:maestria#g1', name: 'F', level: 16 },
  ]);
  assert.deepEqual(r.granted, []);
});
test('nome fora do catálogo concedido por escolha fica offCatalog', () => {
  const r = deriveGrantedTalents(
    {
      level: 1,
      talents: [],
      grantPicks: [
        { grant: 'feature:atirador:estilo#g1', name: 'B', level: 1 },
      ],
    } as never,
    oneOfKlass,
    oneOfDefs,
    { resolve: () => undefined }
  );
  assert.equal(r.granted[0].offCatalog, true);
  assert.equal(r.granted[0].key, undefined);
});

if (failed > 0) process.exit(1);
console.log('Tudo certo.');
