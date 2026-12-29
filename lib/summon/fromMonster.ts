/**
 * A Bestiary monster read as the sheet of a form. Only what the monster says:
 * a number stays a number, text where a number goes is left out (never turned
 * into a value), and empty lists and groups are absent so they erase nothing.
 * Legendary actions, spellcasting and CR stay on the linked page. Pure.
 */
import type IMonster from '../../db/monsters/monster';
import type {
  IAttachedMonster,
  ISummonEntry,
  ISummonSheet,
  IYield,
  TSpeedMode,
} from '../../db/summons/summon';
import { attributeKeyOf, type AttributeKey } from '../stats';
import { FORMULA_LIMITS } from './formula';

export type TMonsterSource = Partial<
  Pick<
    IMonster,
    | 'slug'
    | 'name'
    | 'image'
    | 'description'
    | 'size'
    | 'combat'
    | 'stats'
    | 'proficiencies'
    | 'defenses'
    | 'senses'
    | 'languages'
    | 'traits'
    | 'actions'
    | 'bonusActions'
    | 'reactions'
    | 'drops'
    | 'dice'
  >
>;

const ATTRIBUTE_KEYS: AttributeKey[] = [
  'str',
  'dex',
  'con',
  'int',
  'wis',
  'cha',
];
const SPEED_MODES: TSpeedMode[] = ['walk', 'fly', 'swim', 'climb', 'burrow'];
const DEFENSES = [
  'vulnerabilities',
  'resistances',
  'damageImmunities',
  'conditionImmunities',
] as const;
const SENSES = [
  'passivePerception',
  'darkvision',
  'blindsight',
  'tremorsense',
  'truesight',
] as const;

const textOf = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;

/** A number, or a text that is only a number. */
const numberOf = (value: unknown): number | undefined => {
  const source = textOf(value)?.replace(',', '.');
  const number =
    typeof value === 'number'
      ? value
      : source && /^-?\d+(\.\d+)?$/.test(source)
        ? Number(source)
        : NaN;
  return Math.abs(number) <= FORMULA_LIMITS.value ? number : undefined;
};

const wholeOf = (value: unknown) => {
  const number = numberOf(value);
  return Number.isInteger(number) ? number : undefined;
};

/** Without the undefined keys; undefined when nothing is left. */
const filled = <T extends object>(value: T): T | undefined => {
  const entries = Object.entries(value).filter(([, v]) => v !== undefined);
  return entries.length ? (Object.fromEntries(entries) as T) : undefined;
};

const listOf = <T>(items: (T | undefined)[]): T[] | undefined => {
  const kept = items.filter((item): item is T => item !== undefined);
  return kept.length ? kept : undefined;
};

const textsOf = (list: unknown) =>
  listOf((Array.isArray(list) ? list : []).map(textOf));

const entriesOf = (
  list: { name?: string; description?: string }[] | undefined
): ISummonEntry[] | undefined =>
  listOf(
    (list ?? []).map((item) => {
      const name = textOf(item?.name);
      const description = textOf(item?.description);
      return name
        ? { name, ...(description ? { description } : {}) }
        : undefined;
    })
  );

/** The number is the formula; the Bestiary's own text goes along as a note. */
const statOf = (stat: { value?: unknown; formula?: unknown } | undefined) => {
  const value = wholeOf(stat?.value) ?? wholeOf(stat?.formula);
  if (value === undefined) return undefined;
  const note = textOf(stat?.formula);
  return {
    formula: String(value),
    ...(note && note !== String(value) ? { note } : {}),
  };
};

function sheetOf(monster: TMonsterSource): Partial<ISummonSheet> {
  const { combat, proficiencies } = monster;
  const stats = filled(
    Object.fromEntries(
      ATTRIBUTE_KEYS.map((key) => [
        key,
        wholeOf(monster.stats?.[key])?.toString(),
      ])
    )
  );
  const speed = filled({
    ...Object.fromEntries(
      SPEED_MODES.map((mode) => [
        mode,
        numberOf(combat?.speed?.[mode])?.toString(),
      ])
    ),
    note: textOf(combat?.speed?.note),
  });

  const saved = new Set<AttributeKey>();
  const savingThrows = listOf(
    (proficiencies?.savingThrows ?? []).map((save) => {
      const attribute = attributeKeyOf(save?.attribute);
      const value = wholeOf(save?.value);
      if (!attribute || value === undefined || saved.has(attribute)) return;
      saved.add(attribute);
      return { attribute, formula: String(value) };
    })
  );
  const skills = listOf(
    (proficiencies?.skills ?? []).map((skill) => {
      const name = textOf(skill?.name);
      const value = wholeOf(skill?.value);
      return name && value !== undefined
        ? { name, formula: String(value) }
        : undefined;
    })
  );

  return (
    filled<Partial<ISummonSheet>>({
      size: textOf(monster.size),
      stats,
      hp: statOf(combat?.hp),
      ac: statOf(combat?.ac),
      speed,
      savingThrows,
      skills,
      defenses: filled(
        Object.fromEntries(
          DEFENSES.map((key) => [key, textsOf(monster.defenses?.[key])])
        )
      ),
      senses: filled(
        Object.fromEntries(
          SENSES.map((key) => [key, wholeOf(monster.senses?.[key])])
        )
      ),
      languages: textsOf(monster.languages),
      traits: entriesOf(monster.traits),
      actions: entriesOf(monster.actions),
      bonusActions: entriesOf(monster.bonusActions),
      reactions: entriesOf(monster.reactions),
    }) ?? {}
  );
}

const dropsOf = ({ drops, dice }: TMonsterSource): IYield[] =>
  (drops ?? []).flatMap((drop, i) => {
    const name = textOf(drop?.item);
    if (!name) return [];
    const range = textOf(drop.range);
    const die = textOf(dice);
    return [
      {
        id: `monstro-${i + 1}`,
        name,
        ...(range ? { chance: die ? `${range} em ${die}` : range } : {}),
      },
    ];
  });

export function fromMonster(monster: TMonsterSource): IAttachedMonster {
  const image = textOf(monster.image);
  const description = textOf(monster.description);
  return {
    slug: monster.slug ?? '',
    name: monster.name ?? '',
    ...(image ? { image } : {}),
    ...(description ? { description } : {}),
    sheet: sheetOf(monster),
    drops: dropsOf(monster),
  };
}
