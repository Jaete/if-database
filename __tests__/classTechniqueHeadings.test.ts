/**
 * The tabular class layout when techniques have headings of their own, with an
 * index table and "-" in titles and empty cells:
 * `npx tsx __tests__/classTechniqueHeadings.test.ts`. Pure, invented class.
 */
import assert from 'node:assert/strict';
import { buildClassDoc } from '../lib/classDoc';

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

const record = (
  ref: string,
  name: string,
  level: number,
  cost = '0'
) => `### ${ref} - ${name} (nível ${level})

**Ativação:** Passiva. **Gatilho/janela:** Ao soprar. **Custo:** ${cost}. **Limite:** Sem limite. **Duração:** Uma cena. **Alcance:** Pessoal. **Requisitos:** Uma bolha.

**Resumo mecânico:** Resumo de ${name}.

**Descrição completa:** Texto inteiro de ${name}.
`;

const index = (...rows: string[]) =>
  `| ID | Técnica | Nível mínimo | Ativação | Custo |
|---|---|---:|---|---|
${rows.join('\n')}
`;

const source = `# BOLHEIRO

**Suporte • DPS** | Classe de teste | Recurso: PV

Uma classe inventada.

## 1. Informações fundamentais

| Característica | Valor |
|---|---|
| Dado de Vida | d6 |

### Progressão

| Nível | Proficiência | Técnicas escolhidas | Arquétipo | Desenvolvimento universal | Habilidades-base |
|---:|---:|---:|---|---|---|
| 1 | +2 | 1 | - | - | Sopro Inicial |
| 2 | +2 | - | Escolha | +2 atributos; 1 talento | - |

## 2. Regras de resolução e ativações

### 2.1 Aposta de sabão

| Modalidade | Custo inicial | Retorno |
|---|---:|---:|
| Rasa | 1 bolha | Nenhum |
| Funda | 2 bolhas | Uma bolha |

## 3. Habilidades-base (1)

${record('BOL-B01', 'Sopro Inicial', 1)}
## 4. Arquétipos (2)

## 01/02 - Espumante

**Identidade:** Bolhas grandes, sem pressa. Cuida de quem está perto.

${record('BOL-A01-N03', 'Bolha Guia', 3)}
## 02/02 - Vidreiro

**Identidade:** Suporte · controle de campo. Bolhas duras.

${record('BOL-A02-N03', 'Bolha Dura', 3)}
## 5. Técnicas de Bolha (2)

Cada técnica é uma escolha.

### 5.1 Técnicas gerais (01)

${index('| BOL-T01 | Folga de Sabão | 1 | Passiva | 0 |')}
${record('BOL-T01', 'Folga de Sabão', 1)}
### 5.2 Técnicas exclusivas (02)

#### Espumante - 1 técnicas exclusivas

${index('| BOL-T02 | Película Dupla | 3 | Passiva | 1 bolha |')}
${record('BOL-T02', 'Película Dupla', 3, '1 bolha')}`;

const build = (text = source) => buildClassDoc(text, { slug: 'bolheiro' });
const result = build();
const kit = result.kit!;
const errorsOf = (text: string) =>
  build(text)
    .issues.filter((i) => i.level === 'error')
    .map((i) => `${i.where}: ${i.message}`);
const rejects = (from: string, to: string, message: RegExp) => {
  const changed = source.replace(from, to);
  assert.notEqual(changed, source, 'the change did not apply');
  const errors = errorsOf(changed);
  assert.ok(
    errors.some((e) => message.test(e)),
    `${message}\n${errors.join('\n')}`
  );
};

console.log('\nTécnicas com título próprio');

test('the invented document imports clean, with "-" in the titles', () => {
  assert.deepEqual(errorsOf(source), []);
  assert.deepEqual(
    kit.powers.map((p) => [p.ref, p.origin, p.level, p.archetypeId]),
    [
      ['BOL-B01', 'base', 1, undefined],
      ['BOL-A01-N03', 'archetype', 3, 'espumante'],
      ['BOL-A02-N03', 'archetype', 3, 'vidreiro'],
      ['BOL-T01', 'general', 1, undefined],
      ['BOL-T02', 'exclusive', 3, 'espumante'],
    ]
  );
  assert.deepEqual(kit.powers.find((p) => p.ref === 'BOL-T02')!.costs, [
    { text: '1 bolha' },
  ]);
});

test('roles split by "•"; prose identity names none', () => {
  assert.deepEqual(kit.roles, ['Suporte', 'DPS']);
  const [prose, listed] = kit.archetypes;
  assert.deepEqual(prose.roles, []);
  assert.deepEqual(prose.description, [
    'Bolhas grandes, sem pressa. Cuida de quem está perto.',
  ]);
  assert.deepEqual(listed.roles, ['Suporte', 'Controle de campo']);
  assert.deepEqual(listed.description, ['Bolhas duras.']);
});

test('"-" is an empty cell of the progression', () => {
  const [first, second] = kit.progression;
  assert.deepEqual(
    [first.archetypeMilestone, first.abilityScorePoints, first.pending],
    [false, 0, []]
  );
  assert.deepEqual(
    [second.techniquePicks, second.archetypeMilestone, second.baseAbilities],
    [0, true, undefined]
  );
});

test('a table of the rule areas is read row by row', () => {
  assert.ok(
    kit.sharedRules.includes('Rasa: Custo inicial 1 bolha; Retorno Nenhum.')
  );
  assert.ok(
    kit.sharedRules.includes(
      'Funda: Custo inicial 2 bolhas; Retorno Uma bolha.'
    )
  );
  assert.ok(!kit.notes.some((n) => /Funda/.test(n.text)));
});

test('the index must agree with each record', () => {
  const row = '| BOL-T02 | Película Dupla | 3 | Passiva | 1 bolha |';
  for (const [from, to, column] of [
    ['Película Dupla', 'Película Tripla', 'nome'],
    ['| 3 |', '| 7 |', 'nível'],
    ['Passiva', 'Reação', 'ativação'],
    ['1 bolha', '2 bolhas', 'custo'],
  ]) {
    rejects(row, row.replace(from, to), new RegExp(`diverge.*: ${column}`));
  }
  rejects(row, row.replace('BOL-T02', 'BOL-T09'), /BOL-T09: .*sem registro/);
  rejects(row, row.replace('BOL-T02', 'BOL-T09'), /BOL-T02: .*fora do índice/);
  rejects(row, `${row}\n${row}`, /repetida no índice/);
});

test('a long opening without separators is the only prose', () => {
  const identity = (line: string) => {
    const read = build(
      source.replace('Suporte · controle de campo. Bolhas duras.', line)
    );
    return read.kit!.archetypes[1];
  };
  const one = identity('Tanque. Força bruta de quem segura a linha.');
  assert.deepEqual(one.roles, ['Tanque']);
  assert.deepEqual(one.description, ['Força bruta de quem segura a linha.']);
  const two = identity('Tanque • DPS. Bolhas duras.');
  assert.deepEqual(two.roles, ['Tanque', 'DPS']);
  assert.deepEqual(two.description, ['Bolhas duras.']);
});

test('a malformed technique heading is an error', () => {
  rejects(
    '### BOL-T02 - Película Dupla (nível 3)',
    '### BOL-T02 - Película Dupla',
    /BOL-T02 - Película Dupla: Título de técnica inválido/
  );
  // Also with no index and no expected counts to notice the missing record.
  const bare = source
    .replace(/\| ID \| Técnica[\s\S]*?\n\n/g, '')
    .replace('### BOL-T01 - Folga', '### BOL-T01: Folga');
  assert.ok(errorsOf(bare).some((e) => /Título de técnica/.test(e)));
});

test('an exclusive technique needs a known archetype', () => {
  rejects(
    '#### Espumante - 1 técnicas exclusivas',
    '#### Fumaça - 1 técnicas exclusivas',
    /sem arquétipo/
  );
  rejects(
    '#### Espumante - 1 técnicas exclusivas\n',
    '',
    /BOL-T02 .*sem arquétipo/
  );
});

console.log(`\n${passed} testes passaram.`);
