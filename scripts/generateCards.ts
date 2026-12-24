// Builds lib/cardGame/cards/generated.ts from the bestiary and the grimoire.
// Reads the database and never writes to it. Deterministic: the same data
// gives the same file. Placeholder balance, until the real rules arrive.
//
//   npm run cards:generate
import 'dotenv/config';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';
import { format, resolveConfig } from 'prettier';
import { getConnectionString } from '../lib/db';
import { isImageUrl } from '../lib/imageUrl';
import { BASE_CARDS } from '../lib/cardGame/cards/base';
import type {
  ICardDef,
  IEffect,
  ITrigger,
  TKeyword,
} from '../lib/cardGame/types';

const OUTPUT = path.join(__dirname, '../lib/cardGame/cards/generated.ts');
const MAX_NAME = 24;
const MAX_FLAVOR = 70;

interface IMonsterRow {
  slug: string;
  name: string;
  description?: string;
  image?: string;
  cr?: string;
  size?: string;
  combat?: {
    ac?: { value?: number };
    hp?: { value?: number };
    speed?: { fly?: number };
  };
  stats?: { str?: number; dex?: number };
}

interface ISpellRow {
  slug: string;
  name: string;
  circle: number;
}

/** FNV-1a: the only source of "variety", so reruns match. */
const hash = (text: string): number => {
  let value = 0x811c9dc5;
  for (const char of text) {
    value ^= char.codePointAt(0)!;
    value = Math.imul(value, 0x01000193);
  }
  return value >>> 0;
};

const roll = (key: string): number => hash(key) % 100;

const kebab = (slug: string) =>
  slug
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** Splits `total` positions into groups with the given shares, in order. */
const ladder = <T>(total: number, shares: [T, number][]): T[] => {
  const result: T[] = [];
  let sum = 0;
  shares.forEach(([value, share]) => {
    sum += share;
    while (result.length < Math.round(sum * total)) result.push(value);
  });
  while (result.length < total) result.push(shares[shares.length - 1][0]);
  return result;
};

// ── Creatures ───────────────────────────────────────────────

const CREATURE_COSTS: [number, number][] = [
  [1, 0.12],
  [2, 0.24],
  [3, 0.23],
  [4, 0.18],
  [5, 0.12],
  [6, 0.08],
  [7, 0.03],
];
/** attack + health before keywords and triggers, indexed by cost. */
const BUDGET = [0, 3, 5, 6, 8, 10, 11, 13];

const crOf = (cr = '0'): number => {
  const [top, bottom] = cr.split(' ')[0].split('/').map(Number);
  return bottom ? top / bottom : top || 0;
};

const powerOrder = (a: IMonsterRow, b: IMonsterRow) =>
  crOf(a.cr) - crOf(b.cr) ||
  (a.combat?.hp?.value ?? 0) - (b.combat?.hp?.value ?? 0) ||
  (a.combat?.ac?.value ?? 0) - (b.combat?.ac?.value ?? 0) ||
  hash(a.slug) - hash(b.slug);

/** 0..1 position of `value` among `all`. */
const percentile = (value: number, all: number[]) =>
  all.length < 2
    ? 0.5
    : (all.filter((v) => v < value).length +
        all.filter((v) => v === value).length / 2) /
      all.length;

const offence = (m: IMonsterRow) =>
  (m.stats?.str ?? 10) + (m.stats?.dex ?? 10) / 2;
const defence = (m: IMonsterRow) =>
  (m.combat?.hp?.value ?? 0) / 10 + (m.combat?.ac?.value ?? 10);

const fliesInTheName = /wyvern|dragao|zangao|abelha|quetzal|vrock|vargouille/;

const keywordsOf = (m: IMonsterRow, cost: number): TKeyword[] => {
  const fly = m.combat?.speed?.fly ?? 0;
  const keywords: TKeyword[] = [];
  const flies = fliesInTheName.test(m.slug)
    ? fly >= 12 && roll(`${m.slug}:fly`) < 75
    : fly >= 15 && roll(`${m.slug}:fly`) < 50;
  if (flies) keywords.push('flying');
  if ((m.stats?.dex ?? 0) >= 18 && roll(`${m.slug}:haste`) < 18) {
    keywords.push('haste');
  } else if (
    (m.combat?.ac?.value ?? 0) >= 18 &&
    roll(`${m.slug}:vigilance`) < 14
  ) {
    keywords.push('vigilance');
  } else if (
    cost >= 4 &&
    /enorme|colossal|imenso|gargantuesco/i.test(m.size ?? '') &&
    roll(`${m.slug}:trample`) < 35
  ) {
    keywords.push('trample');
  }
  return keywords.slice(0, 2);
};

interface ITriggerPick {
  trigger: ITrigger;
  /** Stat points the trigger costs. */
  price: number;
}

const triggerOf = (m: IMonsterRow, cost: number): ITriggerPick | null => {
  if (roll(`${m.slug}:trigger`) >= 22) return null;
  const big = cost >= 5 ? 2 : 1;
  const pick = (
    on: ITrigger['on'],
    effect: IEffect,
    price: number
  ): ITriggerPick => ({ trigger: { on, effects: [effect] }, price });

  const options: ITriggerPick[] = [
    pick('enter', { kind: 'damage', amount: big, target: 'opponent' }, big),
    pick('enter', { kind: 'heal', amount: big + 1, target: 'you' }, 1),
    pick('death', { kind: 'damage', amount: big, target: 'opponent' }, big),
    pick('death', { kind: 'heal', amount: big + 1, target: 'you' }, 1),
    pick('attack', { kind: 'heal', amount: 1, target: 'you' }, 1),
    pick(
      'attack',
      {
        kind: 'buff',
        attack: big,
        health: 0,
        until: 'endOfTurn',
        target: 'self',
      },
      1
    ),
  ];
  if (cost >= 3) {
    options.push(
      pick('enter', { kind: 'draw', amount: 1, target: 'you' }, 2),
      pick('death', { kind: 'draw', amount: 1, target: 'you' }, 1)
    );
  }
  if (/goblin/i.test(m.slug) && cost >= 3) {
    return pick(
      'enter',
      { kind: 'summon', cardId: 'goblin-token', amount: big },
      big * 2
    );
  }
  return options[hash(`${m.slug}:which`) % options.length];
};

const flavorOf = (description?: string): string | undefined => {
  const sentence = description?.trim().match(/^[^.!?\n]+[.!?]/)?.[0];
  return sentence && sentence.length <= MAX_FLAVOR ? sentence : undefined;
};

const buildCreatures = (monsters: IMonsterRow[]): ICardDef[] => {
  const sorted = [...monsters].sort(powerOrder);
  const costs = ladder(sorted.length, CREATURE_COSTS);
  return sorted.map((monster, index) => {
    const cost = costs[index];
    const bucket = sorted.filter((_, i) => costs[i] === cost);
    const lean =
      percentile(offence(monster), bucket.map(offence)) -
      percentile(defence(monster), bucket.map(defence));
    const keywords = keywordsOf(monster, cost);
    const picked = triggerOf(monster, cost);
    const budget = Math.max(
      2,
      BUDGET[cost] - keywords.length - (picked?.price ?? 0)
    );
    const attack = Math.min(
      budget - 1,
      Math.max(1, Math.round(budget * (0.5 + 0.22 * lean)))
    );
    const flavor = flavorOf(monster.description);
    return {
      id: kebab(monster.slug),
      name: monster.name.trim().replace(/\s+/g, ' '),
      type: 'creature',
      cost: { generic: cost },
      attack,
      health: budget - attack,
      ...(keywords.length ? { keywords } : {}),
      ...(picked ? { triggers: [picked.trigger] } : {}),
      art: { monsterSlug: monster.slug, variant: 'image' },
      ...(flavor ? { flavor } : {}),
    };
  });
};

// ── Spells ──────────────────────────────────────────────────

type TFamily = 'damage' | 'buff' | 'heal' | 'draw' | 'destroy' | 'summon';

const damage = (amount: number, target: 'chosenAny' | 'chosenCreature') =>
  ({ kind: 'damage', amount, target }) as const;
const burnFoe = (amount: number) =>
  ({ kind: 'damage', amount, target: 'opponent' }) as const;
const heal = (amount: number) =>
  ({ kind: 'heal', amount, target: 'you' }) as const;
const draw = (amount: number) =>
  ({ kind: 'draw', amount, target: 'you' }) as const;
const destroy = { kind: 'destroy', target: 'chosenCreature' } as const;
const goblins = (amount: number) =>
  ({ kind: 'summon', cardId: 'goblin-token', amount }) as const;
const buff = (
  attack: number,
  health: number,
  keywords: TKeyword[] = [],
  until: 'endOfTurn' | 'permanent' = 'endOfTurn'
): IEffect => ({
  kind: 'buff',
  attack,
  health,
  ...(keywords.length ? { keywords } : {}),
  until,
  target: 'chosenCreature',
});

/** Effects on offer for each family and cost. */
const TEMPLATES: Record<TFamily, Record<number, IEffect[][]>> = {
  damage: {
    1: [[damage(2, 'chosenAny')], [damage(3, 'chosenCreature')], [burnFoe(2)]],
    2: [
      [damage(3, 'chosenCreature')],
      [damage(2, 'chosenAny'), heal(1)],
      [burnFoe(2), heal(2)],
    ],
    3: [
      [damage(3, 'chosenAny')],
      [damage(4, 'chosenCreature'), heal(1)],
      [damage(2, 'chosenAny'), draw(1)],
    ],
    4: [
      [damage(4, 'chosenAny')],
      [damage(6, 'chosenCreature')],
      [burnFoe(4), heal(2)],
    ],
    5: [[damage(5, 'chosenAny')], [damage(5, 'chosenCreature'), draw(1)]],
    6: [[damage(6, 'chosenAny')], [burnFoe(5), heal(5)]],
  },
  buff: {
    1: [
      [buff(2, 0)],
      [buff(0, 3)],
      [buff(1, 1)],
      [buff(1, 0, ['haste'])],
      [buff(1, 0, ['flying'])],
    ],
    2: [
      [buff(3, 1)],
      [buff(1, 1, [], 'permanent')],
      [buff(2, 1, ['flying'])],
      [buff(2, 3)],
    ],
    3: [
      [buff(2, 2, [], 'permanent')],
      [buff(4, 2, ['trample'])],
      [buff(0, 2, ['vigilance'], 'permanent')],
    ],
    4: [
      [buff(3, 3, [], 'permanent')],
      [buff(1, 1, ['flying'], 'permanent'), draw(1)],
    ],
    5: [[buff(4, 4, ['trample'], 'permanent')]],
  },
  heal: {
    1: [[heal(3)]],
    2: [[heal(5)], [heal(2), draw(1)]],
    3: [[heal(7)], [heal(4), draw(1)]],
    4: [[heal(6), draw(2)], [heal(10)]],
  },
  draw: {
    1: [[draw(1)]],
    2: [
      [draw(1), heal(2)],
      [draw(1), burnFoe(1)],
    ],
    3: [[draw(2)], [draw(2), heal(1)]],
    4: [[draw(3)], [draw(2), burnFoe(2)]],
  },
  destroy: {
    4: [[destroy]],
    5: [
      [destroy, draw(1)],
      [destroy, heal(4)],
    ],
    6: [
      [destroy, draw(2)],
      [destroy, burnFoe(3)],
    ],
  },
  summon: {
    2: [[goblins(2)]],
    3: [[goblins(2), heal(3)], [goblins(3)]],
    4: [[goblins(3), draw(1)], [goblins(4)]],
    5: [[goblins(5)]],
  },
};

const FAMILIES: {
  family: TFamily;
  quota: number;
  glyph: string;
  match: RegExp;
  costs: [number, number][];
}[] = [
  // Order matters: a name goes to the first family that matches it.
  {
    family: 'summon',
    quota: 16,
    glyph: '⚑',
    match: /invocar|conjurar|aliado|chamado|chamar|goblin|enxame|animar/i,
    costs: [
      [2, 0.3],
      [3, 0.35],
      [4, 0.2],
      [5, 0.15],
    ],
  },
  {
    family: 'destroy',
    quota: 22,
    glyph: '☁',
    match:
      /morte|banimento|desintegr|petrif|abismo|destino|fim|labirinto|desfazer|ru[ií]na|exaust|decompor|silêncio|julgamento|fenda|desastre/i,
    costs: [
      [4, 0.55],
      [5, 0.3],
      [6, 0.15],
    ],
  },
  {
    family: 'heal',
    quota: 26,
    glyph: '♥',
    match:
      /cur[ae]|vida|heal|regen|restaur|reno|b[êe]n[çc]|repouso|purific|amparo|panaceia|unic[óo]rnio|aliviar|consertar|reparar/i,
    costs: [
      [1, 0.3],
      [2, 0.35],
      [3, 0.2],
      [4, 0.15],
    ],
  },
  {
    family: 'damage',
    quota: 78,
    glyph: 'ᚲ',
    match:
      /fogo|chama|flam|gelo|g[ée]lid|raio|explos|flecha|lan[çc]a|sopro|mordida|golpe|trov|bio|adaga|presa|garra|detonar|fa[ií]sca|tempestade|chuva|ira|pedra|dor|veneno|shuriken|punho|espinho|l[âa]mina|espada|martelo|blizz|boom|sangr/i,
    costs: [
      [1, 0.24],
      [2, 0.3],
      [3, 0.23],
      [4, 0.13],
      [5, 0.06],
      [6, 0.04],
    ],
  },
  {
    family: 'draw',
    quota: 33,
    glyph: '✉',
    match:
      /detectar|conhec|saber|estudo|etude|precog|presci|press[áa]g|ler|vis[ãa]o|mapa|mem[óo]ria|lembran|sentido|diagn|interrog|entrevista|falar|vox|l[íi]nguas|amanuense|folhear|acumen/i,
    costs: [
      [1, 0.1],
      [2, 0.35],
      [3, 0.35],
      [4, 0.2],
    ],
  },
  {
    family: 'buff',
    quota: 62,
    glyph: '⚔',
    match:
      /escudo|armadura|prote|barr|for[çc]a|gra[çc]a|can[çc]|hino|melodia|vigor|veste|manto|arma|passo|virtude|her[óo]|defesa|balada|marcha|impulso|minueto|coragem|sagrad|vento|voo|voar|pele/i,
    costs: [
      [1, 0.28],
      [2, 0.34],
      [3, 0.2],
      [4, 0.12],
      [5, 0.06],
    ],
  },
];

const balancedName = (name: string) =>
  name.split('(').length === name.split(')').length;

const capitalize = (text: string) => text[0].toUpperCase() + text.slice(1);

const buildSpells = (
  rows: ISpellRow[],
  count: number,
  takenNames: string[]
): ICardDef[] => {
  const seen = new Set(takenNames.map((name) => name.toLowerCase()));
  const usable = [...rows]
    .sort((a, b) => hash(a.slug) - hash(b.slug))
    .map((row) => ({
      ...row,
      name: capitalize(row.name.trim().replace(/\s+/g, ' ')),
    }))
    .filter(({ name }) => {
      const key = name.toLowerCase();
      if (name.length > MAX_NAME || !balancedName(name) || seen.has(key))
        return false;
      seen.add(key);
      return true;
    });

  const groups = new Map<TFamily, ISpellRow[]>(
    FAMILIES.map(({ family }) => [family, []])
  );
  const rest: ISpellRow[] = [];
  usable.forEach((row) => {
    const home = FAMILIES.find(({ match }) => match.test(row.name));
    const group = home && groups.get(home.family)!;
    if (group && group.length < home.quota) group.push(row);
    else rest.push(row);
  });
  // Short families are filled with leftovers; only real summons summon.
  let missing =
    count - [...groups.values()].reduce((sum, list) => sum + list.length, 0);
  FAMILIES.filter(({ family }) => family !== 'summon').forEach(
    ({ family, quota }) => {
      const list = groups.get(family)!;
      while (missing > 0 && list.length < quota && rest.length) {
        list.push(rest.shift()!);
        missing--;
      }
    }
  );
  // Whatever is still missing goes to the widest families.
  for (let i = 0; missing > 0; i++, missing--) {
    const row = rest.shift();
    if (!row) throw new Error('Not enough spell names');
    groups.get(i % 2 ? 'buff' : 'damage')!.push(row);
  }

  return FAMILIES.flatMap(({ family, glyph, costs }) => {
    // Higher circles of the grimoire become the expensive cards.
    const list = groups
      .get(family)!
      .sort((a, b) => a.circle - b.circle || hash(a.slug) - hash(b.slug));
    const tiers = ladder(list.length, costs);
    return list.map((row, index): ICardDef => {
      const cost = tiers[index];
      const options = TEMPLATES[family][cost];
      return {
        id: `magia-${kebab(row.slug)}`,
        name: row.name,
        type: 'spell',
        cost: { generic: cost },
        art: { glyph },
        onCast: options[index % options.length],
      };
    });
  });
};

// ── Main ────────────────────────────────────────────────────

const main = async () => {
  const uri = getConnectionString();
  if (!uri) throw new Error('MONGODB_URI is not set');
  await mongoose.connect(uri, { autoIndex: false, autoCreate: false });
  const db = mongoose.connection.db!;
  const monsters = await db
    .collection<IMonsterRow>('monsters')
    .find(
      {},
      {
        projection: {
          _id: 0,
          slug: 1,
          name: 1,
          description: 1,
          image: 1,
          cr: 1,
          size: 1,
          combat: 1,
          stats: 1,
        },
      }
    )
    .toArray();
  const spells = await db
    .collection<ISpellRow>('spells')
    .find({}, { projection: { _id: 0, slug: 1, name: 1, circle: 1 } })
    .toArray();
  await mongoose.disconnect();

  // The hand-written cards already cover their monsters and names.
  const handWritten = BASE_CARDS.filter((card) => !card.token);
  const usedSlugs = new Set(
    handWritten.flatMap((card) =>
      card.art && 'monsterSlug' in card.art ? [card.art.monsterSlug] : []
    )
  );
  const withImage = monsters.filter((m) => m.image && isImageUrl(m.image));
  const creatures = buildCreatures(
    withImage.filter((m) => !usedSlugs.has(m.slug))
  );
  const count = (type: ICardDef['type']) =>
    handWritten.filter((card) => card.type === type).length;
  const spellCards = buildSpells(
    spells,
    creatures.length + count('creature') - count('spell'),
    [...BASE_CARDS, ...creatures].map((card) => card.name)
  );

  const source = [
    '// GENERATED by scripts/generateCards.ts (npm run cards:generate).',
    '// Do not edit by hand: change the script and run it again.',
    "import type { ICardDef } from '../types';",
    '',
    'export const GENERATED_CARDS: ICardDef[] =',
    `${JSON.stringify([...creatures, ...spellCards])};`,
    '',
  ].join('\n');
  const config = await resolveConfig(OUTPUT);
  await writeFile(
    OUTPUT,
    await format(source, { ...config, parser: 'typescript' })
  );

  console.log(
    `${monsters.length} monsters, ${monsters.length - withImage.length} skipped without image`
  );
  console.log(
    `generated ${creatures.length} creatures and ${spellCards.length} spells`
  );
};

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
