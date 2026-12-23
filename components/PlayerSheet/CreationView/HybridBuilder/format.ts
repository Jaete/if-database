import { ATTRIBUTE_LABELS } from '@/lib/levelUp';
import { pointsText } from '@/lib/hybrid/builder';
import type { IHybridOrigin, IHybridRace } from '@/lib/hybrid/rules';
import { hybridBonus, type ISpeedSpec } from '@/lib/raceRules';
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

export { pointsText };
