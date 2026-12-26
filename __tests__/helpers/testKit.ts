import type { IClassKit } from '../../db/classDrafts/classKit.d';

type TPower = IClassKit['powers'][number];

const power = (id: string, extra: Partial<TPower> = {}): TPower => ({
  id,
  ref: `P-${id}`,
  name: `Nome ${id}`,
  origin: 'archetype',
  archetypeId: 'tecelao',
  tags: [],
  costs: [],
  description: 'Texto.',
  status: 'draft',
  pending: [],
  ...extra,
});

const base = { origin: 'base', archetypeId: undefined, level: 1 } as const;
const level = (n: number, baseAbilities: string) => ({
  level: n,
  techniquePicks: 0,
  archetypeMilestone: false,
  abilityScorePoints: 0,
  generalTalents: 0,
  baseAbilities,
  status: 'draft' as const,
  pending: [],
});

/** A made-up draft kit for the on-screen edit tests. */
export function bordado(
  slug: string,
  name: string,
  art: { url: string; imageId?: string } = {
    url: `/api/images/${'b'.repeat(24)}`,
    imageId: 'b'.repeat(24),
  }
): IClassKit {
  return JSON.parse(
    JSON.stringify({
      slug,
      name,
      status: 'draft',
      roles: ['Suporte'],
      image: { sourceUrl: art.url, ...art, alt: 'Capa' },
      description: ['Apresentação.', 'Mais.'],
      identity: 'borda. Sempre.',
      hitDie: 'd8',
      energyDie: 'd6',
      archetypeLevel: 3,
      creation: {
        savingThrows: { fixed: ['dex'], choose: [] },
        skills: { count: 0, list: [] },
        equipment: { grants: [], extras: [] },
        gil: 1,
      },
      info: [
        { label: 'Proficiências em armaduras', value: 'Nenhuma', pending: [] },
        { label: 'Proficiências em escudos', value: 'Leves', pending: [] },
        { label: 'Proficiências em armas', value: 'Agulhas', pending: [] },
        { label: 'Salvaguardas', value: 'DES', pending: [] },
      ],
      progression: [
        level(1, 'Nome casa; Nome nó'),
        level(2, 'Nome casa e algo mais'),
      ],
      stances: [],
      sharedRules: ['Regra.'],
      fragments: [],
      archetypes: [
        {
          id: 'tecelao',
          index: '01',
          name: 'Tecelão',
          roles: [],
          description: ['Descrição.'],
          profile: null,
          requires: [],
          notes: [],
          status: 'draft',
          pending: [],
        },
      ],
      powers: [
        power('ponto', { tables: [{ head: ['a'], rows: [['1']] }] }),
        power('casa', { ...base }),
        power('no', { ...base, name: 'Nome nó' }),
      ],
      choiceSets: [],
      resources: [],
      notes: [],
    })
  ) as IClassKit;
}
