import CharacterClassModel from '../db/classes/classes';
import ItemModel from '../db/items/items';
import ItemCategoryModel from '../db/itemCategories/itemCategories';
import RaceModel from '../db/races/races';
import type { IClassKit, IKitPower } from '../db/classes/classKit.d';
import type { ICitizenRaceChoice } from '../db/citizens/citizen.d';
import type { ICreationKit } from '../db/players/player.d';
import {
  dueChoices,
  openSlots,
  techniqueCatalog,
  type ISheetRace,
} from '../lib/classRules';
import { raceSizeOf } from '../lib/classRules/size';
import { classEnergyAttribute } from '../lib/classRules/hp';
import {
  raceLacksChi,
  withoutChiDie,
  type IRaceEnergySource,
} from '../lib/classRules/raceEnergy';
import { readerView } from '../lib/classRules/readerView';
import { isPublicClass } from '../lib/classView/visibility';
import {
  creationSheetOf,
  excludedOptions,
  grantOptions,
  type IKitItem,
} from '../lib/creationKit';
import { withDevotion } from './devotion.service';
import {
  WEAPON_FAMILY_SET,
  poolDie,
  withWeaponFamilies,
  type IVisibleIds,
} from '../lib/levelUpKit';

/** Database reads of the creation of a class 2.0. */

const OBJECT_ID = /^[0-9a-f]{24}$/i;

/** The weapon families are the weapon categories of the item catalog. */
export async function loadWeaponFamilies(): Promise<string[]> {
  const categories = await ItemCategoryModel.find({
    kind: 'weapon',
    offShop: { $ne: true },
  })
    .select('name')
    .lean<{ name: string }[]>();
  return [
    ...new Set(categories.map((c) => c.name.trim()).filter(Boolean)),
  ].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

async function loadStartingItems(kit: IClassKit): Promise<IKitItem[]> {
  const grants = kit.creation?.equipment.grants ?? [];
  if (!grants.length) return [];
  const docs = await ItemModel.find({
    tier: { $in: [...new Set(grants.map((g) => g.tier))] },
    kind: {
      $in: [...new Set(grants.flatMap((g) => g.from.map((f) => f.kind)))],
    },
    offShop: { $ne: true },
  })
    .select(
      'name kind categoryKey categoryName tier twoHanded icon properties extra.categoria'
    )
    .sort({ categoryName: 1, name: 1 })
    .lean<
      {
        _id: unknown;
        name: string;
        kind: string;
        categoryKey: string;
        categoryName: string;
        tier: string | null;
        twoHanded?: boolean;
        icon?: string | null;
        properties?: string[];
        extra?: { categoria?: unknown };
      }[]
    >();
  return docs.map((d) => ({
    itemId: String(d._id),
    name: d.name,
    kind: d.kind,
    category: d.categoryKey.slice(d.categoryKey.indexOf(':') + 1),
    categoryName: d.categoryName,
    tier: d.tier,
    twoHanded: !!d.twoHanded,
    icon: d.icon ?? null,
    training: typeof d.extra?.categoria === 'string' ? d.extra.categoria : null,
    properties: d.properties ?? [],
  }));
}

export interface IKitLoaded {
  kit: IClassKit;
  published: boolean;
  race: ISheetRace;
  visible: IVisibleIds;
  items: IKitItem[];
  view: ReturnType<typeof readerView>;
}

/** `null` when the class is not a 2.0 one with content. */
export async function loadCreationKit(
  classId: unknown,
  raceId: unknown,
  raceChoice: unknown
): Promise<IKitLoaded | null> {
  const id = String(classId ?? '');
  if (!OBJECT_ID.test(id)) return null;
  const klass = await CharacterClassModel.findById(id)
    .select('edition kit')
    .lean<{ edition?: number; kit?: IClassKit }>();
  if (klass?.edition !== 2 || !klass.kit) return null;
  const [families, devoted, race] = await Promise.all([
    klass.kit.choiceSets.some((s) => s.id === WEAPON_FAMILY_SET)
      ? loadWeaponFamilies()
      : null,
    withDevotion(klass.kit),
    OBJECT_ID.test(String(raceId ?? ''))
      ? RaceModel.findById(String(raceId))
          .select('slug size traits subraces')
          .lean<IRaceEnergySource & { slug?: string }>()
      : null,
  ]);
  const kit = families ? withWeaponFamilies(devoted, families) : devoted;
  const choice = raceChoice as ICitizenRaceChoice | undefined;
  const noChi = raceLacksChi(race, choice?.subrace);
  const size = raceSizeOf(race, choice);
  const view = readerView(kit);
  const powers = [
    ...view.abilities,
    ...view.techniques,
    ...view.archetypes.flatMap((a) => [...a.abilities, ...a.techniques]),
  ];
  return {
    kit: noChi ? withoutChiDie(kit) : kit,
    published: isPublicClass(klass),
    race: {
      race: race?.slug,
      choice,
      ...(noChi ? { noChi } : {}),
      ...(size ? { size } : {}),
    },
    visible: {
      powers: new Set(powers.map((p) => p.id)),
      archetypes: new Set(view.archetypes.map((a) => a.id)),
    },
    items: await loadStartingItems(kit),
    view,
  };
}

/** What the creation screen needs to offer the level 1 of the class. */
export function kitCreationView(
  loaded: IKitLoaded,
  picks: ICreationKit | undefined
) {
  const { kit, view, visible, items, race } = loaded;
  const creation = kit.creation;
  if (!creation) return null;
  /** Which archetype an exclusive technique belongs to. */
  const archetypeOf = (power: IKitPower) => {
    const found =
      power.origin === 'exclusive'
        ? view.archetypes.find((a) => a.id === power.archetypeId)
        : undefined;
    return found ? { archetypeId: found.id, archetypeName: found.name } : {};
  };
  const empty = creationSheetOf(race, undefined);
  const sheet = creationSheetOf(race, picks);
  const powers = new Map(
    [
      ...view.abilities,
      ...view.techniques,
      ...view.archetypes.flatMap((a) => [...a.abilities, ...a.techniques]),
    ].map((p) => [p.id, p])
  );
  return {
    savingThrows: creation.savingThrows,
    proficiencies: kit.info
      .filter((i) => /^Proficiências/.test(i.label))
      .map((i) => ({ label: i.label, value: i.value })),
    gil: creation.gil,
    hasEnergy: !!poolDie(kit, 'energy'),
    energyAttribute: classEnergyAttribute(sheet.choices),
    techniques: {
      count: openSlots(kit, empty).length,
      // Locked ones included, with the reason.
      options: techniqueCatalog(kit, sheet, 1).flatMap((t) => {
        const power = powers.get(t.power.id);
        return power && visible.powers.has(t.power.id)
          ? [
              {
                power,
                ...archetypeOf(t.power),
                eligible: t.eligible,
                reasons: t.reasons,
                notes: t.notes,
                ...(t.options ? { options: t.options } : {}),
                freeText: t.freeText,
              },
            ]
          : [];
      }),
    },
    choices: dueChoices(kit, empty, true).map(
      ({ set, due, options, within }) => {
        // The ability that asks for it, to head the choice.
        const power =
          set.powerId && visible.powers.has(set.powerId)
            ? powers.get(set.powerId)
            : undefined;
        return {
          setId: set.id,
          name: set.name,
          due,
          options,
          freeText: !!set.freeText,
          ...(within ? { within } : {}),
          ...(power ? { power } : {}),
        };
      }
    ),
    equipment: {
      grants: creation.equipment.grants.map((grant) => ({
        id: grant.id,
        label: grant.label,
        slot: grant.slot,
        tier: grant.tier,
        optional: !!grant.optional,
        options: grantOptions(grant, items),
        byName: grant.byName ?? [],
        excluded: excludedOptions(grant, items, kit.name),
      })),
      extras: creation.equipment.extras,
      extraChoices: creation.equipment.extraChoices ?? [],
    },
  };
}

export type IKitCreationView = NonNullable<ReturnType<typeof kitCreationView>>;
