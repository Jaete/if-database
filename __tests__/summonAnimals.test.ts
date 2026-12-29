/** Animais e Companheiros: árvore, precedência, Bestiário e ocultação. */
import assert from 'node:assert/strict';
import {
  addForm,
  inheritedBy,
  moveForm,
  removeForm,
  toDraft,
  undoRemoval,
} from '../components/SummonEditForm/draft';
import { redactSummon } from '../db/summons/redact';
import type { ISummon, ISummonView } from '../db/summons/summon';
import { resolveFormula } from '../lib/summon/formula';
import { fromMonster } from '../lib/summon/fromMonster';
import {
  effectiveForm,
  resolveSummon,
  speciesFor,
} from '../lib/summon/resolve';
import { hiddenFormIds, visibleFormId } from '../lib/summon/tree';
import { validateSummon } from '../lib/summon/validate';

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

// Invented data only: this repository is public.
const animal: ISummon = {
  slug: 'bicho-de-teste',
  name: 'Bicho de Teste',
  status: 'published',
  categories: ['summon', 'animal'],
  habitat: 'Campos',
  diet: { type: 'Herbívoro', accepted: [{ name: 'Capim' }] },
  forms: [
    {
      id: 'filhote',
      name: 'Filhote',
      stage: 'baby',
      sheet: {
        size: 'Pequeno',
        stats: { str: '6', dex: '12' },
        hp: { formula: '8' },
      },
    },
    { id: 'jovem', name: 'Jovem', stage: 'adolescent', sheet: {} },
    {
      id: 'ramo',
      name: 'Ramo',
      variant: 'mutation',
      parentId: 'filhote',
      sheet: { hp: { formula: '30' } },
    },
    {
      id: 'adulto',
      name: 'Adulto',
      stage: 'adult',
      sheet: { stats: { str: '14' } },
    },
  ],
  powers: [
    {
      id: 'coice',
      name: 'Coice',
      section: 'action',
      actor: 'summon',
      uses: ['animal'],
    },
  ],
  drops: [{ id: 'couro', name: 'Couro', formIds: ['adulto'] }],
  products: [{ id: 'leite', name: 'Leite', frequency: 'Diária' }],
  overrides: {
    animal: {
      role: 'Montaria',
      forms: { jovem: { sheet: { stats: { dex: '16' } } } },
    },
  },
  levels: [],
};

const monster = fromMonster({
  slug: 'monstro-de-teste',
  name: 'Monstro de Teste',
  size: 'Grande',
  description: 'Descrição do Bestiário',
  combat: {
    hp: { value: 45, formula: '6d8 + 18' },
    ac: { formula: '15 (couro)' },
    speed: { walk: 12, swim: 6 },
  },
  stats: { str: 18, con: 15 },
  proficiencies: {
    savingThrows: [
      { attribute: 'Força', value: 6 },
      { attribute: 'Sorte', value: 2 },
    ],
    skills: [{ name: 'Atletismo' }],
  },
  defenses: { resistances: [], vulnerabilities: ['fogo'] },
  senses: { darkvision: 18 },
  languages: [],
  actions: [{ name: 'Mordida', description: 'Morde.' }],
  dice: '1d6',
  drops: [{ item: 'Presa', range: '1~2' }],
});

test('o monstro vira ficha sem inventar valor', () => {
  assert.deepEqual(monster.sheet, {
    size: 'Grande',
    stats: { str: '18', con: '15' },
    hp: { formula: '45', note: '6d8 + 18' },
    speed: { walk: '12', swim: '6' },
    savingThrows: [{ attribute: 'str', formula: '6' }],
    defenses: { vulnerabilities: ['fogo'] },
    senses: { darkvision: 18 },
    actions: [{ name: 'Mordida', description: 'Morde.' }],
  });
  assert.deepEqual(monster.drops, [
    { id: 'monstro-1', name: 'Presa', chance: '1~2 em 1d6' },
  ]);
});

test('sem parentId a origem é a linha principal; com ele, a apontada', () => {
  assert.equal(effectiveForm(animal, 'ramo')?.sheet.size, 'Pequeno');
  assert.deepEqual(effectiveForm(animal, 'adulto')?.sheet, {
    size: 'Pequeno',
    stats: { str: '14' },
    hp: { formula: '8' },
  });
});

test('a sobrescrita é por campo, e só no uso dela', () => {
  assert.deepEqual(effectiveForm(animal, 'jovem', 'animal')?.sheet.stats, {
    str: '6',
    dex: '16',
  });
  assert.equal(effectiveForm(animal, 'jovem')?.sheet.stats?.dex, '12');
  assert.equal(effectiveForm(animal, 'filhote', 'summon')?.powers.length, 0);
  assert.equal(effectiveForm(animal, 'filhote', 'animal')?.powers.length, 1);
  assert.equal(speciesFor(animal, 'animal').role, 'Montaria');
  assert.equal(speciesFor(animal, 'summon').role, undefined);
});

test('sobrescrita > forma > Bestiário > origem, campo a campo', () => {
  const linked = structuredClone(animal) as ISummonView;
  linked.forms[1].monster = { id: 'a'.repeat(24), useSheet: true };
  linked.forms[1].sheet = { stats: { dex: '9' } };
  linked.monsters = { jovem: monster };
  const own = effectiveForm(linked, 'jovem')!;
  assert.deepEqual(own.sheet.stats, { str: '18', dex: '9', con: '15' });
  assert.equal(own.sheet.hp?.formula, '45');
  assert.equal(own.sheet.size, 'Grande');
  assert.equal(own.description, 'Descrição do Bestiário');
  assert.equal(own.drops?.[0].name, 'Presa');
  assert.equal(
    effectiveForm(linked, 'jovem', 'animal')?.sheet.stats?.dex,
    '16'
  );
  // Without `useSheet` it is only a reference.
  linked.forms[1].monster = { id: 'a'.repeat(24) };
  assert.equal(effectiveForm(linked, 'jovem')?.sheet.size, 'Pequeno');
});

test('como animal, os números são do responsável', () => {
  const species = structuredClone(animal);
  species.forms[0].sheet.hp = { formula: '2 + mod_con_responsavel' };
  const read = resolveSummon(species, 'filhote', undefined, 'animal');
  assert.equal(read?.hp?.value.text, '2 + mod. CON do responsável');
  assert.equal(
    resolveSummon(species, 'filhote')?.hp?.value.text,
    '2 + mod. CON do invocador'
  );
  const number = resolveFormula('mod_con_responsavel', {
    invoker: { mods: { con: 3 }, scores: {} },
  });
  assert.equal(number.state === 'number' && number.value, 3);
});

test('a porta aceita os campos novos sem perder nada', () => {
  const sent = validateSummon(structuredClone(animal));
  assert.deepEqual(sent.ok ? [] : sent.errors, []);
  assert.deepEqual(sent.ok && sent.summon, animal);
});

test('a porta cobra a origem antes e a primeira forma visível', () => {
  const species = structuredClone(animal);
  species.forms[2].parentId = 'adulto';
  species.forms[0].hidden = true;
  species.drops![0].formIds = ['nenhuma'];
  species.overrides!.animal!.forms = { nada: { description: 'x' } };
  const result = validateSummon(species);
  assert.deepEqual(result.ok ? [] : result.errors.map((e) => e.path).sort(), [
    'drops[0].formIds[0]',
    'forms[0].hidden',
    'forms[2].parentId',
    'overrides.animal.forms.nada',
  ]);
});

test('nada de forma oculta sai para quem não é staff', () => {
  let n = 0;
  const secrets: string[] = [];
  const secret = () => {
    const word = `segredo${String(++n).padStart(3, '0')}x`;
    secrets.push(word);
    return word;
  };
  const sheet = () => ({
    size: secret(),
    area: secret(),
    hp: { formula: secret(), note: secret() },
    languages: [secret()],
    traits: [{ name: secret(), description: secret() }],
  });
  const image = () => `https://exemplo.test/${secret()}.png`;
  const hiddenForm = (id: string) => ({
    id,
    name: secret(),
    image: image(),
    description: secret(),
    evolution: secret(),
    staffNotes: secret(),
    monster: { id: secret(), useSheet: true },
    sheet: sheet(),
    summoning: { turn: secret() },
  });
  const marked = secret();
  const child = secret();
  const record = (formIds: string[]) => ({
    id: secret(),
    name: secret(),
    formIds,
  });
  const species = structuredClone(animal) as ISummonView;
  species.forms[0].staffNotes = secret();
  const branch = {
    ...hiddenForm(marked),
    parentId: 'filhote',
    hidden: true,
  };
  // Not marked: hidden for coming from a hidden one.
  const descendant = { ...hiddenForm(child), parentId: marked };
  species.forms.push(branch, descendant);
  species.powers.push(
    { ...record([marked, child]), section: 'trait', actor: 'none' },
    {
      id: 'misto',
      name: 'Misto',
      section: 'trait',
      actor: 'none',
      formIds: ['filhote', marked, child],
    }
  );
  species.drops!.push(record([child]));
  species.products!.push({ ...record([marked]), chance: secret() });
  species.overrides!.animal!.forms![marked] = { description: secret() };
  species.overrides!.summon = {
    forms: { [child]: { image: image(), sheet: sheet() } },
  };
  species.monsters = {
    [child]: fromMonster({ slug: secret(), name: secret() }),
  };
  species.levels = [
    { level: 2, title: `Vira ${branch.name}`, acquiredPerks: [] },
    {
      level: 3,
      acquiredPerks: [
        { type: 'habilidade', name: `Forma ${descendant.name}.` },
      ],
    },
    { level: 4, title: 'Livre', acquiredPerks: [] },
  ];
  species.formUsage = { [marked]: 1 };
  species.updatedAt = new Date();

  const before = structuredClone(species);
  const seen = redactSummon(species, false)!;
  const json = JSON.stringify(seen);
  for (const word of secrets) assert.ok(!json.includes(word), word);
  assert.ok(!/staffNotes|formUsage|updatedAt|"hidden"/.test(json));
  assert.deepEqual(
    seen.forms.map((f) => f.id),
    ['filhote', 'jovem', 'ramo', 'adulto']
  );
  assert.deepEqual(seen.powers.find((p) => p.id === 'misto')?.formIds, [
    'filhote',
  ]);
  assert.deepEqual(
    seen.levels.map((l) => l.level),
    [4]
  );
  assert.deepEqual(species, before);
  assert.equal(redactSummon(species, true), species);
  assert.equal(visibleFormId(species.forms, child), 'filhote');
  assert.equal(visibleFormId(species.forms, 'adulto'), 'adulto');
});

test('o formulário atual salva sem perder os campos novos', () => {
  const served = {
    ...structuredClone(animal),
    _id: 'abc',
    monsters: {},
  } as ISummonView;
  const sent = validateSummon(toDraft(served));
  assert.deepEqual(sent.ok && sent.summon, animal);
});

test('forma nova segue a linha principal ou o ramo pedido', () => {
  const main = addForm(animal, 'nova');
  assert.equal(main.drops![0].formIds!.includes('nova'), true);
  assert.deepEqual(effectiveForm(main, 'nova')?.sheet, {
    ...effectiveForm(animal, 'adulto')?.sheet,
  });
  const branch = addForm(animal, 'nova', 'ramo');
  assert.equal(effectiveForm(branch, 'nova')?.sheet.hp?.formula, '30');
  assert.equal(inheritedBy(branch, 4).sheet.hp?.formula, '30');
  assert.equal(inheritedBy(animal, 2).sheet.hp?.formula, '8');
});

test('não remove forma com ramos nem a põe depois deles', () => {
  const draft = structuredClone(animal);
  draft.forms = [draft.forms[0], draft.forms[2], draft.forms[1]];
  assert.equal(removeForm(draft, 0).ok, false);
  const moved = moveForm(draft, 0, 1);
  assert.equal(moved.draft, draft);
  assert.equal(moved.notes.length, 1);
});

test('remover não deixa lista de formas vazia', () => {
  const draft = structuredClone(animal);
  assert.equal(removeForm(draft, 3).ok, false);
});

test('remover e desfazer levam as sobrescritas junto', () => {
  const removed = removeForm(animal, 1);
  assert.ok(removed.ok);
  assert.equal(removed.draft.overrides?.animal?.forms, undefined);
  assert.ok(validateSummon(removed.draft).ok);
  const back = undoRemoval(removed.draft, removed.removal);
  assert.deepEqual(back.draft, animal);
});

test('remover ou reordenar nunca revela uma forma', () => {
  const draft = structuredClone(animal);
  delete draft.drops;
  draft.forms[1].hidden = true;
  draft.forms[1].sheet = { size: 'Enorme' };
  assert.ok(hiddenFormIds(draft.forms).has('adulto'));

  const removed = removeForm(draft, 1);
  assert.ok(removed.ok);
  assert.ok(hiddenFormIds(removed.draft.forms).has('adulto'));
  assert.ok(removed.notes.some((note) => note.includes('oculta')));
  assert.deepEqual(
    undoRemoval(removed.draft, removed.removal).draft.forms,
    draft.forms
  );

  const moved = moveForm(draft, 3, -1).draft;
  const moreMoved = moveForm(moved, 2, -1).draft;
  assert.ok(hiddenFormIds(moreMoved.forms).has('adulto'));
});

test('desfazer não põe um ramo antes da origem', () => {
  const draft: ISummon = {
    ...structuredClone(animal),
    drops: [],
    forms: [
      { id: 'a', name: 'A', sheet: {} },
      { id: 'r', name: 'R', parentId: 'a', sheet: {} },
      { id: 'b', name: 'B', sheet: {} },
    ],
    overrides: {},
  };
  const removed = removeForm(draft, 1);
  assert.ok(removed.ok);
  // The origin moves past the place the branch was taken from.
  const moved = moveForm(removed.draft, 0, 1).draft;
  const back = undoRemoval(moved, removed.removal).draft;
  assert.deepEqual(
    back.forms.map((f) => f.id),
    ['b', 'a', 'r']
  );
});

test('a forma que segue o Bestiário não recebe cópia', () => {
  const draft = structuredClone(animal);
  delete draft.drops;
  draft.forms[3].monster = { id: 'a'.repeat(24), useSheet: true };
  const before = structuredClone(draft.forms[3]);
  const removed = removeForm(draft, 1);
  assert.ok(removed.ok);
  assert.deepEqual(
    removed.draft.forms.find((f) => f.id === 'adulto'),
    before
  );
});

if (failed) process.exit(1);
