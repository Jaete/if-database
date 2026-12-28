/**
 * Escolhas das raças 2.0, regras puras: `npm run test:races`.
 * Linhagem, evolução, opções de criação, habilidades resolvidas, concessões
 * (lista fechada, perícia fixa), perícias duplicadas e aviso de sexo. Sem banco.
 */
import assert from 'node:assert/strict';
import type {
  IEvolutionCatalogEntry,
  IRaceCatalogEntry,
  IRaceTrait,
  ISubraceCatalogEntry,
} from '../db/races/race.d';
import {
  checkGrantPicks,
  emptyGrantPicks,
  skillSources,
} from '../lib/creation';
import { crestOf, keepSubraceCrests } from '../lib/raceCrest';
import {
  parseCreationGrants,
  racialGrants,
  sexIssue,
  sumGrants,
  type IRaceRulesInput,
} from '../lib/raceRules';
import { isCreationChoiceTrait, isRacialAptitudeTrait } from '../lib/raceView';
import { proficiencyLevel } from '../lib/skills';
import { RACE_CREATION_CHOICES } from '../scripts/data/raceCreationChoices';
import {
  buildLineage,
  raceAbility,
  sanitizeRaceChoice,
} from '../services/raceLineage';
import {
  raceChoiceIssues,
  resolveRaceTraits,
} from '../services/raceTraits.service';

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

const trait = (
  name: string,
  description = '',
  extra: Partial<IRaceTrait> = {}
): IRaceTrait => ({ name, description, ...extra });

// ── Catálogo de teste ────────────────────────────────────

const sopro = trait(
  'Sopro Ancestral',
  'O elemento do sopro é determinado por sua linhagem dracônica.',
  {
    meta: {
      choice: 'Criação do personagem',
      extra: [
        {
          label: 'Dificuldade do teste de resistência',
          value: 'CD = 8 + modificador de Constituição + bônus de proficiência',
        },
      ],
    },
    options: [
      { name: 'Cone de 4 m', description: '' },
      { name: 'Linha de 9 m', description: '' },
    ],
    table: {
      head: ['Nível do personagem', 'Dano elemental'],
      rows: [
        ['1 a 4', '2d6'],
        ['5 a 10', '3d6'],
        ['11 a 16', '4d6'],
        ['17 a 20', '5d6'],
      ],
    },
  }
);

const draconatos = {
  id: 'd1',
  name: 'Draconatos',
  slug: 'draconatos',
  unique: false,
  images: [],
  managed: true,
  traits: [
    trait('Aptidões Raciais'),
    trait('Herança Dracônica', 'resistência ao elemento da linhagem dracônica'),
    sopro,
  ],
  subraces: [{ name: 'Thirirl', slug: 'infantaria', traits: [] }],
  evolutions: [],
  lineages: [
    { slug: 'rubra', name: 'Rubra', element: 'Fogo', color: 'Vermelhos' },
    { slug: 'azul', name: 'Azul', element: 'Água', color: 'Azuis' },
  ],
} as unknown as IRaceCatalogEntry;

const chamado = trait('Chamado da Constelação', 'Escolha uma das três.', {
  options: [
    { name: 'Guia das Estrelas', description: 'Vantagem.' },
    {
      name: 'Guardião das Estrelas',
      description: 'PV temporários.',
      table: {
        head: ['Bônus de Proficiência', 'PV temporários'],
        rows: [
          ['+2', '6'],
          ['+3', '9'],
        ],
      },
    },
  ],
});

const estelar: IEvolutionCatalogEntry = {
  name: 'Elfo Estelar',
  slug: 'elfo-estelar',
  access: 'exclusivo',
  abilityScoreIncrease: '+2 DES, +2 SAB e +1 CAR (total +5)',
  traits: [
    trait('Aptidões Estelares', '', { meta: { replaces: 'Aptidões Raciais' } }),
    trait('Prioridade Cósmica', 'Sem limite de círculo.', {
      meta: { replaces: 'Prioridade Mágica' },
    }),
    chamado,
  ],
};
const altoElfo: IEvolutionCatalogEntry = {
  name: 'Alto Elfo',
  slug: 'alto-elfo',
  access: 'restrito',
  abilityScoreIncrease: '+2 adicionais (distribuição pela staff)',
  traits: [trait('Aptidões Sublimes'), trait('Essência Perene')],
};

const drowTraits = [trait('Magia Sombria', 'exclusiva dos Drows')];
const elfos = {
  id: 'e1',
  name: 'Elfos',
  slug: 'elfos',
  unique: false,
  images: [],
  managed: true,
  abilityScoreIncrease: 'Definido pela sub-raça',
  abilityBonusOverride: 'NENHUM',
  traits: [
    trait('Aptidões Raciais'),
    trait('Prioridade Mágica', 'Só 1º círculo.'),
    trait('Sabedoria da Natureza'),
  ],
  subraces: [
    { name: 'Elfos comuns', slug: 'elfos-comuns', traits: [] },
    { name: 'Drows', slug: 'drows', traits: drowTraits },
  ] as ISubraceCatalogEntry[],
  evolutions: [estelar, altoElfo],
} as unknown as IRaceCatalogEntry;

const books = new Map([
  [draconatos.slug, draconatos],
  [elfos.slug, elfos],
]);
const names = (list: { name: string }[]) => list.map((t) => t.name);

// ── Predicados ──
test('isCreationChoiceTrait: options + "Criação do personagem" in meta.choice', () => {
  assert.equal(isCreationChoiceTrait(sopro), true);
  assert.equal(isCreationChoiceTrait(chamado), false, 'per-use choice');
  assert.equal(
    isCreationChoiceTrait({ options: [], meta: { choice: 'Criação' } }),
    false
  );
  assert.equal(
    isCreationChoiceTrait({
      options: [{}],
      meta: { choice: 'CRIAÇÃO DO PERSONAGEM' },
    }),
    true
  );
});
test('isRacialAptitudeTrait: raciais, sublimes e estelares', () => {
  for (const name of [
    'Aptidões Raciais',
    'Aptidões Sublimes',
    'Aptidões Estelares',
  ]) {
    assert.equal(isRacialAptitudeTrait({ name }), true, name);
  }
  assert.equal(isRacialAptitudeTrait({ name: 'Aptidão Mágica' }), false);
});

// ── sanitizeRaceChoice ──
test('sanitize: lineage only if the race has it', () => {
  assert.equal(
    sanitizeRaceChoice(draconatos, { lineage: 'rubra' }, books).lineage,
    'rubra'
  );
  assert.equal(
    sanitizeRaceChoice(draconatos, { lineage: 'dourada' }, books).lineage,
    undefined
  );
  assert.equal(
    sanitizeRaceChoice(elfos, { lineage: 'rubra' }, books).lineage,
    undefined,
    'a race without lineages'
  );
});
test('sanitize: familyLine is trimmed to 80 and optional', () => {
  const long = 'x'.repeat(120);
  const out = sanitizeRaceChoice(
    draconatos,
    { familyLine: `  Golden   Retriever ${long}` },
    books
  );
  assert.equal(out.familyLine?.length, 80);
  assert.ok(out.familyLine?.startsWith('Golden Retriever x'));
  assert.equal(
    sanitizeRaceChoice(draconatos, { familyLine: '   ' }, books).familyLine,
    undefined
  );
  assert.equal(
    sanitizeRaceChoice(draconatos, { familyLine: 42 }, books).familyLine,
    undefined
  );
});
test('sanitize: evolution is dropped without canSetEvolution, the stored one stays', () => {
  assert.equal(
    sanitizeRaceChoice(elfos, { evolution: 'elfo-estelar' }, books).evolution,
    undefined
  );
  const stored = { evolution: 'elfo-estelar' };
  assert.equal(
    sanitizeRaceChoice(elfos, { evolution: 'alto-elfo' }, books, { stored })
      .evolution,
    'elfo-estelar',
    'the owner cannot swap it'
  );
  assert.equal(
    sanitizeRaceChoice(elfos, {}, books, { stored }).evolution,
    'elfo-estelar',
    'an unrelated write keeps it'
  );
});
test('sanitize: staff sets and removes the evolution (null removes)', () => {
  const opts = { canSetEvolution: true, stored: { evolution: 'elfo-estelar' } };
  assert.equal(
    sanitizeRaceChoice(elfos, { evolution: 'alto-elfo' }, books, opts)
      .evolution,
    'alto-elfo'
  );
  assert.equal(
    sanitizeRaceChoice(elfos, { evolution: null }, books, opts).evolution,
    undefined
  );
  assert.equal(
    sanitizeRaceChoice(elfos, { evolution: 'inexistente' }, books, opts)
      .evolution,
    undefined
  );
  assert.equal(
    sanitizeRaceChoice(elfos, {}, books, opts).evolution,
    'elfo-estelar',
    'absent key keeps the stored one'
  );
});
test('sanitize: changing race (no stored) clears evolution, lineage and options', () => {
  const out = sanitizeRaceChoice(
    elfos,
    {
      lineage: 'rubra',
      traitOptions: [
        {
          ref: { race: 'draconatos', name: 'Sopro Ancestral' },
          option: 'Cone de 4 m',
        },
      ],
    },
    books,
    { canSetEvolution: false }
  );
  assert.deepEqual(out, {});
});
test('sanitize: option kept for a creation choice, refused for a per-use one', () => {
  const sopro1 = {
    ref: { race: 'draconatos', name: 'Sopro Ancestral' },
    option: 'Linha de 9 m',
  };
  assert.deepEqual(
    sanitizeRaceChoice(draconatos, { traitOptions: [sopro1] }, books)
      .traitOptions,
    [sopro1]
  );
  assert.equal(
    sanitizeRaceChoice(
      draconatos,
      { traitOptions: [{ ...sopro1, option: 'Esfera' }] },
      books
    ).traitOptions,
    undefined
  );
  const estelarOpts = {
    canSetEvolution: true,
    stored: { evolution: 'elfo-estelar' },
  };
  const chamadoOption = {
    ref: {
      race: 'elfos',
      subrace: 'evolucao:elfo-estelar',
      name: 'Chamado da Constelação',
    },
    option: 'Guia das Estrelas',
  };
  assert.equal(
    sanitizeRaceChoice(
      elfos,
      { traitOptions: [chamadoOption] },
      books,
      estelarOpts
    ).traitOptions,
    undefined,
    'per-use choice is not stored'
  );
});

// ── resolveRaceTraits: evoluções ──
test('resolve: Elfo Estelar swaps Prioridade Mágica and adds its own, no aptitudes', () => {
  const traits = resolveRaceTraits(elfos, { evolution: 'elfo-estelar' });
  const list = names(traits);
  assert.ok(list.includes('Prioridade Cósmica'));
  assert.ok(list.includes('Chamado da Constelação'));
  assert.ok(list.includes('Sabedoria da Natureza'), 'common stays');
  assert.ok(!list.includes('Prioridade Mágica'));
  assert.ok(!list.includes('Aptidões Estelares'));
  assert.ok(!list.includes('Aptidões Raciais'));
  const cosmic = traits.find((t) => t.name === 'Prioridade Cósmica')!;
  assert.equal(cosmic.origin, 'Elfos · Elfo Estelar');
  assert.equal(cosmic.kind, 'evo');
  assert.equal(cosmic.subraceName, 'Elfo Estelar');
});
test('resolve: the evolution does not add the previous sub-race exclusives', () => {
  const traits = resolveRaceTraits(elfos, {
    subrace: 'drows',
    evolution: 'alto-elfo',
  });
  assert.ok(!names(traits).includes('Magia Sombria'));
  assert.ok(names(traits).includes('Essência Perene'));
  assert.ok(names(traits).includes('Prioridade Mágica'), 'nothing replaced');
  const plain = resolveRaceTraits(elfos, { subrace: 'drows' });
  assert.ok(names(plain).includes('Magia Sombria'));
});
// ── raceChoiceIssues ──
test('issues: lineage is required when the race has lineages', () => {
  const missing = raceChoiceIssues(draconatos, {});
  assert.ok(missing.some((i) => i.step === 'linhagem'));
  assert.ok(
    !raceChoiceIssues(draconatos, { lineage: 'rubra' }).some(
      (i) => i.step === 'linhagem'
    )
  );
  assert.ok(
    raceChoiceIssues(draconatos, { lineage: 'x' }).some(
      (i) => i.step === 'linhagem'
    )
  );
  assert.ok(!raceChoiceIssues(elfos, {}).some((i) => i.step === 'linhagem'));
});
test('issues: creation options are pending; a per-use choice is not', () => {
  const pending = raceChoiceIssues(draconatos, { lineage: 'rubra' });
  assert.ok(
    pending.some(
      (i) => i.step === 'opcoes' && /Sopro Ancestral/.test(i.message)
    )
  );
  const done = raceChoiceIssues(draconatos, {
    lineage: 'rubra',
    traitOptions: [
      {
        ref: { race: 'draconatos', name: 'Sopro Ancestral' },
        option: 'Cone de 4 m',
      },
    ],
  });
  assert.equal(done.length, 0);
  const estelarIssues = raceChoiceIssues(elfos, { evolution: 'elfo-estelar' });
  assert.equal(
    estelarIssues.length,
    0,
    'Chamado da Constelação is chosen per use, and no sub-race is needed'
  );
});

// Every option trait of the choices table must be answerable: the answer the
// picker writes survives the sanitizer and clears the pending issue.
test('choices table: every option is kept and resolves its issue', () => {
  let checked = 0;
  for (const [slug, want] of Object.entries(RACE_CREATION_CHOICES)) {
    const places = [
      { subrace: undefined, traits: want.traits ?? [] },
      ...Object.entries(want.subraces ?? {}).map(([subrace, own]) => ({
        subrace,
        traits: own.traits ?? [],
      })),
    ];
    for (const { subrace, traits } of places) {
      for (const patch of traits) {
        if (!patch.options?.length) continue;
        const asTrait = trait(patch.name, '', {
          meta: { choice: patch.choice },
          options: patch.options,
        });
        const race = {
          name: slug,
          slug,
          traits: subrace ? [] : [asTrait],
          subraces: subrace
            ? [{ name: subrace, slug: subrace, traits: [asTrait] }]
            : [],
          evolutions: [],
        } as unknown as IRaceCatalogEntry;
        for (const { name: option } of patch.options) {
          const base = subrace ? { subrace } : {};
          const [resolved] = resolveRaceTraits(race, base);
          assert.equal(raceChoiceIssues(race, base).length, 1, patch.name);
          const kept = sanitizeRaceChoice(
            race,
            { ...base, traitOptions: [{ ref: resolved.ref, option }] },
            new Map([[slug, race]])
          );
          assert.equal(kept.traitOptions?.[0]?.option, option);
          assert.deepEqual(raceChoiceIssues(race, kept), []);
          checked += 1;
        }
      }
    }
  }
  assert.ok(checked > 0);
});

// ── buildLineage ──
test('lineage: draconic, evolution and the aptitude text', () => {
  const choice = { lineage: 'azul', familyLine: 'Dragão-marinho' };
  const drac = buildLineage(
    draconatos,
    choice,
    books,
    resolveRaceTraits(draconatos, choice)
  );
  assert.equal(drac.draconic?.element, 'Água');
  assert.equal(drac.familyLine, 'Dragão-marinho');

  const estelarChoice = { evolution: 'elfo-estelar' };
  const star = buildLineage(
    elfos,
    estelarChoice,
    books,
    resolveRaceTraits(elfos, estelarChoice)
  );
  assert.deepEqual(star.abilityScoreIncrease, [
    '+2 DES, +2 SAB e +1 CAR (total +5)',
  ]);
  assert.equal(star.evolution?.access, 'exclusivo');
  assert.equal(star.issues.length, 0);

  const highChoice = { subrace: 'drows', evolution: 'alto-elfo' };
  const high = buildLineage(
    elfos,
    highChoice,
    books,
    resolveRaceTraits(elfos, highChoice)
  );
  assert.equal(
    high.abilityScoreIncrease.at(-1),
    '+2 adicionais (distribuição pela staff)'
  );
});

// ── Números da habilidade ──
const ctx = (level: number, pb: number, con = 2) => ({
  level,
  proficiencyBonus: pb,
  modifiers: { con },
  lineage: {
    draconic: { slug: 'rubra', name: 'Rubra', element: 'Fogo', color: '' },
  },
});
const factsOf = (level: number, pb: number, con?: number) => {
  const resolved = resolveRaceTraits(draconatos, { lineage: 'rubra' }).find(
    (t) => t.name === 'Sopro Ancestral'
  )!;
  return raceAbility(resolved, ctx(level, pb, con)).facts ?? [];
};
test('facts: damage by level, save DC and the lineage element', () => {
  assert.deepEqual(
    factsOf(1, 2, 2).find((f) => f.label === 'Dano elemental'),
    { label: 'Dano elemental', value: '2d6' }
  );
  assert.equal(
    factsOf(5, 3).find((f) => f.label === 'Dano elemental')?.value,
    '3d6'
  );
  assert.equal(
    factsOf(17, 6).find((f) => f.label === 'Dano elemental')?.value,
    '5d6'
  );
  // CON 14 = modificador +2, proficiência +2 → 8 + 2 + 2.
  assert.equal(factsOf(1, 2, 2).find((f) => f.label === 'CD')?.value, '12');
  assert.equal(
    factsOf(1, 2).find((f) => f.label === 'Elemento')?.value,
    'Fogo'
  );
});
test('facts: proficiency-bonus table of the chosen option; no ctx = as before', () => {
  const choice = {
    evolution: 'elfo-estelar',
    traitOptions: [] as never[],
  };
  const resolved = resolveRaceTraits(elfos, choice).find(
    (t) => t.name === 'Chamado da Constelação'
  )!;
  const withOption = {
    ...resolved,
    chosen: resolved.options![1],
  };
  const facts = raceAbility(withOption, ctx(5, 3)).facts;
  assert.deepEqual(facts, [{ label: 'PV temporários', value: '9' }]);
  assert.equal(raceAbility(withOption).facts, undefined);
});

// ── Concessões ──
test('grants: closed list, versatile with a kind, and fixed skill', () => {
  const entries = parseCreationGrants(
    'pericias:1(Atletismo|Sobrevivência|Intimidação)=Aptidão Selvagem, versatil:1(Prestidigitação|ferramenta)=Aptidão Refinada, fixa:Arcanismo+expertise=Afinidade Mística, fixa:Sobrevivência=Sabedoria, fixa:Atletismo+duplicada=X, talentos:1'
  );
  assert.deepEqual(entries[0], {
    kind: 'skills',
    n: 1,
    only: ['Atletismo', 'Sobrevivência', 'Intimidação'],
    label: 'Aptidão Selvagem',
  });
  assert.deepEqual(entries[1].only, ['Prestidigitação', 'ferramenta']);
  assert.deepEqual(entries[2], {
    kind: 'fixedSkill',
    n: 1,
    skill: 'Arcanismo',
    expertise: 'always',
    label: 'Afinidade Mística',
  });
  assert.equal(entries[3].expertise, undefined);
  assert.equal(entries[4].expertise, 'duplicate');
  assert.deepEqual(sumGrants(entries), {
    skills: 1,
    talents: 1,
    languages: 0,
    versatile: 1,
  });
});
test('grants: checkGrantPicks enforces the closed lists', () => {
  const entries = parseCreationGrants(
    'pericias:1(Atletismo|Sobrevivência)=Aptidão Selvagem, versatil:1(Prestidigitação|ferramenta)=Aptidão Refinada'
  );
  const totals = sumGrants(entries);
  const ok = checkGrantPicks(
    totals,
    {
      ...emptyGrantPicks(),
      skills: ['Atletismo'],
      versatile: [{ kind: 'tool', value: 'Ferraria' }],
    },
    [],
    [],
    entries
  );
  assert.equal(ok.ok, true);
  assert.equal(ok.complete, true);
  assert.equal(
    checkGrantPicks(
      totals,
      { ...emptyGrantPicks(), skills: ['Furtividade'] },
      [],
      [],
      entries
    ).ok,
    false
  );
  assert.equal(
    checkGrantPicks(
      totals,
      {
        ...emptyGrantPicks(),
        versatile: [{ kind: 'language', value: 'Élfico' }],
      },
      [],
      [],
      entries
    ).ok,
    false
  );
  assert.equal(
    checkGrantPicks(
      totals,
      {
        ...emptyGrantPicks(),
        versatile: [{ kind: 'skill', value: 'Prestidigitação' }],
      },
      [],
      [],
      entries
    ).ok,
    true
  );
});

// ── Perícias: duplicata ──
const levelOf = (map: ReturnType<typeof skillSources>, name: string) =>
  proficiencyLevel({ proficiencySources: map.get(name) ?? [] });
const none = { skills: [], versatile: [] };

test('skills: fixed grants are a source with the trait label', () => {
  const entries = parseCreationGrants(
    'fixa:Sobrevivência=Sabedoria da Natureza'
  );
  const map = skillSources(['Furtividade'], entries, none, { managed: true });
  assert.equal(levelOf(map, 'Sobrevivência'), 1);
  assert.equal(map.get('Sobrevivência')?.[0].label, 'Sabedoria da Natureza');
  assert.equal(levelOf(map, 'Furtividade'), 1);
});
test('skills: duplicate proficiency — legacy becomes expertise, 2.0 counts once', () => {
  const entries = parseCreationGrants('pericias:1=Variedade Genética');
  const picks = { skills: ['Atletismo'], versatile: [] };
  assert.equal(
    levelOf(skillSources(['Atletismo'], entries, picks), 'Atletismo'),
    2
  );
  assert.equal(
    levelOf(
      skillSources(['Atletismo'], entries, picks, { managed: true }),
      'Atletismo'
    ),
    1
  );
  // Duas fontes fixas da mesma perícia contam uma vez só (2.0).
  const fixed = parseCreationGrants('fixa:Arcanismo=A, fixa:Arcanismo=B');
  assert.equal(
    levelOf(skillSources([], fixed, none, { managed: true }), 'Arcanismo'),
    1
  );
});
test('skills: only an express grant gives expertise (Afinidade Mística, Sabedoria da Natureza)', () => {
  const fairy = parseCreationGrants(
    'fixa:Arcanismo=Aptidão Mágica, fixa:Arcanismo+expertise=Afinidade Mística'
  );
  const map = skillSources([], fairy, none, { managed: true });
  assert.equal(levelOf(map, 'Arcanismo'), 2);
  assert.deepEqual(
    map.get('Arcanismo')?.map((s) => s.label),
    ['Aptidão Mágica', 'Afinidade Mística']
  );
  // Sem o dobro expresso, só proficiência.
  assert.equal(
    levelOf(
      skillSources(
        [],
        parseCreationGrants('fixa:Arcanismo=Aptidão Mágica'),
        none,
        { managed: true }
      ),
      'Arcanismo'
    ),
    1
  );

  const elf = parseCreationGrants(
    'fixa:Sobrevivência+duplicada=Sabedoria da Natureza'
  );
  assert.equal(
    levelOf(skillSources([], elf, none, { managed: true }), 'Sobrevivência'),
    1
  );
  assert.equal(
    levelOf(
      skillSources(['Sobrevivência'], elf, none, { managed: true }),
      'Sobrevivência'
    ),
    2,
    'the same skill from an independent source'
  );
});
test('skills: choosing a skill already owned is a warning, not a refusal (2.0)', () => {
  const entries = parseCreationGrants('pericias:1=Variedade Genética');
  const totals = sumGrants(entries);
  const picks = { ...emptyGrantPicks(), skills: ['Atletismo'] };
  const managed = checkGrantPicks(totals, picks, ['Atletismo'], [], entries, {
    managed: true,
  });
  assert.equal(managed.ok, true);
  assert.equal(managed.warnings.length, 1);
  assert.match(managed.warnings[0], /Atletismo/);
  const legacy = checkGrantPicks(totals, picks, ['Atletismo'], [], entries);
  assert.equal(legacy.ok, true);
  assert.equal(legacy.warnings.length, 0, 'the old races keep their behavior');
  const fresh = checkGrantPicks(
    totals,
    { ...picks, skills: ['Furtividade'] },
    ['Atletismo'],
    [],
    entries,
    { managed: true }
  );
  assert.equal(fresh.warnings.length, 0);
});
test('racialGrants merges race and sub-race fixed grants', () => {
  const fairies = {
    name: 'Fadas',
    slug: 'fadas',
    managed: true,
    creationGrants: 'fixa:Arcanismo=Aptidão Mágica',
    subraces: [
      {
        name: 'Aelírias',
        slug: 'aelirias',
        creationGrants: 'fixa:Arcanismo+expertise=Afinidade Mística',
      },
    ],
  } as IRaceRulesInput;
  assert.equal(racialGrants(fairies, 'aelirias').length, 2);
  assert.equal(racialGrants(fairies, undefined).length, 1);
});

// ── Sexo ──
test('sexIssue: a recommended warning, never a block', () => {
  const fairies = {
    name: 'Fadas',
    slug: 'fadas',
    subraces: [
      { name: 'Leprechauns', slug: 'leprechauns', availability: { sex: 'M' } },
      { name: 'Lunélis', slug: 'lunelis', availability: { sex: 'F' } },
      { name: 'Pixies', slug: 'pixies' },
    ],
  } as IRaceRulesInput;
  assert.equal(sexIssue(fairies, 'leprechauns', 'M'), null);
  assert.match(sexIssue(fairies, 'leprechauns', 'F') ?? '', /masculinos/);
  assert.match(sexIssue(fairies, 'lunelis', 'M') ?? '', /femininas/);
  assert.equal(sexIssue(fairies, 'lunelis', undefined), null);
  assert.equal(sexIssue(fairies, 'pixies', 'F'), null);
  assert.equal(sexIssue(fairies, undefined, 'F'), null);
  assert.equal(sexIssue(undefined, 'lunelis', 'M'), null);
});

// ── Ícone do brasão ──
test('sub-race crest wins over the race one, also for two of one race', () => {
  const race = {
    crest: '/c/raca',
    subraces: [{ slug: 'um', crest: '/c/um' }, { slug: 'dois' }],
  };
  assert.equal(crestOf(race, 'um'), '/c/um');
  assert.equal(crestOf(race, 'dois'), '/c/raca');
  assert.equal(crestOf(race, undefined), '/c/raca');
});

test('a re-import keeps sub-race crests by slug', () => {
  const next: { slug: string; crest?: string }[] = [
    { slug: 'dois' },
    { slug: 'um' },
  ];
  assert.deepEqual(keepSubraceCrests(next, [{ slug: 'um', crest: '/c/um' }]), [
    { slug: 'dois' },
    { slug: 'um', crest: '/c/um' },
  ]);
  assert.deepEqual(keepSubraceCrests(next, undefined), next);
});

console.log(`\n${passed} ok`);
