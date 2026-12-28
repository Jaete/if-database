/**
 * The tabular class layout when archetype abilities have headings of their own
 * and every record brings a summary: `npx tsx __tests__/classHeaded.test.ts`.
 * Pure, over an invented class.
 */
import assert from 'node:assert/strict';
import { buildClassDoc, type IClassOverlay } from '../lib/classDoc';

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

const ability = (
  ref: string,
  name: string,
  level: number
) => `### ${ref} — ${name} (nível ${level})

**Ativação:** Passiva. **Gatilho/janela:** Ao soprar. **Custo:** 0. **Limite:** Sem limite. **Duração:** Uma cena. **Alcance:** Pessoal. **Requisitos:** Uma bolha.

**Resumo mecânico:** Resumo de ${name}.

**Descrição completa:** Texto inteiro de ${name}.
`;

const table = (id: string, name: string) =>
  `| ID | Técnica | Nível mín. | Ativação | Gatilho / janela | Custo | Limite | Duração | Alcance | Requisitos | Resumo mecânico | Descrição completa |
|---|---|---:|---|---|---|---|---|---|---|---|---|
| ${id} | ${name} | 1 | Passiva | Sempre | 0 | 1/rodada | Cena | Pessoal | Sopro Inicial | Resumo de ${name}. | Texto de ${name}. |
`;

const source = `# BOLHEIRO

**Suporte · DPS** | Classe de teste | Recurso: Espuma (PC)

Uma classe inventada.

## 1. Informações fundamentais

| Característica | Valor |
|---|---|
| Dado de Vida | d6 |
| Armaduras | Leves |
| Escudos | Nenhuma |

### Progressão

| Nível | Proficiência | Técnicas escolhidas | Arquétipo | Desenvolvimento universal | Habilidades-base |
|---:|---:|---:|---|---|---|
| 1 | +2 | 1 | — | — | Sopro Inicial |

## 2. Convenções

- Bolhas estouram ao toque.
- Para database: guardar cada bolha num campo.

## 3. Habilidades-base

${ability('BOL-B01', 'Sopro Inicial', 1)}
## 4. Arquétipos (1)

## 01/01 — Espumante

**Identidade:** Suporte · controle de campo. Bolhas grandes. Cuida de quem está perto.

${ability('BOL-A01-N03', 'Bolha Guia', 3)}
#### Adaptações do Espumante — não alterar a classe-base

- **Sopro Inicial** vira um jato.

## 5. Técnicas de Bolha (2)

Cada técnica é uma escolha.

### 5.1 Técnicas gerais (01)

${table('BOL-T01', 'Folga de Sabão')}
### 5.2 Técnicas exclusivas (02)
#### Espumante

${table('BOL-T02', 'Película Dupla')}`;

const overlay: IClassOverlay = {
  slug: 'bolheiro',
  staffOnly: [{ quote: 'Para database: guardar cada bolha num campo.' }],
};
const build = (text = source, extra: IClassOverlay = overlay) =>
  buildClassDoc(text, extra);
const result = build();
const kit = result.kit!;
const power = (ref: string) => kit.powers.find((p) => p.ref === ref)!;
const rejects = (changed: string, message: RegExp) => {
  assert.notEqual(changed, source, 'the change did not apply');
  assert.ok(
    build(changed).issues.some(
      (i) => i.level === 'error' && message.test(i.message)
    ),
    String(message)
  );
};

console.log('\nHabilidades de arquétipo com título próprio');

test('the invented document imports clean', () => {
  assert.deepEqual(
    result.issues.filter((i) => i.level === 'error'),
    []
  );
  assert.deepEqual(
    kit.powers.map((p) => [p.ref, p.origin, p.level, p.archetypeId]),
    [
      ['BOL-B01', 'base', 1, undefined],
      ['BOL-A01-N03', 'archetype', 3, 'espumante'],
      ['BOL-T01', 'general', 1, undefined],
      ['BOL-T02', 'exclusive', 1, 'espumante'],
    ]
  );
});

test('armor and shields reach the labels the class screen looks for', () => {
  assert.deepEqual(
    kit.info.map((i) => i.label),
    ['Dado de Vida', 'Proficiências em armaduras', 'Proficiências em escudos']
  );
});

test('summary and full text are kept apart, with no label left', () => {
  for (const [ref, name] of [
    ['BOL-B01', 'Sopro Inicial'],
    ['BOL-A01-N03', 'Bolha Guia'],
  ]) {
    assert.equal(power(ref).summary, `Resumo de ${name}.`);
    assert.equal(power(ref).description, `Texto inteiro de ${name}.`);
  }
  assert.equal(power('BOL-T02').summary, 'Resumo de Película Dupla.');
  assert.equal(power('BOL-T02').description, 'Texto de Película Dupla.');
  assert.equal(power('BOL-A01-N03').trigger, 'Ao soprar');
  assert.deepEqual(power('BOL-A01-N03').costs, []);
  assert.deepEqual(power('BOL-T01').costs, []);
});

test('the identity line gives the roles and opens the description', () => {
  const [archetype] = kit.archetypes;
  assert.deepEqual(archetype.roles, ['Suporte', 'Controle de campo']);
  assert.equal(
    archetype.description[0],
    'Bolhas grandes. Cuida de quem está perto.'
  );
});

test('a subsection is text of the archetype, not of an ability', () => {
  assert.equal(
    kit.archetypes[0].description[1],
    'Adaptações do Espumante\n\n- Sopro Inicial vira um jato.'
  );
  assert.equal(
    power('BOL-A01-N03').description,
    'Texto inteiro de Bolha Guia.'
  );
});

test('what speaks to whoever registers goes to the staff notes', () => {
  assert.ok(kit.sharedRules.includes('Bolhas estouram ao toque.'));
  assert.ok(!kit.sharedRules.some((rule) => /database/i.test(rule)));
  assert.ok(kit.notes.some((n) => /database/.test(n.text)));
  const missing = build(source, {
    ...overlay,
    staffOnly: [{ quote: 'Texto inteiro de Bolha Guia.' }],
  });
  assert.ok(
    missing.issues.some((i) => /fora das regras/.test(i.message)),
    'an ability text is never cut'
  );
});

test('a record without its summary fails the import', () => {
  rejects(
    source.replace('**Resumo mecânico:** Resumo de Bolha Guia.\n', ''),
    /sem resumo mecânico/
  );
  rejects(
    source.replace('| Resumo de Folga de Sabão. |', '|  |'),
    /sem resumo mecânico/
  );
});

test('a missing or unbolded label fails the import', () => {
  const at = source.indexOf('### BOL-A01-N03');
  const change = (from: string, to: string) =>
    source.slice(0, at) + source.slice(at).replace(from, to);
  rejects(change('**Custo:** 0. ', ''), /Rótulos ausentes: custo/);
  rejects(
    change('**Requisitos:** Uma bolha', 'Requisitos: Uma bolha'),
    /Rótulo sem negrito/
  );
});

test('a malformed ability heading is reported', () => {
  rejects(
    source.replace('### BOL-A01-N03 —', '### BOL-A01-N03 -'),
    /Título de arquétipo/
  );
});

test('a skill may be quoted by the synonym the document uses', () => {
  const quote = 'Uma classe inventada';
  const skills = (text: string) =>
    build(text, {
      ...overlay,
      creation: {
        savingThrows: { fixed: ['dex'], choose: [], quote },
        skills: {
          count: 1,
          list: ['Lidar com Animais'],
          quote: 'Escolher 1 entre Adestrar Animais',
        },
        equipment: { grants: [], extras: [], quotes: [quote] },
        gil: { amount: 5, quote: '5 moedas' },
      },
    }).issues.filter((i) => /Perícia/.test(i.message));
  assert.deepEqual(
    skills(`${source}\nEscolher 1 entre Adestrar Animais. 5 moedas.\n`),
    []
  );
});

console.log(`\n${passed} testes passaram.`);
