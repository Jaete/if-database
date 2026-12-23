import { ATTRIBUTE_LABELS } from '@/lib/levelUp';
import { pointsText } from '@/lib/hybrid/builder';
import type { ICitizenRaceTraitRef } from '@/db/citizens/citizen.d';
import { evolutionKey } from '@/lib/hybrid/matrix';
import { originLabels } from '@/lib/hybrid/origins';
import type { IHybridOrigin, IHybridRace } from '@/lib/hybrid/rules';
import {
  hybridBonus,
  type IGrantEntry,
  type ISpeedSpec,
} from '@/lib/raceRules';
import { crestOf } from '@/lib/raceCrest';
import type { AttributeKey } from '@/lib/stats';

export const ATTRIBUTE_KEYS: AttributeKey[] = [
  'str',
  'dex',
  'con',
  'int',
  'wis',
  'cha',
];

export const attributeShort = (key: AttributeKey) => ATTRIBUTE_LABELS[key][0];

export const subraceOf = (origin: IHybridOrigin) =>
  origin.race.subraces.find((s) => s.slug === origin.subrace);

/** The sub-race name, which is what tells the origin apart; else the race. */
export const originName = (origin: IHybridOrigin) =>
  subraceOf(origin)?.name ?? origin.race.name;

/** The crest's two diamonds, each on the side of its slot. */
export function crestMarks(
  slots: readonly ({ key: string } | null)[],
  origins: IHybridOrigin[]
) {
  const labels = originLabels(
    origins.map((o) => ({ race: o.race.slug, subrace: o.subrace })),
    new Map(origins.map((o) => [o.race.slug, o.race]))
  );
  return slots.map((slot) => {
    const at = origins.findIndex((o) => o.key === slot?.key);
    const origin = origins[at];
    return (
      origin && {
        name: labels[at],
        crest: crestOf(origin.race, origin.subrace),
        dominant: origin.dominant,
      }
    );
  });
}

export function originLine(origin: IHybridOrigin) {
  const sub = subraceOf(origin);
  const lineage = origin.race.lineages?.find((l) => l.slug === origin.lineage);
  return [
    origin.race.name,
    sub ? ` · ${sub.name}` : '',
    lineage ? ` · linhagem ${lineage.name} (${lineage.element})` : '',
    origin.dominant ? ', Sangue Forte' : '',
  ].join('');
}

/** What a sub-race puts its attribute point on. */
export function fixedAttributes(race: IHybridRace, subrace: string) {
  const spec = hybridBonus({
    origins: [{ race, subrace, dominant: true }],
  });
  const fixed = ATTRIBUTE_KEYS.find((k) => spec.fixed[k]);
  if (fixed) return attributeShort(fixed);
  const allowed = spec.allowed?.[0];
  return allowed
    ? allowed.map(attributeShort).join(' ou ')
    : 'qualquer atributo';
}

const MODES = {
  walk: 'em terra',
  fly: 'em voo',
  swim: 'na água',
  climb: 'em escalada',
  burrow: 'em escavação',
} as const;

export const speedText = (speed: ISpeedSpec) =>
  (Object.keys(MODES) as (keyof typeof MODES)[])
    .filter((mode) => speed[mode])
    .map((mode) => `${String(speed[mode]).replace('.', ',')} m ${MODES[mode]}`)
    .join(' · ');

export const grantText = (entry: IGrantEntry) => {
  if (entry.kind === 'fixedSkill') {
    return `${entry.skill}${entry.expertise === 'always' ? ' (especialização)' : ''}`;
  }
  const [one, many] = {
    skills: ['perícia à escolha', 'perícias à escolha'],
    versatile: ['escolha versátil', 'escolhas versáteis'],
    languages: ['idioma à escolha', 'idiomas à escolha'],
    talents: ['talento à escolha', 'talentos à escolha'],
  }[entry.kind];
  return `${entry.n} ${entry.n > 1 ? many : one}`;
};

/** "Raça · sub-raça" (or the evolution) a trait comes from. */
export function sourceText(
  race: IHybridRace | undefined,
  ref: ICitizenRaceTraitRef
) {
  if (!race) return ref.race;
  const sub = race.subraces.find((s) => s.slug === ref.subrace)?.name;
  const evolution = race.evolutions?.find(
    (e) => evolutionKey(e.slug ?? '') === ref.subrace
  );
  return [
    race.name,
    sub,
    evolution && `evolução ${evolution.name ?? evolution.slug}`,
  ]
    .filter(Boolean)
    .join(' · ');
}

const PRICE: Record<string, number> = { C: 1, S: 2 };

/** What the trait would cost as a purchase. */
export function classText(cls: string | undefined) {
  if (!cls) return 'Sem classificação';
  return PRICE[cls] ? pointsText(PRICE[cls]) : 'Restrita';
}

export { pointsText };
