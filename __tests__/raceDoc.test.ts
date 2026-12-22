/**
 * Race document parser (markdown → race), pure rules: `npm run test:race-doc`.
 * Fixtures are small synthetic documents; nothing touches the database.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildRaceDoc,
  DEFAULT_IMAGE_FOCUS,
  RACE_DOC_GUIDE,
  RACE_DOC_LIMITS,
  RACE_DOC_TEMPLATE,
  type IRaceDocIssue,
  type IRaceDocOptions,
} from '../lib/raceDoc';
import { parseCreationGrants } from '../lib/raceRules';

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

const FIXTURES = path.join(__dirname, 'fixtures', 'raceDoc');
const load = (file: string) =>
  fs.readFileSync(path.join(FIXTURES, file), 'utf8');
const VALID = load('valido.md');

const build = (text: string, options?: IRaceDocOptions) =>
  buildRaceDoc(text, options);
const errorsOf = (issues: IRaceDocIssue[]) =>
  issues.filter((i) => i.level === 'error');
const warningsOf = (issues: IRaceDocIssue[]) =>
  issues.filter((i) => i.level === 'warning');
const hasMessage = (issues: IRaceDocIssue[], re: RegExp) =>
  issues.some((i) => re.test(i.message));
/** Replaces text that must exist in the fixture (a typo would hide a test). */
const edit = (text: string, from: string | RegExp, to: string) => {
  const next = text.replace(from, to);
  assert.notEqual(next, text, `fixture does not contain ${String(from)}`);
  return next;
};

// ── Valid document ───────────────────────────────────────

test('valid document: no errors, no warnings, managed race', () => {
  const r = build(VALID);
  assert.deepEqual(r.issues, []);
  assert.deepEqual(r.totals, { errors: 0, warnings: 0 });
  assert.equal(r.data?.subraces[0].epithet, 'Os Farejadores');
  assert.ok(r.data);
  assert.equal(r.data.name, 'Tessarins');
  assert.equal(r.data.slug, 'tessarins');
  assert.equal(r.data.managed, true);
  assert.equal(r.data.unique, false);
  assert.deepEqual(
    r.data.subraces.map((s) => s.slug),
    ['alfa', 'beta']
  );
  // Administrative text never reaches the race.
  assert.ok(!JSON.stringify(r.data).includes('administrativo'));
});

test('valid document: aptitudes from the per-subrace table', () => {
  const r = build(VALID);
  assert.equal(r.data?.abilityBonusOverride, 'NENHUM');
  assert.equal(
    r.data?.subraces[0].abilityBonusOverride,
    'FOR+1, CON+1, LIVRE+1'
  );
  assert.equal(
    r.data?.subraces[1].abilityBonusOverride,
    'DES+1, SAB+1, LIVRE+1'
  );
});

test('every image carries the default focus', () => {
  const r = build(VALID);
  assert.equal(DEFAULT_IMAGE_FOCUS, '50% 10%');
  assert.equal(r.data?.images[0].focus, '50% 10%');
  for (const s of r.data?.subraces ?? [])
    assert.equal(s.image?.focus, '50% 10%');
  assert.deepEqual(
    r.images.map((i) => i.where),
    ['sub:alfa', 'sub:beta', 'race']
  );
  for (const i of r.images) assert.equal(i.focus, '50% 10%');
});

test('family line examples come from the text table', () => {
  const r = build(VALID);
  assert.deepEqual(r.data?.subraces[0].familyLineExamples, [
    'Lobo cinzento',
    'Lobo-ártico',
    'Coiote',
  ]);
  assert.deepEqual(r.data?.subraces[1].familyLineExamples, ['Leão', 'Tigre']);
});

test('lineage slugs are generated from the names', () => {
  const r = build(VALID);
  assert.deepEqual(
    r.data?.lineages?.map((l) => l.slug),
    ['rubra', 'azul-profundo']
  );
  assert.equal(r.data?.lineages?.[0].element, 'Fogo');
});

test('lineage slugs from the data table win', () => {
  const r = build(VALID, {
    choices: { lineageSlugs: { Rubra: 'r', 'Azul Profundo': 'az' } },
  });
  assert.deepEqual(
    r.data?.lineages?.map((l) => l.slug),
    ['r', 'az']
  );
  const missing = build(VALID, { choices: { lineageSlugs: { Rubra: 'r' } } });
  assert.ok(hasMessage(errorsOf(missing.issues), /Azul Profundo/));
});

test('preserved slugs rename the subrace identifier', () => {
  const r = build(VALID, { preservedSlugs: { alfa: 'antigos' } });
  assert.equal(r.data?.subraces[0].slug, 'antigos');
});

test('expected counts replace the info table check', () => {
  const r = build(VALID, { expected: { subraces: 3, evolutions: 0 } });
  assert.ok(hasMessage(errorsOf(r.issues), /Esperava 3 sub-raças, achei 2/));
});

// ── Blocking errors ──────────────────────────────────────

test('without the main race title: error and no data', () => {
  const r = build(edit(VALID, '# TESSARINS — raça principal', '# TESSARINS'));
  assert.equal(r.data, null);
  assert.ok(hasMessage(errorsOf(r.issues), /raça principal/));
});

test('main race without shared traits: error', () => {
  const text = edit(
    VALID,
    /## Características compartilhadas[\s\S]*?## Linhagens elementais/,
    '## Linhagens elementais'
  );
  assert.ok(
    hasMessage(errorsOf(build(text).issues), /habilidades compartilhadas/)
  );
});

test('subrace without exclusive traits that the inheritance table lists', () => {
  const text = edit(VALID, /### Passo Leve[\s\S]*?(?=---\n\n## Escolhas)/, '');
  const errs = errorsOf(build(text).issues);
  assert.ok(hasMessage(errs, /Falta a habilidade exclusiva "passo leve"/));
});

test('inheritance table that disagrees with the blocks', () => {
  const text = edit(
    VALID,
    '| Passo Leve | — | Exclusiva |',
    '| Passo Leve | Exclusiva | — |'
  );
  const errs = errorsOf(build(text).issues);
  assert.ok(hasMessage(errs, /Falta a habilidade exclusiva "passo leve"/));
  assert.ok(hasMessage(errs, /não está marcada como "Exclusiva"/));
});

test('inheritance table is optional: only a warning', () => {
  const text = edit(
    VALID,
    /\| Característica \| Alfa \| Beta \|[\s\S]*?\| Passo Leve[^\n]*\n/,
    ''
  );
  const r = build(text);
  assert.deepEqual(errorsOf(r.issues), []);
  assert.ok(hasMessage(warningsOf(r.issues), /conferência de herança/));
});

test('aptitudes that sum 4 are an error', () => {
  const text = edit(
    VALID,
    '| Alfa | +1 FOR e +1 CON | +1 |',
    '| Alfa | +2 FOR e +1 CON | +1 |'
  );
  assert.ok(hasMessage(errorsOf(build(text).issues), /somam 4/));
});

test('aptitudes that sum 2 are an error', () => {
  const text = edit(
    VALID,
    '| Alfa | +1 FOR e +1 CON | +1 |',
    '| Alfa | +1 FOR | +1 |'
  );
  assert.ok(hasMessage(errorsOf(build(text).issues), /somam 2/));
});

test('duplicated subrace slug is an error', () => {
  const text = edit(VALID, '# SUB-RAÇA 02 — BETA', '# SUB-RAÇA 02 — ÁLFA');
  assert.ok(hasMessage(errorsOf(build(text).issues), /identificador "alfa"/));
});

test('subrace listed in the info table without a block', () => {
  const text = edit(
    VALID,
    '| Sub-raças conhecidas | Alfa e Beta |',
    '| Sub-raças conhecidas | Alfa, Beta e Gama |'
  );
  const errs = errorsOf(build(text).issues);
  assert.ok(
    hasMessage(errs, /lista Gama, mas não há bloco "# SUB-RAÇA 01 — GAMA"/)
  );
});

test('block that the info table does not list', () => {
  const text = edit(
    VALID,
    '| Sub-raças conhecidas | Alfa e Beta |',
    '| Sub-raças conhecidas | Alfa |'
  );
  assert.ok(hasMessage(errorsOf(build(text).issues), /Há um bloco para Beta/));
});

test('speed that does not match parseSpeed is an error', () => {
  const text = edit(
    VALID,
    '| Deslocamento terrestre | 9 m |\n| Anatomia',
    '| Deslocamento terrestre | 1000000000000000000000 m |\n| Anatomia'
  );
  assert.ok(
    hasMessage(errorsOf(build(text).issues), /deslocamento da raça não fecha/)
  );
});

test('http image url is an error', () => {
  const text = edit(
    VALID,
    '[Alfa — imagem própria](https://exemplo.test/alfa.png)',
    '[Alfa — imagem própria](http://exemplo.test/alfa.png)'
  );
  const r = build(text);
  assert.ok(hasMessage(errorsOf(r.issues), /precisa começar com https/));
  assert.equal(r.data?.subraces[0].image, undefined);
});

test('image missing from a block is an error', () => {
  const text = edit(
    VALID,
    /\*\*Imagem:\*\* TES-IM03[^\n]*\n\*\*URL direta:\*\*[^\n]*\n/,
    ''
  );
  assert.ok(hasMessage(errorsOf(build(text).issues), /Sem imagem/));
});

test('image conference table that disagrees is an error', () => {
  const text = edit(
    VALID,
    '| TES-IM03 | Beta | Sub-raça | https://exemplo.test/beta.png |',
    '| TES-IM03 | Beta | Sub-raça | https://exemplo.test/outra.png |'
  );
  assert.ok(
    hasMessage(errorsOf(build(text).issues), /TES-IM03: a URL diverge/)
  );
});

// ── Unknown content ──────────────────────────────────────

test('unknown ## section: warning and text kept in notes', () => {
  const r = build(load('formato-fadas.md'));
  assert.deepEqual(errorsOf(r.issues), []);
  const lume = r.data?.subraces.find((s) => s.slug === 'lume');
  assert.ok(hasMessage(warningsOf(r.issues), /Seção Misteriosa/));
  assert.ok(lume?.notes?.some((n) => /não pode se perder/.test(n)));
});

test('unknown info row becomes a fact; unknown pair goes to meta.extra', () => {
  const r = build(VALID);
  assert.deepEqual(
    r.data?.facts?.find((f) => f.label === 'Anatomia'),
    { label: 'Anatomia', value: 'Humanoide bípede' }
  );
  const text = edit(
    VALID,
    '**Tipo:** Passiva.\n\nSem penalidade',
    '**Tipo:** Passiva. **Rótulo Novo:** algo.\n\nSem penalidade'
  );
  const trait = build(text).data?.subraces[1].traits[0];
  assert.deepEqual(trait?.meta?.extra, [
    { label: 'Rótulo Novo', value: 'Algo' },
  ]);
});

test('unknown # title: warning, its text is skipped', () => {
  const text = edit(
    VALID,
    '---\n\n## Escolhas',
    '---\n\n# Apêndice\n\nTexto solto.\n\n## Escolhas'
  );
  const r = build(text);
  assert.ok(
    hasMessage(warningsOf(r.issues), /Título de nível 1 não reconhecido/)
  );
  assert.ok(warningsOf(r.issues).some((i) => i.line));
});

test('raw HTML is removed (with a warning), comments silently', () => {
  const text = edit(
    VALID,
    'Os Alfa seguem rastros.',
    'Os Alfa seguem <script>alert(1)</script> rastros.<!-- nota interna -->'
  );
  const r = build(text);
  const history = r.data?.subraces[0].history ?? '';
  assert.ok(!/<|>/.test(history));
  assert.ok(!history.includes('nota interna'));
  assert.ok(hasMessage(warningsOf(r.issues), /2 tag\(s\) HTML/));
  assert.ok(!JSON.stringify(r.data).includes('<script'));
});

test('control characters are stripped', () => {
  const text = edit(
    VALID,
    'Os Alfa seguem rastros.',
    'Os Alfa seguem\u0007 rastros.'
  );
  assert.equal(
    build(text).data?.subraces[0].history,
    'Os Alfa seguem rastros.'
  );
});

// ── Limits ───────────────────────────────────────────────

test('document over the size limit: error and no data', () => {
  const r = build(VALID + '\n' + 'x'.repeat(RACE_DOC_LIMITS.textBytes));
  assert.equal(r.data, null);
  assert.ok(hasMessage(errorsOf(r.issues), /KB/));
});

test('long text and name limits', () => {
  const long = edit(
    VALID,
    'Os Alfa seguem rastros.',
    Array.from({ length: 21 }, () => 'a'.repeat(1000)).join('\n')
  );
  assert.ok(hasMessage(errorsOf(build(long).issues), /apresentação passa de/));
  const name = edit(VALID, '### Passo Leve', `### ${'N'.repeat(81)}`);
  assert.ok(hasMessage(errorsOf(build(name).issues), /nome da habilidade/));
});

test('table cell limit', () => {
  const text = edit(
    VALID,
    '| Alfa | Lupina |',
    `| Alfa | ${'z'.repeat(501)} |`
  );
  // Cells outside traits are limited too (500 characters).
  assert.ok(hasMessage(errorsOf(build(text).issues), /célula de tabela/));
  const inTrait = edit(
    VALID,
    '| Beta | +1 DES e +1 SAB | +1 |',
    `| Beta | +1 DES e +1 SAB ${'z'.repeat(501)} | +1 |`
  );
  assert.ok(hasMessage(errorsOf(build(inTrait).issues), /célula de tabela/));
});

test('a line over the limit is rejected with its line number', () => {
  const r = build(VALID + '\n' + 'x'.repeat(RACE_DOC_LIMITS.textBytes / 2));
  assert.equal(r.data, null);
  const [issue] = errorsOf(r.issues);
  assert.match(issue.message, /linha/);
  assert.ok(issue.line);
});

test('lineages: count and field limits', () => {
  const rows = Array.from(
    { length: RACE_DOC_LIMITS.lineages },
    (_, i) => `| Lin${i} | Fogo | Vermelha |`
  ).join('\n');
  const text = edit(
    VALID,
    '| Azul Profundo | Água | Azul |',
    `| Azul Profundo | Água | Azul |\n${rows}`
  );
  const r = build(text);
  assert.ok(hasMessage(errorsOf(r.issues), /linhagens; o máximo é 30/));
});

test('block count limits', () => {
  const subs = Array.from(
    { length: RACE_DOC_LIMITS.subraces + 1 },
    (_, i) =>
      `# SUB-RAÇA ${i + 1} — S${String.fromCharCode(97 + i)}\n\n**Imagem:** X-${i} — [x](https://exemplo.test/${i}.png)\n\n## Características exclusivas\n\n### H${i}\n\n**Tipo:** Passiva.\n\nTexto.\n`
  ).join('\n');
  const r = build(VALID.split('# SUB-RAÇA 01')[0] + subs);
  assert.ok(hasMessage(errorsOf(r.issues), /máximo é 20/));
  const traits = Array.from(
    { length: RACE_DOC_LIMITS.traitsPerBlock + 1 },
    (_, i) => `### T${i}\n\n**Tipo:** Passiva.\n\nTexto.\n`
  ).join('\n');
  const many = edit(
    VALID,
    '### Resiliência Comum',
    `${traits}\n### Resiliência Comum`
  );
  assert.ok(
    hasMessage(errorsOf(build(many).issues), /habilidades; o máximo é 80/)
  );
});

// ── Other shapes ─────────────────────────────────────────

test('race without subraces: aptitudes from the info row', () => {
  const r = build(load('sem-subracas.md'));
  assert.deepEqual(errorsOf(r.issues), []);
  assert.equal(r.data?.abilityBonusOverride, 'DES+1, CAR+1, LIVRE+1');
  assert.equal(r.data?.abilityScoreIncrease, '+1 DES, +1 CAR e +1 à escolha');
  assert.equal(r.data?.subraces.length, 0);
  assert.equal(r.data?.access, 'restrito');
  assert.equal(r.data?.images[0].focus, '50% 10%');
});

test('race without subraces and a sum different from 3 is an error', () => {
  const text = edit(
    load('sem-subracas.md'),
    '+1 DES, +1 CAR e +1 livre',
    '+1 DES e +1 livre'
  );
  assert.ok(hasMessage(errorsOf(build(text).issues), /somam 2/));
});

test('estado pendente marks the trait as pending', () => {
  const r = build(load('sem-subracas.md'));
  const trait = r.data?.traits.find((t) => t.name === 'Olhar Fixo');
  assert.equal(trait?.meta?.status, 'pending');
});

test('pendingByName marks traits (CLI only)', () => {
  const r = build(VALID, { pendingByName: new Set(['Passo Leve']) });
  assert.equal(r.data?.subraces[1].traits[0].meta?.status, 'pending');
});

test('free "3 pontos" text with subraces: LIVRE+1 x3 on the race', () => {
  const r = build(load('formato-fadas.md'));
  assert.equal(r.data?.abilityBonusOverride, 'LIVRE+1, LIVRE+1, LIVRE+1');
  assert.equal(r.data?.abilityScoreIncrease, '+1 em três atributos à escolha');
});

test('subraces with neither a table nor the free text: error', () => {
  const text = edit(
    load('formato-fadas.md'),
    'Toda criatura recebe 3 pontos de atributo, distribuídos livremente entre os atributos.',
    'Aptidões a definir.'
  );
  assert.ok(hasMessage(errorsOf(build(text).issues), /Aptidões Raciais/));
});

test('fairies format: heading epithets, preamble data, availability', () => {
  const r = build(load('formato-fadas.md'));
  assert.deepEqual(errorsOf(r.issues), []);
  assert.deepEqual(
    r.data?.subraces.map((s) => [s.slug, s.epithet]),
    [
      ['brota', 'Filhos do Musgo'],
      ['lume', 'Filhas do Brilho'],
    ]
  );
  const [brota, lume] = r.data?.subraces ?? [];
  assert.equal(
    brota.speed,
    'Seu deslocamento base é de 6 metros em terra e 9 metros em voo.'
  );
  assert.equal(lume.availability?.sex, 'F');
  assert.match(lume.availability?.note ?? '', /disponível exclusivamente/i);
  assert.equal(brota.availability, undefined);
  assert.equal(r.data?.images[0].url, 'https://exemplo.test/due.png');
});

test('baseOnlyEmpty is an option, never the default', () => {
  assert.equal(build(VALID).data?.baseOnlyTraits, undefined);
  assert.deepEqual(
    build(VALID, { baseOnlyEmpty: true }).data?.baseOnlyTraits,
    []
  );
});

test('evolutions: separator title, names and conference table', () => {
  const r = build(load('com-evolucao.md'));
  assert.deepEqual(errorsOf(r.issues), []);
  assert.deepEqual(
    r.data?.evolutions?.map((e) => [e.slug, e.access, e.origin]),
    [
      ['rocha-viva', 'restrito', 'Pedrino'],
      ['cristal', 'exclusivo', 'Pedrino'],
    ]
  );
  // Exclusive access never becomes `unique`.
  assert.equal(r.data?.unique, false);
  assert.deepEqual(
    r.images.map((i) => i.where),
    ['sub:cinza', 'evo:rocha-viva', 'evo:cristal', 'race']
  );
});

test('evolution listed in the info table without a block', () => {
  const text = edit(
    load('com-evolucao.md'),
    'Rocha Viva e Cristal',
    'Rocha Viva, Cristal e Sombra'
  );
  assert.ok(
    hasMessage(
      errorsOf(build(text).issues),
      /lista Sombra, mas não há bloco "# EVOLUÇÃO 01 — SOMBRA"/
    )
  );
});

test('evolution conference table naming a missing trait', () => {
  const text = edit(
    load('com-evolucao.md'),
    '| Características evolutivas | Coração de Granito | Brilho Interno |',
    '| Características evolutivas | Coração de Granito | Brilho Interno e Luz |'
  );
  assert.ok(
    hasMessage(errorsOf(build(text).issues), /característica evolutiva "Luz"/)
  );
});

// ── Creation choices ─────────────────────────────────────

test('choices section: grants round-trip through parseCreationGrants', () => {
  const r = build(VALID);
  assert.deepEqual(errorsOf(r.issues), []);
  assert.equal(
    r.data?.creationGrants,
    'pericias:1(Atletismo|Percepção)=Resiliência Comum'
  );
  const entries = parseCreationGrants(r.data?.creationGrants);
  assert.equal(entries.length, 1);
  assert.deepEqual(entries[0].only, ['Atletismo', 'Percepção']);
  assert.equal(entries[0].label, 'Resiliência Comum');
});

test('Opção becomes a creation choice with options', () => {
  const r = build(VALID);
  const faro = r.data?.subraces[0].traits.find(
    (t) => t.name === 'Faro Apurado'
  );
  assert.equal(faro?.meta?.choice, 'Criação do personagem');
  assert.deepEqual(faro?.options, [
    { name: 'Rastro', description: 'segue pegadas' },
    { name: 'Cheiro', description: 'fareja criaturas próximas' },
  ]);
});

const withChoices = (rows: string) =>
  edit(
    VALID,
    /\| Raça \| Resiliência Comum[^\n]*\n\| Sub-raça Alfa[^\n]*\n/,
    rows
  );

test('Pendente marks the trait as pending', () => {
  const r = build(
    withChoices(
      '| Raça | Resiliência Comum | Pendente | |\n| Sub-raça Alfa | Faro Apurado | Pendente | |\n'
    )
  );
  assert.deepEqual(errorsOf(r.issues), []);
  assert.equal(
    r.data?.traits.find((t) => t.name === 'Resiliência Comum')?.meta?.status,
    'pending'
  );
  assert.equal(r.data?.creationGrants, undefined);
});

test('every grant type produces what parseCreationGrants reads', () => {
  const rows = [
    '| Raça | Resiliência Comum | Versátil (2) | Prestidigitação; ferramenta |',
    '| Sub-raça Alfa | Faro Apurado | Perícia fixa | Sobrevivência |',
    '| Sub-raça Alfa | Presa Rápida | Perícia fixa com Especialização | Arcanismo |',
    '| Sub-raça Beta | Passo Leve | Perícia fixa (Especialização se duplicada) | Atletismo |',
    '',
  ].join('\n');
  const r = build(withChoices(rows));
  assert.deepEqual(errorsOf(r.issues), []);
  assert.equal(
    r.data?.creationGrants,
    'versatil:2(Prestidigitação|ferramenta)=Resiliência Comum'
  );
  const alfa = parseCreationGrants(r.data?.subraces[0].creationGrants);
  assert.deepEqual(
    alfa.map((e) => [e.kind, e.skill, e.expertise, e.label]),
    [
      ['fixedSkill', 'Sobrevivência', undefined, 'Faro Apurado'],
      ['fixedSkill', 'Arcanismo', 'always', 'Presa Rápida'],
    ]
  );
  const beta = parseCreationGrants(r.data?.subraces[1].creationGrants);
  assert.equal(beta[0].expertise, 'duplicate');
});

test('Perícias without a list is open to any skill', () => {
  const r = build(
    withChoices(
      '| Raça | Resiliência Comum | Perícias (1) | |\n| Sub-raça Alfa | Faro Apurado | Pendente | |\n'
    )
  );
  assert.equal(r.data?.creationGrants, 'pericias:1=Resiliência Comum');
  assert.equal(parseCreationGrants(r.data?.creationGrants)[0].only, undefined);
});

test('invalid choice rows are errors, never dropped', () => {
  const cases: [string, RegExp][] = [
    [
      '| Raça | Resiliência Comum | Sorteio | |',
      /tipo "Sorteio" não é reconhecido/,
    ],
    [
      '| Raça | Inexistente | Pendente | |',
      /habilidade "Inexistente" não existe/,
    ],
    ['| Sub-raça Zeta | Faro Apurado | Pendente | |', /"Onde" deve ser/],
    [
      '| Raça | Resiliência Comum | Opção | Só uma — opção |',
      /pelo menos duas opções/,
    ],
    ['| Raça | Resiliência Comum | Perícias (0) | |', /maior que zero/],
    ['| Raça | Resiliência Comum | Perícia fixa | |', /informe a perícia/],
    [
      '| Raça | Resiliência Comum | Perícia fixa | Arcanismo=Extra |',
      /não consegui montar/,
    ],
  ];
  for (const [row, re] of cases) {
    const r = build(
      withChoices(`${row}\n| Sub-raça Alfa | Faro Apurado | Pendente | |\n`)
    );
    assert.ok(hasMessage(errorsOf(r.issues), re), `${row} → ${re}`);
  }
});

test('data-table grants that parseCreationGrants ignores are errors', () => {
  const r = build(VALID, {
    choices: { creationGrants: 'pericias:1=Boa, lixo sem sentido' },
  });
  assert.ok(hasMessage(errorsOf(r.issues), /seria ignorada/));
});

test('choices option wins over the document section', () => {
  const r = build(VALID, { choices: {} });
  assert.equal(r.data?.creationGrants, undefined);
  assert.ok(
    hasMessage(warningsOf(r.issues), /seção "Escolhas de criação" foi ignorada/)
  );
});

test('without the section, creation choices are listed as pending', () => {
  const text = edit(
    VALID,
    /## Escolhas de criação[\s\S]*?(?=## Conferência)/,
    ''
  );
  const r = build(text);
  assert.deepEqual(errorsOf(r.issues), []);
  const pending = warningsOf(r.issues).filter((i) =>
    /Escolha de criação pendente/.test(i.message)
  );
  assert.deepEqual(
    pending.map((i) => i.where),
    ['Tessarins', 'Alfa']
  );
  assert.ok(pending.every((i) => i.line));
});

test('issues carry the line of the block they come from', () => {
  const r = build(
    edit(
      VALID,
      '| Alfa | +1 FOR e +1 CON | +1 |',
      '| Alfa | +2 FOR e +1 CON | +1 |'
    )
  );
  const issue = errorsOf(r.issues).find((i) => /somam 4/.test(i.message));
  assert.equal(issue?.where, 'Alfa');
  assert.equal(
    VALID.split('\n')[(issue?.line ?? 0) - 1],
    '# SUB-RAÇA 01 — ALFA'
  );
});

// ── Preamble italics, discards, issue cap ────────────────

test('epithet accepts _x_ as well as *x*', () => {
  const star = VALID;
  const under = edit(VALID, '*Os Farejadores*', '_Os Farejadores_');
  for (const text of [star, under])
    assert.equal(build(text).data?.subraces[0].epithet, 'Os Farejadores');
  // A snake_case word or a bold line is not an epithet.
  const word = edit(VALID, '*Os Farejadores*', 'os_farejadores_x');
  assert.equal(build(word).data?.subraces[0].epithet, undefined);
  const bold = edit(VALID, '*Os Farejadores*', '**Os Farejadores**');
  assert.equal(build(bold).data?.subraces[0].epithet, undefined);
});

test('numberless sub-race title: one clear error, no cascade', () => {
  const text = edit(VALID, '# SUB-RAÇA 01 — ALFA', '# SUB-RAÇA — ALFA');
  const errors = errorsOf(build(text).issues);
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /# SUB-RAÇA 01 — ALFA/);
});

test('discards are reported: sub-headings, tables, repeats, overrides', () => {
  const cultura = edit(
    VALID,
    '## Linhagens elementais',
    '## Cultura\n\nTexto.\n\n### Rituais\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n## Linhagens elementais'
  );
  const r1 = build(cultura);
  assert.ok(hasMessage(warningsOf(r1.issues), /subtítulos ou tabelas/));
  assert.match(r1.data?.behavior ?? '', /Rituais/);
  assert.match(r1.data?.behavior ?? '', /1 · 2/);
  const repeat = edit(
    VALID,
    '| Raridade | Comum |',
    '| Raridade | Comum |\n| Raridade | Rara |'
  );
  assert.ok(
    hasMessage(
      warningsOf(build(repeat).issues),
      /mais de uma vez.*vale a última/
    )
  );
  const pre = edit(
    VALID,
    '## Apresentação',
    'Texto solto sob o título.\n\n## Apresentação'
  );
  assert.ok(hasMessage(warningsOf(build(pre).issues), /substituído/));
  const opt = edit(
    VALID,
    '### Resiliência Comum',
    '### Escolha\n\n**Tipo:** Passiva.\n\nTexto.\n\n#### Opção A\n\nUm.\n\n| a |\n|---|\n| 1 |\n\n| b |\n|---|\n| 2 |\n\n### Resiliência Comum'
  );
  assert.ok(
    hasMessage(
      warningsOf(build(opt).issues),
      /opção "Opção A".*mais de uma tabela/
    )
  );
});

test('issues are capped at 200 with the real totals', () => {
  const many = Array.from(
    { length: 300 },
    (_, i) => `\n# TÍTULO${i} — X${i}\n\n- a\n`
  ).join('');
  const r = build(VALID + many);
  assert.ok(r.issues.length <= 200);
  assert.ok(r.totals.errors + r.totals.warnings > 200);
  assert.ok(hasMessage(r.issues, /e mais \d+ problemas não listados/));
  // Errors come first, and the error count stays real.
  const errors = r.issues.filter((i) => i.level === 'error').length;
  assert.equal(errors > 0, r.totals.errors > 0);
});

test('sanitize: lone CR, line separators and bidi marks', () => {
  const text = VALID.replace(/\n/g, '\r').replace(
    'Tessarins',
    'Tess\u202Earins\u2028'
  );
  const r = build(text);
  assert.deepEqual(errorsOf(r.issues), []);
  assert.equal(r.data?.name, 'Tessarins');
});

test('unclosed HTML comment: warns and drops the rest', () => {
  const r = build(VALID + '\n<!-- sem fim\n# SUB-RAÇA 09 — LOST\n');
  assert.ok(hasMessage(warningsOf(r.issues), /sem "-->"/));
  assert.ok(!r.data?.subraces.some((s) => s.slug === 'lost'));
});

// ── Hostile input: every case must finish fast ───────────

const LINE = 19_000;
/** `unit` repeated to fill ~500 KB, as lines under the line limit. */
const hostileLines = (unit: string, prefix = '') =>
  Array.from({ length: Math.ceil((500 * 1024) / LINE) }, () =>
    (prefix + unit.repeat(Math.ceil(LINE / unit.length))).slice(0, LINE)
  ).join('\n');
const timed = (name: string, text: string) =>
  test(`hostile input finishes fast: ${name}`, () => {
    const start = Date.now();
    build(text);
    const ms = Date.now() - start;
    assert.ok(ms < 1500, `${name} took ${ms} ms`);
  });
const tail = (body: string) => `${VALID}\n## Notas soltas\n\n${body}\n`;
for (const [name, unit] of [
  ['unclosed comments', '<!--'],
  ['open brackets', '['],
  ['bracket pairs', '[a]'],
  ['stars', '*a '],
  ['bold stars', '**a '],
  ['parentheses', '('],
  ['underscores', '_a '],
  ['meta pairs', '**a:** '],
  ['and', ' e '],
  ['pipes', '|'],
  ['spaces', ' '],
  ['tags', '<a'],
] as const)
  timed(name, tail(hostileLines(unit)));
timed('single 500 KB line', tail('['.repeat(500 * 1024)));
timed(
  'comments, one per line',
  tail(Array.from({ length: 20_000 }, () => '<!--').join('\n'))
);
timed(
  'many options in one trait',
  tail('') +
    `\n### X\n\n**Tipo:** Passiva.\n\n${Array.from({ length: 30_000 }, (_, i) => `#### O${i}\n\nt\n`).join('\n')}`
);
timed(
  'info cell full of " e "',
  edit(
    VALID,
    '| Sub-raças conhecidas | Alfa e Beta |',
    `| Sub-raças conhecidas | ${' e '.repeat(6000)} |`
  )
);
timed(
  'conference cell full of "("',
  edit(
    VALID,
    '| Característica | Alfa | Beta |',
    `| Característica | ${'('.repeat(15000)} | Beta |`
  )
);

// ── Template ─────────────────────────────────────────────

test('the blank template parses without errors', () => {
  const r = build(RACE_DOC_TEMPLATE);
  assert.deepEqual(errorsOf(r.issues), []);
  assert.deepEqual(warningsOf(r.issues), []);
  assert.equal(r.data?.subraces.length, 1);
  assert.ok(!JSON.stringify(r.data).includes('<!--'));
});

test('template and guide do not mention repository files or commands', () => {
  const all = RACE_DOC_TEMPLATE + JSON.stringify(RACE_DOC_GUIDE);
  assert.doesNotMatch(
    all,
    /\.(md|json|ts|tsx)\b|npm |npx |scripts\/|novas-racas/
  );
  assert.ok(RACE_DOC_GUIDE.required.length > 0);
  assert.ok(RACE_DOC_GUIDE.optional.length > 0);
  assert.ok(RACE_DOC_GUIDE.ignored.length > 0);
});

// ── Título simples (# NOME) e seções numeradas ───────────

const SIMPLE = load('titulo-simples.md');

test('simple titles: sub-races by "# NOME", numbered sections ignored', () => {
  const r = build(SIMPLE);
  assert.deepEqual(errorsOf(r.issues), []);
  assert.deepEqual(
    r.data?.subraces.map((s) => s.slug),
    ['alfas', 'betas']
  );
  assert.ok(!hasMessage(r.issues, /não reconhecido/));
  // Numbered administrative titles never become sub-races.
  assert.ok(!r.data?.subraces.some((s) => /linhagens/i.test(s.name)));
  assert.equal(
    r.data?.subraces[0].abilityBonusOverride,
    'FOR+1, CON+1, LIVRE+1'
  );
  assert.equal(
    r.data?.subraces[1].abilityBonusOverride,
    'DES+1, SAB+1, LIVRE+1'
  );
  assert.equal(r.data?.subraces[0].size, 'Pequeno');
  // Per-sub-race values at the race level are not read as the base speed.
  assert.ok(!r.data?.speed);
});

test('simple titles: unlisted mixed-case title still warns', () => {
  const doc = edit(
    SIMPLE,
    '# 2. Linhagens',
    '# Gamas\n\nTexto solto.\n\n# 2. Linhagens'
  );
  const r = build(doc);
  assert.ok(hasMessage(r.issues, /Título de nível 1 não reconhecido: "Gamas"/));
  assert.equal(r.data?.subraces.length, 2);
});

test('simple titles: unlisted all-caps title is a sub-race the table lacks', () => {
  const doc = edit(
    SIMPLE,
    '# 2. Linhagens',
    '# GAMAS\n\n## Identidade\n\nTexto.\n\n# 2. Linhagens'
  );
  const r = build(doc);
  assert.ok(hasMessage(errorsOf(r.issues), /Há um bloco para Gamas/));
});

test('simple titles: a missing block suggests the "# NOME" form', () => {
  const doc = edit(SIMPLE, /# Betas[\s\S]*?(?=# 2\. Linhagens)/, '');
  const r = build(doc);
  assert.ok(hasMessage(errorsOf(r.issues), /ou apenas "# BETAS"/));
});

test('numbered title with an em dash is not a sub-race', () => {
  const r = build(SIMPLE);
  assert.ok(!r.data?.subraces.some((s) => s.name.startsWith('2.')));
  assert.equal(r.data?.subraces.length, 2);
});

test('numbered family-lines section with an examples table feeds the race', () => {
  const doc = edit(
    SIMPLE,
    'A linhagem familiar é só um detalhe narrativo.',
    '| Sub-raça | Ancestralidade | Exemplos de linhagem familiar |\n|---|---|---|\n| Alfas | Aves | Coruja e falcão |'
  );
  const r = build(doc);
  assert.deepEqual(errorsOf(r.issues), []);
  assert.ok(JSON.stringify(r.data).includes('Coruja'));
});

test('aptitude table accepts "Distribuição fixa/livre" headers', () => {
  const r = build(SIMPLE);
  assert.equal(
    r.data?.subraces[0].abilityBonusOverride,
    'FOR+1, CON+1, LIVRE+1'
  );
  assert.ok(!hasMessage(r.issues, /Aptidões/));
});

test('sub-race identity line "Aptidões Raciais" is cross-checked', () => {
  const doc = edit(
    SIMPLE,
    '+1 FOR, +1 CON e +1 livre',
    '+1 FOR, +1 INT e +1 livre'
  );
  assert.ok(hasMessage(build(doc).issues, /diferem da tabela/));
});

console.log(`\n${passed} ok`);
