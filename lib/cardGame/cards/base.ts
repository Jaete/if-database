import type { ICardDef, TKeyword } from '../types';

// Hand-written placeholder cards. The rest of the pool is generated.

const creature = (
  id: string,
  name: string,
  cost: number,
  attack: number,
  health: number,
  monsterSlug: string,
  flavor: string,
  extra: {
    keywords?: TKeyword[];
    triggers?: ICardDef['triggers'];
  } = {}
): ICardDef => ({
  id,
  name,
  type: 'creature',
  cost: { generic: cost },
  attack,
  health,
  art: { monsterSlug, variant: 'image' },
  flavor,
  ...extra,
});

const spell = (
  id: string,
  name: string,
  cost: number,
  glyph: string,
  flavor: string,
  onCast: NonNullable<ICardDef['onCast']>
): ICardDef => ({
  id,
  name,
  type: 'spell',
  cost: { generic: cost },
  art: { glyph },
  flavor,
  onCast,
});

export const BASE_CARDS: ICardDef[] = [
  {
    id: 'veio-de-mana',
    name: 'Veio de Mana',
    type: 'resource',
    cost: {},
    art: { glyph: '✦' },
    flavor: 'A terra pulsa, e quem sabe ouvir bebe dela.',
  },
  creature(
    'esqueleto',
    'Esqueleto',
    1,
    1,
    1,
    'esqueleto',
    'Nem a morte o convenceu a parar.',
    {
      triggers: [
        {
          on: 'death',
          effects: [{ kind: 'damage', amount: 1, target: 'opponent' }],
        },
      ],
    }
  ),
  creature(
    'caranguejo-cascalho',
    'Caranguejo Cascalho',
    2,
    1,
    4,
    'caranguejo-cascalho',
    'Parece uma pedra até beliscar.'
  ),
  creature(
    'zangao-soldado',
    'Zangão Soldado',
    2,
    2,
    1,
    'zangao-soldado',
    'O zumbido chega antes do ferrão.',
    { keywords: ['flying'] }
  ),
  creature(
    'salamancer',
    'Salamancer',
    2,
    2,
    2,
    'salamancerFogo',
    'Corre mais rápido que o próprio incêndio.',
    { keywords: ['haste'] }
  ),
  creature(
    'espirito-trapaceiro',
    'Espírito Trapaceiro',
    3,
    2,
    2,
    'espirito-trapaceiro',
    'Sussurra segredos que não são dele.',
    {
      triggers: [
        {
          on: 'enter',
          effects: [{ kind: 'draw', amount: 1, target: 'you' }],
        },
      ],
    }
  ),
  creature(
    'goblin-carniceiro',
    'Goblin Carniceiro',
    3,
    3,
    3,
    'goblinCarniceiro',
    'Afia a faca enquanto sorri.'
  ),
  creature(
    'lobo-miragem',
    'Lobo-miragem',
    4,
    4,
    3,
    'lobo-miragem',
    'Quando você o vê, ele já está atrás.',
    { keywords: ['haste'] }
  ),
  creature(
    'draugr',
    'Draugr',
    4,
    3,
    5,
    'draugr',
    'Guarda o túmulo sem nunca dormir.',
    { keywords: ['vigilance'] }
  ),
  creature(
    'lorde-goblin',
    'Lorde Goblin',
    5,
    4,
    4,
    'lordeGoblin',
    'Nunca chega sozinho.',
    {
      triggers: [
        {
          on: 'enter',
          effects: [{ kind: 'summon', cardId: 'goblin-token', amount: 2 }],
        },
      ],
    }
  ),
  creature(
    'colosso-de-pedra',
    'Colosso de Pedra',
    6,
    6,
    6,
    'colossoDePedra',
    'A montanha decidiu andar.',
    { keywords: ['trample'] }
  ),
  creature(
    'wyvern-executor',
    'Wyvern Executor',
    6,
    5,
    4,
    'wyvern-executor',
    'A sentença desce do céu.',
    { keywords: ['flying'] }
  ),
  {
    id: 'goblin-token',
    name: 'Goblin',
    type: 'creature',
    cost: {},
    attack: 1,
    health: 1,
    art: { monsterSlug: 'goblin', variant: 'icon' },
    token: true,
  },
  spell(
    'centelha-runica',
    'Centelha Rúnica',
    1,
    'ᚲ',
    'Uma runa riscada às pressas.',
    [{ kind: 'damage', amount: 2, target: 'chosenAny' }]
  ),
  spell(
    'gole-de-hidromel',
    'Gole de Hidromel',
    2,
    '♥',
    'Cura tudo, menos a ressaca.',
    [{ kind: 'heal', amount: 4, target: 'you' }]
  ),
  spell(
    'bravura-de-taverna',
    'Bravura de Taverna',
    2,
    '⚔',
    'Coragem servida em caneca.',
    [
      {
        kind: 'buff',
        attack: 2,
        health: 2,
        keywords: ['trample'],
        until: 'endOfTurn',
        target: 'chosenCreature',
      },
    ]
  ),
  spell(
    'lanca-de-brasa',
    'Lança de Brasa',
    3,
    '➶',
    'Arremessada direto da lareira.',
    [{ kind: 'damage', amount: 4, target: 'chosenCreature' }]
  ),
  spell(
    'boato-de-balcao',
    'Boato de Balcão',
    3,
    '✉',
    'Toda informação tem um preço.',
    [{ kind: 'draw', amount: 2, target: 'you' }]
  ),
  spell(
    'exilio-nas-brumas',
    'Exílio nas Brumas',
    4,
    '☁',
    'As brumas não devolvem ninguém.',
    [{ kind: 'destroy', target: 'chosenCreature' }]
  ),
];
