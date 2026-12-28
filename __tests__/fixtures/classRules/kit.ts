/** Invented class, only to exercise the rules; it is not any real document. */

import type {
  IClassKit,
  IKitArchetype,
  IKitLevel,
  IKitPower,
  IKitRequirement,
} from '../../../db/classes/classKit.d';

const PICKS: Record<number, number> = {
  1: 2,
  2: 1,
  5: 1,
  7: 1,
  11: 1,
  13: 1,
  17: 1,
  18: 1,
};

const progression: IKitLevel[] = Array.from({ length: 20 }, (_, i) => {
  const level = i + 1;
  const universal = level % 4 === 0;
  return {
    status: 'draft',
    pending: [],
    level,
    proficiencyBonus: 2 + Math.floor(i / 4),
    techniquePicks: PICKS[level] ?? 0,
    archetypeMilestone: [3, 6, 10, 15, 20].includes(level),
    abilityScorePoints: universal ? 2 : 0,
    generalTalents: universal ? 1 : 0,
  };
});

const power = (
  id: string,
  origin: IKitPower['origin'],
  level: number,
  extra: Partial<IKitPower> = {}
): IKitPower => ({
  status: 'draft',
  pending: [],
  id,
  name: id,
  origin,
  level,
  tags: [],
  costs: [],
  description: '',
  ...extra,
});

const archetype = (
  id: string,
  requires: IKitRequirement[] = []
): IKitArchetype => ({
  status: 'draft',
  pending: [],
  id,
  index: id,
  name: id,
  roles: [],
  description: [],
  profile: null,
  requires,
  notes: [],
});

export const kit: IClassKit = {
  slug: 'teste',
  name: 'Teste',
  status: 'draft',
  roles: [],
  description: [],
  hitDie: 'd10',
  info: [],
  archetypeLevel: 3,
  progression,
  stances: [],
  sharedRules: [],
  fragments: [],
  notes: [],
  resources: [],
  archetypes: [
    archetype('livre'),
    archetype('anao', [
      { kind: 'race', mestico: 'dominant', anyOf: [{ race: 'anoes' }] },
    ]),
    archetype('feral', [{ kind: 'text', text: 'Parceiro marcial.' }]),
    archetype('cronista'),
  ],
  powers: [
    power('base-1', 'base', 1),
    power('base-9', 'base', 9),
    ...[3, 6, 10, 15, 20].map((level) =>
      power(`livre-${level}`, 'archetype', level, { archetypeId: 'livre' })
    ),
    ...Array.from({ length: 10 }, (_, i) =>
      power(`geral-${i}`, 'general', 1, {
        type: 'Ação Padrão',
        costs: [{ text: '2 PC', resource: 'pc', amount: 2 }],
      })
    ),
    power('avancada', 'general', 11),
    power('regra', 'shared', 1, { archetypeId: 'livre' }),
    power('dependente', 'general', 1, {
      requires: [{ kind: 'power', id: 'geral-0' }],
    }),
    power('exclusiva', 'exclusive', 3, { archetypeId: 'livre' }),
    power('exclusiva-7', 'exclusive', 7, { archetypeId: 'livre' }),
    power('anatomia', 'general', 1, {
      tags: ['Anatomia'],
      repeatable: { distinctChoice: true },
    }),
    power('lapidada', 'general', 1, {
      type: 'Passiva, escolha',
      description: 'Escolha uma técnica ativa iniciante conhecida.',
    }),
    power('estudioso', 'exclusive', 3, {
      archetypeId: 'livre',
      repeatable: { distinctChoice: true },
    }),
    power('livre-texto', 'general', 1),
  ],
  choiceSets: [
    {
      status: 'draft',
      pending: [],
      id: 'anatomias',
      name: 'Anatomia',
      powerId: 'anatomia',
      options: [
        { id: 'garras', name: 'Garras' },
        { id: 'cauda', name: 'Cauda' },
      ],
    },
    {
      status: 'draft',
      pending: [],
      id: 'elementos',
      name: 'Elementos',
      archetypeId: 'livre',
      picks: [
        { level: 3, count: 2 },
        { level: 6, count: 1 },
        { level: 15, count: 1 },
      ],
      options: ['agua', 'fogo', 'terra', 'vento'].map((id) => ({
        id,
        name: id,
      })),
    },
    {
      status: 'pending',
      pending: [],
      id: 'armas',
      name: 'Armas',
      powerId: 'livre-texto',
      freeText: true,
      options: [],
    },
    {
      status: 'pending',
      pending: [],
      id: 'cronicas',
      name: 'Crônicas',
      archetypeId: 'cronista',
      options: [],
    },
  ],
};
