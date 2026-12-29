/** Ficha de animal em markdown → espécie (lib/summonDoc). Dados inventados. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { errorsOf, toDraft } from '../components/SummonEditForm/draft';
import { redactSummon } from '../db/summons/redact';
import type { ISummon } from '../db/summons/summon';
import { validateSummon } from '../lib/summon/validate';
import { linkDoc } from '../lib/summonDoc/link';
import { mergeSummonDoc } from '../lib/summonDoc/merge';
import { parseSpeciesDoc } from '../lib/summonDoc/species';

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

const SAMPLE = readFileSync('__tests__/fixtures/animalDocSample.md', 'utf8');
const TEMPLATE = readFileSync(
  '.cursor/prototypes/animais/modelo-animal.md',
  'utf8'
);
const MONSTER = 'a'.repeat(24);
const CATALOGS = {
  monsters: [{ _id: MONSTER, name: 'Papelão Bravo' }],
  items: [{ slug: 'retalho', name: 'Retalho' }],
};

const read = (text: string) => {
  const result = parseSpeciesDoc(text);
  assert.ok(result, 'não reconheceu a ficha');
  return linkDoc(result, CATALOGS);
};
const said = (result: { warnings: unknown }) => JSON.stringify(result.warnings);
const valid = (summon: ISummon) => {
  for (const status of ['draft', 'published'] as const) {
    const checked = validateSummon(toDraft({ ...summon, status }));
    assert.deepEqual(checked.ok ? [] : checked.errors, []);
  }
  assert.deepEqual(errorsOf(summon), []);
};
const form = (summon: ISummon, name: string) =>
  summon.forms.find((f) => f.name === name)!;

test('o modelo em branco é lido, só com os avisos do que falta', () => {
  const result = read(TEMPLATE);
  const { summon, warnings } = result;
  assert.equal(summon.name, '');
  assert.deepEqual(summon.categories, ['animal']);
  assert.deepEqual(summon.forms, [{ id: 'inicial', name: '', sheet: {} }]);
  assert.deepEqual(summon.powers, []);
  assert.equal(summon.diet, undefined);
  assert.equal(summon.drops, undefined);
  assert.equal(summon.products, undefined);
  assert.deepEqual(
    warnings.map((w) => w.message),
    [
      'Falta o nome da espécie; preencha antes de salvar.',
      'Não encontrei nenhuma forma preenchida.',
    ],
    said(result)
  );
});

test('o modelo preenchido só no essencial é válido', () => {
  const { summon } = read(
    TEMPLATE.replace('| Nome da espécie | |', '| Nome da espécie | Tico |')
      .replace('# Forma:\n', '# Forma: Filhote\n')
      .replace('-\n', '- Alpiste\n')
  );
  valid(summon);
  assert.deepEqual(
    summon.forms.map((f) => [f.name, f.stage]),
    [['Filhote', 'baby']]
  );
  assert.deepEqual(summon.diet, { accepted: [{ name: 'Alpiste' }] });
});

test('lê a ficha inteira', () => {
  const result = read(SAMPLE);
  const { summon } = result;
  valid(summon);
  assert.equal(summon.habitat, 'Sótãos secos');
  assert.equal(summon.icon, 'https://exemplo.test/icone.png');
  assert.equal(summon.summary, 'Carneiro inventado que solta confete.');
  assert.match(summon.description!, /Primeiro.*\n\nSegundo/);
  assert.deepEqual(
    summon.forms.map((f) => [f.id, f.stage, f.variant, f.parentId, f.hidden]),
    [
      ['recorte', 'baby', undefined, undefined, undefined],
      ['dobradura', 'adolescent', undefined, undefined, undefined],
      ['origami', 'adult', undefined, undefined, undefined],
      ['origami-queimado', undefined, 'mutation', 'dobradura', true],
      ['origami-dourado', undefined, 'alternative', 'origami', false],
    ]
  );
  assert.deepEqual(form(summon, 'Recorte').sheet.stats, {
    str: '4',
    dex: '12',
  });
  assert.equal(form(summon, 'Recorte').sheet.speed?.walk, '4');
  assert.deepEqual(form(summon, 'Origami').sheet, { ac: { formula: '13' } });
  assert.deepEqual(form(summon, 'Origami').monster, {
    id: MONSTER,
    useSheet: true,
  });
  assert.equal(form(summon, 'Origami Queimado').monster, undefined);
  assert.match(said(result), /Criatura Que Não Existe/);
  assert.match(form(summon, 'Origami Queimado').staffNotes!, /pesquisador/);
  assert.equal(
    form(summon, 'Origami').description,
    'Orelhas dobradas em quatro.'
  );
  const [power] = summon.powers;
  assert.equal(power.name, 'Chuva de confete');
  assert.deepEqual(power.formIds, ['origami']);
  assert.equal(power.actor, 'summon');
  assert.equal(power.section, 'action');
  assert.equal(power.summary, 'Distrai quem está perto.');
  assert.deepEqual(summon.diet, {
    type: 'Herbívora',
    accepted: [
      { name: 'Serragem doce' },
      { name: 'Folha seca', note: 'só a do dia' },
    ],
    preferred: [{ name: 'Goma de amido' }],
    unsuitable: [{ name: 'Água de chuva' }],
    notes: 'Come devagar.\n\nNunca molhado.',
  });
  assert.deepEqual(
    summon.drops?.map((d) => [d.name, d.formIds, d.itemSlug]),
    [
      ['Vinco raro', ['origami'], undefined],
      ['Retalho', undefined, 'retalho'],
      ['Cinza de papel', ['origami-queimado'], undefined],
    ]
  );
  assert.deepEqual(summon.products?.[0], {
    id: 'fiapo-de-papel',
    name: 'Fiapo de papel',
    quantity: '2 punhados',
    frequency: 'Por semana',
    conditions: 'Escovação',
    formIds: ['dobradura', 'origami'],
  });
  assert.ok(!/Tabela desconhecida|Trecho sem campo/.test(said(result)));
});

test('quem não é da equipe não vê a mutação nova', () => {
  const { summon } = read(SAMPLE);
  const seen = redactSummon(
    { ...summon, status: 'published' as const },
    false
  )!;
  assert.doesNotMatch(JSON.stringify(seen), /Queimado|Cinza de papel|vela/);
});

test('forma desconhecida não vira "todas as formas"', () => {
  const result = read(
    SAMPLE.replace('| Origami Queimado |\n\nFim', '| Origami Queimdo |\n\nFim')
  );
  assert.ok(!result.summon.drops?.some((d) => d.name === 'Cinza de papel'));
  assert.match(said(result), /Queimdo/);
});

test('reimportar não revela, não oculta e não apaga', () => {
  const current = read(SAMPLE).summon;
  current.slug = 'bruxuleio';
  current.status = 'published';
  form(current, 'Origami Queimado').hidden = false;
  form(current, 'Origami Dourado').hidden = true;
  form(current, 'Origami').monster = { id: MONSTER, useSheet: false };
  current.drops!.push({ id: 'da-staff', name: 'Só no cadastro' });
  current.diet!.accepted!.push({ name: 'Cadastrado à mão' });
  const parsed = read(SAMPLE.replace('| Visibilidade | Visível |\n', ''));
  const { summon } = mergeSummonDoc(parsed.summon, current, parsed.refs);
  valid(summon);
  assert.equal(form(summon, 'Origami Queimado').hidden, false);
  assert.equal(form(summon, 'Origami Dourado').hidden, true);
  assert.equal(form(summon, 'Origami').monster?.useSheet, false);
  assert.ok(summon.drops!.some((d) => d.id === 'da-staff'));
  assert.equal(summon.drops!.length, 4);
  assert.ok(summon.diet!.accepted!.some((f) => f.name === 'Cadastrado à mão'));
  assert.deepEqual(
    summon.forms.map((f) => f.id),
    current.forms.map((f) => f.id)
  );
});

test('visibilidade escrita vale na reimportação', () => {
  const current = read(SAMPLE).summon;
  const parsed = read(
    SAMPLE.replace(
      '| Tipo | Mutação |',
      '| Tipo | Mutação |\n| Visibilidade | Visível |'
    )
  );
  const { summon } = mergeSummonDoc(parsed.summon, current, parsed.refs);
  assert.equal(form(summon, 'Origami Queimado').hidden, false);
});

test('forma nova entra no lugar da ficha, e o ramo acha a origem', () => {
  const current = read(SAMPLE).summon;
  current.forms = current.forms.filter(
    (f) => !['Dobradura', 'Origami Queimado'].includes(f.name)
  );
  current.products = [];
  current.drops = [];
  const parsed = read(SAMPLE);
  const { summon } = mergeSummonDoc(parsed.summon, current, parsed.refs);
  valid(summon);
  assert.deepEqual(
    summon.forms.map((f) => f.name),
    ['Recorte', 'Dobradura', 'Origami', 'Origami Queimado', 'Origami Dourado']
  );
  assert.equal(form(summon, 'Origami Queimado').parentId, 'dobradura');
  assert.equal(form(summon, 'Origami Queimado').hidden, true);
});

test('espécie de invocação ganha o uso de animal', () => {
  const current: ISummon = {
    slug: 'bruxuleio',
    name: 'Bruxuleio',
    status: 'published',
    forms: [{ id: 'f1', name: 'Recorte', sheet: {} }],
    powers: [],
    levels: [],
  };
  const parsed = read(SAMPLE);
  const { summon } = mergeSummonDoc(parsed.summon, current, parsed.refs);
  valid(summon);
  assert.deepEqual(summon.categories, ['summon', 'animal']);
  assert.equal(summon.forms[0].id, 'f1');
});

test('sem a categoria de animal, vale o leitor de invocação', () => {
  const summon = parseSpeciesDoc(
    readFileSync('__tests__/fixtures/summonDocSample.md', 'utf8')
  );
  assert.ok(summon && !summon.refs && !summon.summon.categories);
  assert.equal(parseSpeciesDoc('um texto qualquer'), null);
});

test('reimportar não mostra registro que é só de forma oculta', () => {
  const secret = 'texto secreto';
  const current: ISummon = {
    slug: 'bicho',
    name: 'Bicho',
    status: 'published',
    categories: ['animal'],
    forms: [
      { id: 'a', name: 'Cria', sheet: {} },
      { id: 'x', name: 'Abismo', sheet: {}, hidden: true },
    ],
    powers: [
      {
        id: 'p',
        name: 'Mordida',
        section: 'action',
        actor: 'summon',
        formIds: ['x'],
        description: secret,
      },
    ],
    drops: [{ id: 'd', name: 'Pena', conditions: secret, formIds: ['x'] }],
    products: [{ id: 'l', name: 'Leite', conditions: secret, formIds: ['x'] }],
    levels: [
      {
        level: 2,
        title: 'Abismo desperta',
        acquiredPerks: [{ name: secret, type: 'feature' } as never],
      },
    ],
  };
  const sheet = (formIds?: string[]): ISummon => ({
    ...current,
    forms: [{ id: 'cria', name: 'Cria', sheet: {} }],
    powers: [
      {
        id: 'mordida',
        name: 'Mordida',
        section: 'action',
        actor: 'summon',
        ...(formIds ? { formIds } : {}),
      },
    ],
    drops: [{ id: 'pena', name: 'Pena', ...(formIds ? { formIds } : {}) }],
    products: [{ id: 'leite', name: 'Leite', ...(formIds ? { formIds } : {}) }],
    levels: [{ level: 2, title: 'Marco', acquiredPerks: [] }],
  });
  const seen = (summon: ISummon) =>
    JSON.stringify(
      redactSummon({ ...toDraft(summon), _id: 'z' } as never, false)
    );

  const merged = mergeSummonDoc(sheet(['cria']), current);
  assert.ok(!seen(merged.summon).includes(secret), seen(merged.summon));
  assert.ok(!seen(merged.summon).includes('Abismo'));
  for (const list of ['powers', 'drops', 'products'] as const) {
    const [kept, added] = merged.summon[list]!;
    assert.deepEqual(kept, current[list]![0]);
    assert.deepEqual(added.formIds, ['a']);
    assert.notEqual(added.id, kept.id);
  }
  assert.match(said(merged), /outra visibilidade/);
  assert.match(said(merged), /Nível 2/);

  // Saying no forms keeps the registered ones: still hidden.
  const unstated = mergeSummonDoc(sheet(), current);
  assert.ok(!seen(unstated.summon).includes(secret));
  assert.equal(unstated.summon.drops!.length, 1);
  assert.match(said(unstated), /continua oculto/);

  // A written reveal matches the record again.
  const revealed = sheet(['abismo']);
  revealed.forms.push({
    id: 'abismo',
    name: 'Abismo',
    sheet: {},
    hidden: false,
  });
  const open = mergeSummonDoc(revealed, current);
  assert.equal(open.summon.drops!.length, 1);
  assert.equal(open.summon.powers.length, 1);
});

test('bloco fora do modelo não vira texto, drop nem habilidade pública', () => {
  const loose = 'segredo do abismo';
  for (const block of [
    `# Mutação: Abismo\n\n## Descrição\n\n${loose}`,
    `# Mutação: Abismo\n\n# Descrição\n\n${loose}`,
    `## Mutação: Abismo\n\nDescrição: ${loose}`,
    `# Mutação: Abismo\n\n## Drops\n\n| Material |\n|---|\n| ${loose} |`,
    `# Mutação: Abismo\n\n## Habilidade: ${loose}\n\n| Campo | Valor |\n|---|---|\n| Ativação | Ação padrão |`,
    `# Sombras\n\n## Resumo\n\n${loose}`,
  ]) {
    const result = read(SAMPLE.replace('Fim da ficha', block));
    assert.ok(!JSON.stringify(result.summon).includes(loose), block);
    assert.ok(said(result).includes(loose), block);
  }
});

if (failed) process.exit(1);
