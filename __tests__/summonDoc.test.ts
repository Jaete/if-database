/** Ficha de invocação em markdown → espécie (lib/summonDoc). */
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { errorsOf, isDirty, toDraft } from '../components/SummonEditForm/draft';
import type { ISummon } from '../db/summons/summon';
import { fold } from '../lib/raceDoc/text';
import { validateSummon } from '../lib/summon/validate';
import { translateFormula } from '../lib/summonDoc/formulas';
import { findSummonMatch, mergeSummonDoc } from '../lib/summonDoc/merge';
import { parseSummonDoc } from '../lib/summonDoc/parse';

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

const FORMATTED = readFileSync('__tests__/fixtures/summonDocSample.md', 'utf8');
/** The same sheet without the column padding, so rows can be edited by hand. */
const SAMPLE = FORMATTED.replace(/^\|.*$/gm, (line) =>
  line
    .replace(/ *(?<!\\)\| */g, ' | ')
    .trim()
    .replace(/-{3,}/g, '---')
);

const read = (text: string) => {
  const result = parseSummonDoc(text);
  assert.ok(result, 'não reconheceu a ficha');
  return result;
};
const said = (result: { warnings: unknown }) => JSON.stringify(result.warnings);
const valid = (summon: ISummon) => {
  for (const status of ['draft', 'published'] as const) {
    const checked = validateSummon(toDraft({ ...summon, status }));
    assert.deepEqual(checked.ok ? [] : checked.errors, []);
  }
  assert.deepEqual(errorsOf(summon), []);
};

test('lê a ficha inteira', () => {
  const { summon } = read(SAMPLE);
  valid(summon);
  assert.equal(summon.status, 'draft');
  assert.equal(summon.name, 'Vorlim');
  assert.equal(summon.title, 'Sentinela de Musgo');
  assert.equal(summon.summary, 'Vorlim é um amontoado de musgo que caminha.');
  assert.equal(
    summon.description,
    'Seu corpo é feito de raízes trançadas e pedras lisas.\n\nQuando dorme, parece um tronco caído.'
  );
  assert.deepEqual(summon.origin, {
    classSlug: 'druida',
    className: 'Druida',
    archetypeName: 'Pastor das Raízes',
    archetypeSlug: 'pastor-das-raizes',
    unlockLevel: 5,
  });

  const [form] = summon.forms;
  assert.equal(summon.forms.length, 1);
  assert.equal(form.name, 'Germinação');
  assert.equal(form.level, 5);
  assert.equal(form.sheet.stats?.str, '16');
  assert.equal(form.sheet.size, 'Grande');
  assert.equal(form.sheet.hp?.formula, 'max(2; 6 * nivel + mod_con_invocador)');
  assert.deepEqual(form.sheet.ac, {
    formula: '12 + mod_des_criatura',
    note: 'A CA do Vorlim nunca soma armadura.',
  });
  assert.deepEqual(form.sheet.speed, {
    walk: '4',
    note: 'por turno',
    climb: '2',
  });
  assert.deepEqual(form.sheet.savingThrows, [
    { attribute: 'str', formula: 'mod_for_criatura + proficiencia' },
    { attribute: 'con', formula: 'mod_con_criatura + proficiencia' },
  ]);
  assert.deepEqual(form.sheet.skills, [
    { name: 'Furtividade', formula: 'proficiencia' },
  ]);
  assert.deepEqual(form.sheet.defenses, {
    resistances: ['Cortante', 'Perfurante'],
  });
  assert.deepEqual(form.sheet.senses, { darkvision: 12 });

  const summoning = summon.summoning!;
  assert.deepEqual(summoning.activations, [{ kind: 'full' }]);
  assert.deepEqual(summoning.costs, [{ resource: 'MP', amount: '12' }]);
  assert.equal(summoning.castRange?.formula, '6');
  assert.deepEqual(summoning.maxDistance, { formula: '30' });
  assert.deepEqual(summoning.duration, { formula: '10', unit: 'minute' });
  assert.deepEqual(summoning.activeLimit, {
    formula: '2',
    note: 'guardas ativos por invocador',
  });
  assert.equal(summoning.turn, 'Age logo após o invocador');
  assert.equal(summoning.endsWhen, 'A invocação termina se o solo secar.');
  assert.equal(summoning.dismissal, 'Dispensar o guarda exige uma Ação Livre.');
  assert.deepEqual(summoning.resummon, {
    afterDismissal: 'Caso seja banido, pode voltar pagando o custo.',
    afterDefeat: 'A derrota a 0 PV o impede de brotar até a próxima estação.',
    recovery:
      'Ao concluir descanso longo, o invocador recupera os PV do guarda.',
  });

  const [snare, bark, moss] = summon.powers;
  assert.equal(summon.powers.length, 3);
  assert.equal(snare.section, 'command');
  assert.equal(snare.actor, 'summoner');
  assert.deepEqual(snare.costs, [{ resource: 'MP', amount: '2' }]);
  assert.deepEqual(snare.limits, [{ max: '2', per: 'combat' }]);
  assert.equal(snare.range, 'Até 9 m | linha reta');
  assert.equal(snare.duration, '2 rodadas');
  assert.equal(snare.formIds, undefined);
  assert.equal(
    snare.description,
    'O guarda afunda os dedos na terra.\n\nAs raízes surgem sob o alvo.'
  );
  assert.equal(bark.section, 'reaction');
  assert.equal(bark.actor, 'summon');
  assert.deepEqual(bark.formIds, ['inicial']);
  assert.deepEqual(bark.values, [
    { label: 'Redução de dano', formula: '1 + mod_con_criatura' },
  ]);
  assert.ok(bark.description?.endsWith('Exemplo: Um golpe de 10 vira 7.'));
  assert.equal(moss.section, 'trait');
  assert.equal(moss.actor, 'none');

  assert.deepEqual(
    summon.levels.map((l) => [l.level, !!l.pending]),
    [
      [5, false],
      [9, true],
      [13, true],
    ]
  );
  assert.deepEqual(summon.levels[0].acquiredPerks, [
    { type: 'habilidade', name: 'Casca Viva' },
  ]);
});

test('o que ficou de fora é dito, com o texto; o administrativo não', () => {
  const result = read(SAMPLE);
  const all = said(result);
  assert.match(all, /Adubo não cura o guarda\./);
  assert.match(all, /Ergue o guarda do chão\./);
  assert.match(all, /piloto ou pede para não publicar/);
  assert.match(all, /Invocação: requisitos/);
  assert.match(all, /reservado no catálogo/);
  assert.doesNotMatch(all, /Instrução que o leitor|Cenário|32 PV|Versão: 9/);
  assert.doesNotMatch(all, /Raridade|EXP concedida|Drops|Nível de Desafio/);
});

test('aguenta BOM, CRLF, sem acento, maiúsculas, outra ordem e sinais', () => {
  const sections = SAMPLE.split(/\n(?=# \d\. )/);
  const [start, identity, attributes, pact, abilities, progression, admin] =
    sections;
  const shuffled = [
    start,
    abilities.replace('# 4. Habilidades', '# Habilidades'),
    pact,
    progression,
    admin,
    attributes,
    identity.replace('# 1. Identidade', '# 9) IDENTIDADE'),
  ]
    .join('\n')
    .replace('| Nome da espécie |', '| **NOME DA ESPECIE** |')
    .replace('| Ativação | Ação Completa', '| ativacao | acao completa')
    .replace('6 × nível do Druida', '6 x nivel do Druida')
    .replace('MOD DES da criatura', 'mod_des_criatura')
    .replace(/\| --- \| --- \|/g, '|:---|:---:|')
    .replace('A derrota a 0 PV o', 'A derrota a 0 PV o');
  const changed = `\uFEFF${shuffled}`.replace(/\n/g, '\r\n');
  const { summon } = read(changed);
  const original = read(SAMPLE).summon;
  assert.deepEqual(summon.forms, original.forms);
  assert.deepEqual(summon.powers, original.powers);
  assert.deepEqual(summon.summoning, original.summoning);
  assert.deepEqual(summon.levels, original.levels);
});

test('fórmulas: válidas, ambíguas e inválidas', () => {
  const names = { className: 'Mago Cinza', summonName: 'Tuim' };
  const formula = (text: string) => {
    const read = translateFormula(text, names);
    return read.ok ? read.formula : `! ${read.reason}`;
  };
  assert.equal(
    formula('3 * nível do Mago Cinza + Modificador de Sabedoria do invocador'),
    '3 * nivel + mod_sab_invocador'
  );
  assert.equal(
    formula('8 + Bônus de Proficiência + valor de FOR de Tuim; máximo 30.'),
    'min(30; 8 + proficiencia + valor_for_criatura)'
  );
  assert.equal(
    formula('nivel_classe_vinculo + bonus_proficiencia_invocador – 1'),
    'nivel_classe_vinculo + bonus_proficiencia_invocador - 1'
  );
  assert.match(formula('10 + MOD SAB'), /^! .*não diz de quem é/);
  assert.match(formula('2d6 + 3'), /^!/);
  assert.match(formula('o dobro do nível'), /^!/);
  assert.match(formula('metade de 10'), /^!/);
  assert.match(formula('nível / 2'), /^! Diga como arredondar/);
});

test('fórmula que não passa deixa o campo vazio e avisa', () => {
  const result = read(
    SAMPLE.replace('12 + MOD DES da criatura', '12 + MOD DES').replace(
      '12 MP do invocador',
      'metade dos MP'
    )
  );
  assert.equal(result.summon.forms[0].sheet.ac, undefined);
  assert.deepEqual(result.summon.summoning?.costs, [
    { resource: 'MP', text: 'metade dos MP' },
  ]);
  assert.match(said(result), /12 \+ MOD DES/);
  assert.match(said(result), /Custo: metade dos MP/);
});

test('linha, seção e tabela desconhecidas viram aviso', () => {
  const result = read(
    SAMPLE.replace('| Elemento | Terra |', '| Cor | Verde-lodo |').replace(
      '# 5. Progressão',
      '## Boatos\n\nDizem que canta à noite.\n\n| Dia | Canto |\n|---|---|\n| Lua | grave |\n\n# 5. Progressão'
    )
  );
  const all = said(result);
  assert.match(all, /Cor: Verde-lodo/);
  assert.match(all, /Dizem que canta à noite\./);
  assert.match(all, /Lua \| grave/);
});

test('marcação e HTML saem; nada vira HTML', () => {
  const { summon, warnings } = read(
    SAMPLE.replace(
      'Seu corpo',
      '<img src=x onerror=alert(1)>[Seu](http://x) `corpo`'
    ).replace(/raízes\*/, 'raízes*')
  );
  assert.ok(summon.description?.startsWith('Seu corpo é feito'));
  assert.match(JSON.stringify(warnings), /HTML/);
});

test('outra forma, na mesma estrutura, com o nível do marco', () => {
  const second = `# Atributos e informações de combate — nível 9

| Atributo | Valor |
|---|---|
| Força (FOR) | 18 |

| Campo | Fórmula ou valor |
|---|---|
| PV máximos | 8 × nível do Druida |

# 5. Progressão`;
  const { summon } = read(SAMPLE.replace('# 5. Progressão', second));
  assert.equal(summon.forms.length, 2);
  assert.deepEqual(summon.forms[1], {
    id: 'floracao',
    name: 'Floração',
    level: 9,
    sheet: { stats: { str: '18' }, hp: { formula: '8 * nivel' } },
  });
  valid(summon);

  // Without a level there is no telling whose it is.
  const loose = read(
    SAMPLE.replace('# 5. Progressão', second.replace(' — nível 9', ''))
  );
  assert.equal(loose.summon.forms.length, 1);
  assert.equal(loose.summon.forms[0].sheet.stats?.str, '16');
});

test('o que não é ficha não passa', () => {
  for (const text of [
    '',
    'um texto qualquer',
    '# Raça\n\n| Campo | Valor |\n|---|---|\n| Nome | Gnomo |',
    SAMPLE.replace('| Vorlim |', '| Nenhum |'),
    'a'.repeat(600 * 1024),
  ]) {
    assert.equal(parseSummonDoc(text), null);
  }
});

test('documento hostil não trava', () => {
  const cell = (body: string) => `| ${body} |`;
  const hostile = [
    SAMPLE,
    '# '.repeat(5000),
    cell(`Custo | ${'1'.repeat(1900)} m`),
    `**Resumo:** ${'*a '.repeat(6000)}`,
    `${'[('.repeat(9000)}`,
    `${'<a '.repeat(6000)}`,
    ('## XX-A-' + '-A'.repeat(3000) + '!\n').repeat(10),
    (
      '## H\n\n| Campo | Valor |\n|---|---|\n| Ativação | Passiva |\n\n' +
      '**Descrição completa:** x.\n\n'
    ).repeat(2000),
    '| Custo | 1 |\n'.repeat(4000),
  ].join('\n\n');
  const started = Date.now();
  const result = parseSummonDoc(hostile.slice(0, 500 * 1024));
  assert.ok(Date.now() - started < 4000, `${Date.now() - started} ms`);
  assert.ok(result && result.summon.powers.length <= 60);
});

const registered = (): ISummon => {
  const base = read(SAMPLE).summon;
  return {
    ...base,
    slug: 'vorlim',
    status: 'published',
    icon: 'https://x/icone.png',
    title: 'Título antigo',
    forms: [
      {
        ...base.forms[0],
        id: 'f-antiga',
        image: 'https://x/forma.png',
        sheet: {
          ...base.forms[0].sheet,
          hp: { formula: '1', note: 'nota da staff' },
          languages: ['Antigo'],
        },
      },
      { id: 'f-extra', name: 'Poda', sheet: { size: 'Médio' } },
    ],
    powers: [
      {
        ...base.powers[1],
        id: 'p-casca',
        classPowerId: 'classe-9',
        formIds: ['f-antiga'],
        costs: [{ resource: 'MP', amount: '99' }],
      },
      {
        id: 'p-da-staff',
        name: 'Só no cadastro',
        section: 'trait',
        actor: 'none',
      },
    ],
    levels: [
      {
        level: 9,
        title: 'Floração',
        acquiredPerks: [{ type: 'habilidade', name: 'Já escrita' }],
      },
      { level: 20, acquiredPerks: [] },
    ],
  };
};

test('atualizar guarda endereço, status, imagens e ids', () => {
  const current = registered();
  const doc = read(SAMPLE).summon;
  assert.equal(findSummonMatch([current], doc.name), current);
  assert.equal(findSummonMatch([current], 'VÓRLIM'), current);
  assert.equal(findSummonMatch([current], 'Outro'), undefined);

  const { summon, warnings } = mergeSummonDoc(doc, current);
  valid(summon);
  assert.equal(summon.slug, 'vorlim');
  assert.equal(summon.status, 'published');
  assert.equal(summon.icon, 'https://x/icone.png');
  assert.equal(summon.title, 'Sentinela de Musgo');
  assert.deepEqual(
    summon.forms.map((f) => f.id),
    ['f-antiga', 'f-extra']
  );
  assert.equal(summon.forms[0].image, 'https://x/forma.png');
  assert.deepEqual(summon.forms[0].sheet.hp, {
    formula: 'max(2; 6 * nivel + mod_con_invocador)',
    note: 'nota da staff',
  });
  assert.deepEqual(summon.forms[0].sheet.languages, ['Não fala']);
  assert.deepEqual(summon.forms[1], current.forms[1]);

  const bark = summon.powers.find((p) => p.name === 'Casca Viva')!;
  assert.equal(bark.id, 'p-casca');
  assert.equal(bark.classPowerId, 'classe-9');
  assert.deepEqual(bark.formIds, ['f-antiga']);
  assert.deepEqual(bark.costs, [{ resource: 'MP', amount: '3' }]);
  assert.ok(summon.powers.some((p) => p.id === 'p-da-staff'));
  assert.equal(summon.powers.length, 4);

  assert.deepEqual(
    summon.levels.map((l) => l.level),
    [5, 9, 13, 20]
  );
  assert.equal(summon.levels[1].pending, undefined);
  assert.equal(summon.levels[1].acquiredPerks.length, 1);

  const all = JSON.stringify(warnings);
  assert.match(all, /Poda/);
  assert.match(all, /Só no cadastro/);
  assert.match(all, /Nível 20/);
  assert.ok(isDirty(summon, current));
});

test('atualizar não apaga o que o documento não traz', () => {
  const current = registered();
  const doc = read(SAMPLE.replace(/\| Idiomas \|.*\n/, '')).summon;
  delete doc.description;
  const { summon } = mergeSummonDoc(doc, {
    ...current,
    description: 'Escrita pela staff.',
    origin: { ...current.origin!, archetypeSlug: 'id-do-catalogo' },
  });
  assert.equal(summon.description, 'Escrita pela staff.');
  assert.deepEqual(summon.forms[0].sheet.languages, ['Antigo']);
  assert.equal(summon.origin?.archetypeSlug, 'id-do-catalogo');
});

test('forma com outro nome entra nova, e a antiga fica', () => {
  const current = registered();
  current.forms = [{ id: 'f-antiga', name: 'Broto', sheet: {} }];
  current.powers = [];
  const { summon, warnings } = mergeSummonDoc(read(SAMPLE).summon, current);
  assert.deepEqual(
    summon.forms.map((f) => [f.id, f.name]),
    [
      ['f-antiga', 'Broto'],
      ['inicial', 'Germinação'],
    ]
  );
  assert.match(JSON.stringify(warnings), /entrou como forma nova/);
});

// ── Nothing is dropped in silence ──

const norm = (text: string) =>
  fold(text.normalize('NFC'))
    .replace(/[`*\\]/g, '')
    .replace(/(?<![a-z0-9])_+|_+(?![a-z0-9])/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Sections left out on purpose: notes to whoever registers the sheet. */
const LEFT_OUT =
  /^(?:nota administrativa|orientacao de cadastro|casos de aceitacao|catalogo da especie|dados de habilidades e formulas|exemplos? de calculo)/;
const LEFT_OUT_ROWS =
  /^(?:raridade|nivel de desafio|nd\b|exp\b|experiencia|drops?\b)/;
const METADATA =
  /^(?:versao|direcao|escopo|co-desenvolvimento|implementacao|autor|data)\b[^:]*:/;

/** Keys of the summon that hold our words or translated values. */
const NOT_TEXT = new Set(
  (
    'id slug classSlug archetypeSlug section actor kind status per type ' +
    'resource formula amount max attribute formIds stats walk fly swim climb burrow'
  ).split(' ')
);

const stringsOf = (value: unknown, key = ''): string[] => {
  if (NOT_TEXT.has(key)) return [];
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap((v) => stringsOf(v, key));
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([k, v]) => stringsOf(v, k));
  }
  return [];
};

const FORMULA_WORDS =
  /\b(?:mod|modificador|valor|bonus|proficiencia|nivel|atual|invocador|criatura|invocacao|minimo|maximo|forca|destreza|constituicao|inteligencia|sabedoria|carisma|for|des|con|int|sab|car|do|da|de|e)\b/g;
const NUMBERS = /[\d+\-*×÷−/().;,:]/g;

/**
 * The short list of values that become numbers, enums or formulas, by the
 * label of the row: what each pattern takes is translated, the rest is text.
 */
const TRANSLATED: [RegExp, RegExp][] = [
  [
    /^ativacao$/,
    /acao (?:padrao|bonus|completa)|reacao|passiva|ativacao condicional|\((?:do )?invocador\)|\((?:da )?criatura\)|\bou\b/g,
  ],
  [/^custo/, /^\d+ (?:mp|pc|pm)(?: do invocador)?/],
  [
    /^limite/,
    /^\d+ ?(?:(?:\/|vez(?:es)? por |usos? por |utilizacao por )(?:(?:turno proprio|turno|rodada|combate|cena)(?: do invocador)?)?)?/,
  ],
  [/^duracao/, /^\d+ (?:rodadas?|minutos?|horas?)\b/],
  [/^(?:alcance de|distancia)/, /^\d+ m$/],
  [/^(?:deslocamento)/, /^(?:ate )?\d+ m\b/],
  [/^sentidos/, /visao no escuro:? \d+ ?m?/],
  [/^proficiencia/, /^bonus de proficiencia do invocador$/],
  [/^dado de vida/, /^nao utiliza(?: dado de vida)?$/],
  [/^categoria/, /^invocacao$/],
  [/^reducao de dano/, /,? em valor fixo\.?$/],
];

const FORMULA_ROWS =
  /^(?:pv|pontos de vida|ca\b|classe de armadura|salvaguardas|pericias|reducao de dano|dano|cura|bonus de ca|deslocamento|(?:forca|destreza|constituicao|inteligencia|sabedoria|carisma)\b)/;

interface IChunk {
  label: string;
  text: string;
}

/** Cells and paragraphs, read apart from the parser under test. */
function chunksOf(markdown: string): IChunk[] {
  const lines = markdown
    .normalize('NFC')
    .replace(/^\uFEFF/, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .split(/\r?\n/);
  const out: IChunk[] = [];
  const stack: { level: number; key: string }[] = [];
  let paragraph: string[] = [];
  let tables = 0;
  let inTable = false;
  const skipped = () => stack.some((h) => LEFT_OUT.test(h.key));
  const flush = () => {
    const text = paragraph.join(' ').trim();
    paragraph = [];
    if (!text || skipped()) return;
    const folded = norm(text.replace(/^>+\s*/, ''));
    if (folded.startsWith('nota administrativa')) return;
    if (!tables && METADATA.test(folded)) return;
    if (folded.startsWith('exemplo de calculo')) return;
    out.push({ label: '', text });
  };
  const isAlign = (line = '') => /^\|[\s|:-]+\|?$/.test(line.trim());

  lines.forEach((raw, i) => {
    const line = raw.trim();
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (!line.startsWith('|')) inTable = false;
    if (heading) {
      flush();
      const level = heading[1].length;
      while (stack.length && stack.at(-1)!.level >= level) stack.pop();
      const key = norm(heading[2])
        .replace(/^[\d.)]+\s+/, '')
        .replace(/^[a-z0-9]+(?:-[a-z0-9]+)+\s*[—–:|-]\s*/, '');
      stack.push({ level, key });
    } else if (line.startsWith('|')) {
      flush();
      if (!inTable) tables += 1;
      inTable = true;
      if (skipped() || isAlign(line) || isAlign(lines[i + 1])) return;
      const [label = '', ...cells] = line
        .replace(/^\||\|$/g, '')
        .split(/(?<!\\)\|/)
        .map((cell) => cell.trim());
      for (const text of cells) out.push({ label: norm(label), text });
      if (cells.every((c) => !c)) out.push({ label: '', text: label });
    } else if (!line || /^(?:-{3,}|\*{3,}|_{3,})$/.test(line)) {
      flush();
    } else if (/^(?:[-+*]|\d+[.)])\s+/.test(line)) {
      flush();
      const item = line.replace(/^(?:[-+*]|\d+[.)])\s+/, '');
      // A sum with its result is the worked example.
      if (!item.includes('=')) paragraph.push(item);
      else {
        paragraph.push(
          ...item.split(/(?<=[.!?])\s+/).filter((part) => !part.includes('='))
        );
      }
      flush();
    } else paragraph.push(line);
  });
  const last = out.at(-1);
  if (last && /^fim d[aoe] [^:]*$/.test(norm(last.text))) out.pop();
  flush();
  const closing = out.at(-1);
  if (closing && /^fim d[aoe] [^:]*$/.test(norm(closing.text))) out.pop();
  return out;
}

/** The pieces of the document that are nowhere in the result. */
function uncovered(
  markdown: string,
  { summon, warnings }: ReturnType<typeof read>
): string[] {
  // Each find is spent, so one copy does not answer for two.
  const pool = [...stringsOf(summon), ...warnings.map((w) => w.text ?? '')]
    .flatMap((text) => text.split('\n'))
    .map(norm);
  /** A whole field first, so a short piece does not bite into another. */
  const exact = (piece: string) => {
    const at = pool.indexOf(piece);
    if (at !== -1) pool.splice(at, 1);
    return at !== -1;
  };
  const spend = (piece: string) => {
    if (exact(piece)) return true;
    for (const [i, text] of pool.entries()) {
      const at = text.indexOf(piece);
      if (at === -1) continue;
      pool[i] = `${text.slice(0, at)}\u0001${text.slice(at + piece.length)}`;
      return true;
    }
    return false;
  };
  const names = [summon.origin?.className, summon.name]
    .filter((n): n is string => !!n)
    .map(norm);
  const trim = (text: string) =>
    text.replace(/^[\s.,;:|()+–—-]+|[\s.,;:|(–—-]+$/g, '');

  const found: string[] = [];
  const chunks = chunksOf(markdown).sort(
    (a, b) => b.text.length - a.text.length
  );
  const rest = chunks.filter((c) => !exact(norm(c.text)));
  for (const { label, text } of rest) {
    let value = norm(text).replace(
      /^(?:> )?(?:resumo|descricao completa|descricao|origem) ?: ?/,
      ''
    );
    if (!value || /^[-–—]+$/.test(value) || LEFT_OUT_ROWS.test(label)) continue;
    if (
      /^(?:nenhum|nenhuma|nao aplicavel|nao se aplica|ainda nao fornecida)\.?$/.test(
        value
      )
    ) {
      continue;
    }
    if (spend(value)) continue;
    // Translated whole values.
    if (/^\d+[º°]?$|^[+−-]?\d+$/.test(value)) continue;
    if (/^a definir\.?$/.test(value)) continue;
    if (
      label === 'nivel de desbloqueio' &&
      names.some((n) => value.endsWith(`da classe ${n}`))
    ) {
      continue;
    }
    if (
      /^nivel (?:de )?vinculo/.test(label) &&
      names.some((n) =>
        new RegExp(
          `^nivel atual d[oa] ${n}(?: que possui o (?:pacto|laco|vinculo))?$`
        ).test(value)
      )
    ) {
      continue;
    }
    for (const [row, taken] of TRANSLATED) {
      if (row.test(label)) value = value.replace(taken, ';');
    }
    const pieces = value.split(
      label ? /[;,]|\.(?=\s|$)| \| |[()]/ : /(?<=[.!?]) /
    );
    for (const piece of pieces.map(trim)) {
      if (!piece || /^(?:e|ou)$/.test(piece) || spend(piece)) continue;
      if (FORMULA_ROWS.test(label)) {
        const rest = trim(
          names
            .reduce((left, n) => left.split(n).join(' '), piece)
            .replace(FORMULA_WORDS, ' ')
            .replace(NUMBERS, ' ')
            .replace(/\s+/g, ' ')
            .trim()
        );
        if (!rest || spend(rest)) continue;
      }
      found.push(`${label || 'texto'}: ${piece}`);
    }
  }
  return found;
}

const covered = (text: string) => {
  const result = read(text);
  assert.deepEqual(uncovered(text, result), []);
  return result;
};

/** A row added under the row of `label` (the first one). */
const after = (text: string, label: string, ...rows: string[]) => {
  const at = text.indexOf(`| ${label} |`);
  assert.ok(at >= 0, label);
  const end = text.indexOf('\n', at) + 1;
  return `${text.slice(0, end)}${rows.join('\n')}\n${text.slice(end)}`;
};
const swap = (text: string, from: string, to: string) => {
  assert.ok(text.includes(from), from);
  return text.replace(from, () => to);
};
const textsOf = (result: ReturnType<typeof read>) =>
  result.warnings.map((w) => w.text ?? '').join('\n');
const has = (result: ReturnType<typeof read>, ...pieces: string[]) => {
  const all = textsOf(result);
  for (const piece of pieces) assert.ok(all.includes(piece), piece);
};

test('cobertura: a amostra, como está no arquivo e sem o enchimento', () => {
  covered(SAMPLE);
  covered(FORMATTED);
});

test('cobertura: o teste acusa um trecho que sumiu', () => {
  const result = read(SAMPLE);
  delete result.summon.forms[0].sheet.languages;
  assert.deepEqual(uncovered(SAMPLE, result), ['idiomas: nao fala']);
});

test('negação seguida de regra é avisada; a negação sozinha não', () => {
  let text = swap(SAMPLE, '| 2 MP |', '| Nenhum MP, mas consome a Reação |');
  text = swap(
    text,
    '| Resistências | Cortante, Perfurante |',
    '| Resistências | Nenhuma fixa; ganha uma na lua cheia |'
  );
  text = after(
    text,
    'Iniciativa',
    '| Ataques | Não aplicável, salvo sob a chuva |',
    '| Magias próprias | Ainda não: depende de um rito |',
    '| Imunidades variadas | Nenhuma. |'
  );
  const result = covered(text);
  has(
    result,
    'Custo: Nenhum MP, mas consome a Reação',
    'Resistências: Nenhuma fixa; ganha uma na lua cheia',
    'Ataques: Não aplicável, salvo sob a chuva',
    'Magias próprias: Ainda não: depende de um rito'
  );
  assert.ok(!textsOf(result).includes('Imunidades variadas'));
  assert.equal(result.summon.powers[0].costs, undefined);
  assert.equal(result.summon.forms[0].sheet.defenses, undefined);
});

test('"fim de …" só é descartado como marca final do documento', () => {
  const text = swap(
    SAMPLE,
    '# 5. Progressão',
    '## 2. Fim da manifestação\n\n| Gatilho | Efeito |\n|---|---|\n| Alvorada | o guarda murcha |\n\nFim do efeito: o alvo cai no chão.\n\nFim da ficha é o que ele teme.\n\n# 5. Progressão'
  );
  has(
    covered(text),
    'o guarda murcha',
    'Fim do efeito: o alvo cai no chão.',
    'Fim da ficha é o que ele teme.'
  );
  assert.ok(!textsOf(read(SAMPLE)).includes('Fim da amostra'));
});

test('a ativação diz o que sobrou depois de ";" e nos parênteses', () => {
  for (const cell of [
    'Ação Bônus (criatura); apenas fora de combate',
    'Ação Bônus (invocador, uma vez por descanso)',
    'Ação Bônus (invocador) (só na chuva)',
    'Condicional integrada ao acerto',
    'Ação Bônus (invocador ou criatura)',
  ]) {
    const result = covered(
      swap(SAMPLE, '| Ação Bônus (invocador) |', `| ${cell} |`)
    );
    has(result, `Ativação: ${cell}`);
    assert.ok(result.summon.powers[0].activations, cell);
  }
  const both = read(
    swap(SAMPLE, 'Ação Bônus (invocador)', 'Ação Bônus (invocador ou criatura)')
  );
  assert.equal(both.summon.powers[0].actor, 'none');
  has(
    read(swap(SAMPLE, 'Ação Completa (invocador)', 'Ação Completa (criatura)')),
    'Ativação: Ação Completa (criatura)'
  );
});

test('colunas a mais e estado do marco são avisados', () => {
  let text = swap(
    SAMPLE,
    '| Força (FOR) | 16 | +3 |',
    '| Força (FOR) | 16 | +3 | dobra contra mortos-vivos |'
  );
  text = swap(
    text,
    '| Destreza (DES) | 8 | -1 |',
    '| Destreza (DES) | 8 | -1 na lama |'
  );
  text = swap(
    text,
    '| 9 | Floração | A definir |',
    '| 9 antes da poda | Floração | Ganha voo de 9 m | +2 CA |'
  );
  text = swap(
    text,
    '| Título | Sentinela de Musgo |',
    '| Título | Sentinela de Musgo | apelido: Fofo |'
  );
  text = swap(
    text,
    '| Alvo | 1 criatura inimiga |',
    '| Alvo | 1 rã | ou duas |'
  );
  text = swap(
    text,
    '| Idiomas | Não fala |',
    '| Idiomas | Não fala | assobia |'
  );
  const result = covered(text);
  has(
    result,
    'dobra contra mortos-vivos',
    '-1 na lama',
    'Ganha voo de 9 m',
    '+2 CA',
    'Nível 5: Completa',
    'antes da poda',
    'apelido: Fofo',
    'ou duas',
    'assobia'
  );
  assert.equal(result.summon.title, 'Sentinela de Musgo');
});

test('o aviso não corta texto', () => {
  const rows = Array.from(
    { length: 80 },
    (_, i) => `| Dom ${i} | brilho ${i} |`
  );
  const long = `Canto ${'muito '.repeat(600)}longo.`;
  const text = swap(
    after(SAMPLE, 'Idiomas', ...rows),
    '- Adubo não cura o guarda.',
    `- ${long}`
  );
  const result = covered(text);
  has(result, 'Dom 79: brilho 79', long);
  const many = Array.from(
    { length: 200 },
    (_, i) => `# Boato ${i}\n\nHistória ${i}.\n`
  ).join('\n');
  has(read(`${SAMPLE}\n${many}`), 'História 199.');
});

test('_itálico_ e __negrito__ valem como asteriscos', () => {
  const starredText = read(SAMPLE).summon;
  const text = SAMPLE.replace(/\*\*([^*\n]+)\*\*/g, '__$1__').replace(
    /(?<!\*)\*([^*\n]+)\*(?!\*)/g,
    '_$1_'
  );
  assert.ok(text.includes('_raízes_') && text.includes('__Resumo:__'));
  assert.deepEqual(read(text).summon, starredText);
  const kept = read(
    swap(SAMPLE, 'Seu corpo', 'Usa mod_sab_invocador e a_b_c. Seu corpo')
  );
  assert.ok(kept.summon.description?.includes('mod_sab_invocador e a_b_c.'));
});

test('acentos decompostos (NFD) são lidos como os compostos', () => {
  assert.deepEqual(read(SAMPLE.normalize('NFD')), read(SAMPLE));
});

test('atualizar não troca quem age nem a seção que o documento não diz', () => {
  const current = registered();
  const staff = { actor: 'summon', section: 'reaction' } as const;
  const moss = read(SAMPLE).summon.powers[2];
  current.powers = [
    { ...moss, ...staff, id: 'p-musgo' },
    { ...read(SAMPLE).summon.powers[0], ...staff, id: 'p-enredar' },
  ];
  const doc = read(swap(SAMPLE, 'Ação Bônus (invocador)', 'Ação Bônus')).summon;
  const { summon } = mergeSummonDoc(doc, current);
  const by = (id: string) => summon.powers.find((p) => p.id === id)!;
  assert.deepEqual(
    [by('p-musgo').actor, by('p-musgo').section],
    ['summon', 'reaction']
  );
  // The command is named by the ability; who acts is not said.
  assert.deepEqual(
    [by('p-enredar').actor, by('p-enredar').section],
    ['summon', 'command']
  );
});

test('linha repetida avisa e não troca a primeira', () => {
  let text = after(SAMPLE, 'Duração', '| Duração | até o sol raiar |');
  text = after(text, 'Título', '| Título | Outro título |');
  text = after(text, 'CA da forma inicial', '| CA com casca | 18 |');
  text = after(text, 'Alvo', '| Alvo | também uma pedra |');
  text = after(text, 'Ativação', '| Ativação | Reação |');
  text = after(text, 'Força (FOR)', '| Força (FOR) | 3 | -4 |');
  text = after(text, 'Idiomas', '| PV temporários | 5 |');
  const result = covered(text);
  has(
    result,
    'Duração: até o sol raiar',
    'Título: Outro título',
    'CA com casca: 18',
    'Alvo: também uma pedra',
    'Ativação: Reação',
    'PV temporários: 5'
  );
  assert.equal(result.summon.summoning?.duration?.formula, '10');
  assert.equal(result.summon.title, 'Sentinela de Musgo');
  assert.equal(result.summon.forms[0].sheet.stats?.str, '16');
  assert.equal(
    result.summon.forms[0].sheet.hp?.formula,
    'max(2; 6 * nivel + mod_con_invocador)'
  );
});

test('"Escopo:" só é metadado antes da identidade', () => {
  const text = swap(
    SAMPLE,
    'As raízes surgem sob o alvo.',
    'Escopo: só funciona em terra firme.'
  );
  const result = covered(text);
  assert.ok(
    result.summon.powers[0].description?.includes(
      'Escopo: só funciona em terra firme.'
    )
  );
});

test('outros descartes: rótulo longo, regra com número, comentário aberto', () => {
  let text = swap(
    SAMPLE,
    '**Descrição completa:** Placas',
    '**Descrição completa, só de noite:** Placas'
  );
  text = swap(
    text,
    '- A CA do Vorlim nunca soma armadura.',
    '- A CA do Vorlim nunca soma armadura.\n- O guarda nunca passa de 40 PV.'
  );
  text = swap(
    text,
    'Nível atual do Druida que possui o laço',
    'Nível atual do Druida, e 2 a mais no bosque'
  );
  text = swap(
    text,
    '| Deslocamento de escalada | 2 m |',
    '| Deslocamento de escalada | 2 m, só em pedra |'
  );
  text = swap(text, '| Alcance | Até 9 m', '| Alcance do laço | Até 9 m');
  const result = covered(text);
  has(result, 'O guarda nunca passa de 40 PV.', 'e 2 a mais no bosque');
  assert.equal(
    result.summon.forms[0].sheet.speed?.note,
    'por turno; Deslocamento de escalada: só em pedra'
  );
  has(read(`${SAMPLE}\n<!-- sobrou\n\nsegredo`), 'linha');
  has(
    read(swap(SAMPLE, 'Seu corpo', '[Seu](http://exemplo.test/a) corpo')),
    'http://exemplo.test/a'
  );
});

// The sheet of the narrator stays out of the repository.
const REAL = existsSync('novas-classes')
  ? readdirSync('novas-classes').find((f) => /_Invocacao_.*\.md$/.test(f))
  : undefined;

if (REAL) {
  test('a ficha real: valida, tem formas e habilidades, cobre tudo', () => {
    const { summon } = covered(readFileSync(`novas-classes/${REAL}`, 'utf8'));
    valid(summon);
    assert.equal(summon.status, 'draft');
    assert.ok(summon.forms.length && summon.powers.length);
    assert.ok(summon.summoning && summon.levels.length);
  });
} else {
  console.log('  --  sem ficha em novas-classes/: caso pulado');
}

if (failed) process.exit(1);
