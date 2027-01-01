/**
 * Devotion of a class with a Deific Order (classes 2.0): the options its choice
 * sets take from the Pantheon, and what the sheet holds through them. The sheet
 * stores only the choices; everything here is derived on read. Pure.
 */

import type { IClassKit, IKitChoiceSet } from '../../db/classes/classKit.d';
import type IDeificOrder from '../../db/deificOrders/deificOrder.d';
import type { TChannelingAffinity } from '../../db/deificOrders/deificOrder.d';
import type IDeity from '../../db/deities/deity';
import type IDomain from '../../db/domains/domain';
import { optionSetOf } from '../classRules/options';
import { grantedPowers, slotLevels } from '../classRules/slots';
import type { IClassSheet } from '../classRules/types';
import { slugify } from '../raceDoc/text';

// Power ids of the class the Order feeds; a class without them shows neither.
const CHANNEL_POWER = 'canalizar-energia';
const ASPECT_POWER = 'aspecto-da-divindade';

export interface IDevotionCatalog {
  orders: Pick<IDeificOrder, 'deitySlug' | 'classSlug' | 'name' | 'affinity'>[];
  deities: Pick<IDeity, 'slug' | 'name' | 'domains' | 'favoriteWeapons'>[];
  domains: Pick<IDomain, 'slug' | 'name'>[];
}

/** The catalog plus the full texts of the Order and Domains held. */
export interface IDevotionData {
  catalog: IDevotionCatalog;
  order?:
    | (Pick<IDeificOrder, 'levelOneAbility' | 'aspects'> &
        Partial<Pick<IDeificOrder, 'grantedSpells'>>)
    | null;
  domains: Pick<IDomain, 'slug' | 'powers' | 'grantedSpells'>[];
}

export interface IKitSheetDevotion {
  deity: string;
  order: string;
  affinity?: TChannelingAffinity;
  ability?: { level: number; name: string; text: string };
  domains: {
    slug: string;
    name: string;
    powers: { level: number; name: string; text: string; earned: boolean }[];
  }[];
  weapon?: string;
  channel?: { level: number; value: string };
  aspect?: { level: number; name: string; text: string };
}

const foldName = (text: string) => slugify(text.trim());

/** "Adoração" lists the principal faith first; the others are interpretive. */
export const isPrincipalFaith = (written: unknown, deity: string) =>
  foldName(String(written ?? '').split(',')[0]) === foldName(deity);

/**
 * `written` with `deity` as the principal faith, the others kept after it;
 * `left`, the deity of the Order being replaced, goes.
 */
export function withPrincipalFaith(
  written: unknown,
  deity: string,
  left?: string
): string {
  if (isPrincipalFaith(written, deity)) return String(written);
  const others = String(written ?? '')
    .split(',')
    .map((name) => name.trim())
    .filter(
      (name) =>
        name &&
        foldName(name) !== foldName(deity) &&
        (!left || foldName(name) !== foldName(left))
    );
  return [deity, ...others].join(', ').slice(0, 120);
}

export const hasDevotion = (kit: IClassKit) =>
  !!kit.choiceSets?.some((s) => s.optionsFrom);

/**
 * Level in the class that holds the Order. The character level until there is
 * multiclass: this is the one place to change then.
 */
export const classLevelOf = (sheet: Pick<IClassSheet, 'level'>) => sheet.level;

/** The Orders of the class, each with its deity. */
const devotionsOf = (classSlug: string, catalog: IDevotionCatalog) =>
  catalog.orders
    .filter((o) => o.classSlug === classSlug)
    .flatMap((order) => {
      const deity = catalog.deities.find((d) => d.slug === order.deitySlug);
      return deity ? [{ order, deity }] : [];
    })
    .sort((a, b) => a.deity.name.localeCompare(b.deity.name, 'pt-BR'));

/** The kit with the options of its catalog sets and affinity requirements. */
export function withDevotionOptions(
  kit: IClassKit,
  catalog: IDevotionCatalog
): IClassKit {
  if (!hasDevotion(kit)) return kit;
  const devotions = devotionsOf(kit.slug, catalog);
  const ofNames = Object.fromEntries(
    devotions.map((d) => [d.deity.slug, d.deity.name])
  );

  const offeredBy = (entries: { id: string; name: string; of: string }[]) => {
    const byId = new Map<string, { id: string; name: string; of: string[] }>();
    for (const { id, name, of } of entries) {
      const found = byId.get(id);
      if (found) found.of.push(of);
      else byId.set(id, { id, name, of: [of] });
    }
    return [...byId.values()].sort((a, b) =>
      a.name.localeCompare(b.name, 'pt-BR')
    );
  };
  const domainName = new Map(catalog.domains.map((d) => [d.slug, d.name]));
  const options: Record<
    NonNullable<IKitChoiceSet['optionsFrom']>,
    () => IKitChoiceSet['options']
  > = {
    'deific-orders': () =>
      devotions.map(({ order, deity }) => ({
        id: deity.slug,
        name: `${deity.name} · ${order.name}`,
      })),
    'deity-domains': () =>
      offeredBy(
        devotions.flatMap(({ deity }) =>
          deity.domains.flatMap(({ slug }) => {
            const name = slug && domainName.get(slug);
            return name ? [{ id: slug, name, of: deity.slug }] : [];
          })
        )
      ),
    // One weapon is no choice: it is held without asking.
    'favorite-weapons': () =>
      offeredBy(
        devotions.flatMap(({ deity }) =>
          deity.favoriteWeapons.length > 1
            ? deity.favoriteWeapons.map((name) => ({
                id: slugify(name),
                name,
                of: deity.slug,
              }))
            : []
        )
      ),
  };

  const filled = <T extends { requires?: IClassKit['powers'][0]['requires'] }>(
    piece: T
  ): T =>
    piece.requires?.some((r) => r.kind === 'choice' && r.affinity)
      ? {
          ...piece,
          requires: piece.requires.map((r) =>
            r.kind === 'choice' && r.affinity
              ? {
                  ...r,
                  anyOf: devotions
                    .filter((d) => d.order.affinity === r.affinity)
                    .map((d) => d.deity.slug),
                }
              : r
          ),
        }
      : piece;

  return {
    ...kit,
    powers: kit.powers.map(filled),
    archetypes: kit.archetypes.map(filled),
    choiceSets: kit.choiceSets.map((set) =>
      set.optionsFrom
        ? {
            ...set,
            options: options[set.optionsFrom](),
            ...(set.within ? { ofNames } : {}),
          }
        : set
    ),
  };
}

/** What the choices and the techniques of the sheet hold, by id. */
export function heldDevotion(kit: IClassKit, sheet: IClassSheet) {
  const setsFrom = (from: IKitChoiceSet['optionsFrom']) =>
    new Set(
      kit.choiceSets.filter((s) => s.optionsFrom === from).map((s) => s.id)
    );
  const chosenIn = (from: IKitChoiceSet['optionsFrom']) => {
    const sets = setsFrom(from);
    return sheet.choices
      .filter((c) => sets.has(c.setId))
      .map((c) => c.optionId);
  };
  const deitySlug = chosenIn('deific-orders').at(-1);
  if (!deitySlug) return null;

  const domainSets = setsFrom('deity-domains');
  // Only a technique that holds a slot now counts.
  const free = slotLevels(kit, sheet.level, sheet.archetype?.id);
  const taught = sheet.techniques.flatMap((pick) => {
    const at = free.indexOf(pick.slotLevel);
    if (at < 0) return [];
    free.splice(at, 1);
    const power = kit.powers.find((p) => p.id === pick.powerId);
    const set = power && optionSetOf(kit, power);
    return set && domainSets.has(set.id) && pick.option ? [pick.option] : [];
  });
  return {
    deitySlug,
    domainSlugs: [...new Set([...chosenIn('deity-domains'), ...taught])],
    weaponId: chosenIn('favorite-weapons').at(-1),
  };
}

// Domains whose name does not take "do".
const DOMAIN_ARTICLES: Record<string, string> = Object.fromEntries(
  Object.entries({
    da: 'Comunidade Escuridão Morte Destruição Terra Erosão Glória Cura Lei Libertação Sorte Loucura Magia Nobreza Proteção Força Trapaça Viagem Guerra Água',
    das: 'Plantas Ruínas Runas Sombras Pragas',
    dos: 'Animais Escamosos',
  }).flatMap(([article, names]) =>
    names.split(' ').map((name) => [name, article])
  )
);

/**
 * Spells the Order and the Domains held add to what the sheet may learn, by
 * slug, with their origins. Nothing without an Order; never teaches anything.
 */
export function grantedSpellsOf(
  kit: IClassKit,
  sheet: IClassSheet,
  { catalog, order, domains }: IDevotionData
): Record<string, string[]> | undefined {
  const held = heldDevotion(kit, sheet);
  const found =
    held &&
    devotionsOf(kit.slug, catalog).find((d) => d.deity.slug === held.deitySlug);
  if (!held || !found || !order) return undefined;

  const sources = [
    {
      origin: `Ordem de ${found.deity.name}`,
      spells: order.grantedSpells ?? [],
    },
    ...held.domainSlugs.flatMap((slug) => {
      const name = catalog.domains.find((d) => d.slug === slug)?.name;
      const spells = domains.find((d) => d.slug === slug)?.grantedSpells ?? [];
      return name
        ? [
            {
              origin: `Domínio ${DOMAIN_ARTICLES[name] ?? 'do'} ${name}`,
              spells,
            },
          ]
        : [];
    }),
  ];
  const granted = new Map<string, Set<string>>();
  for (const { origin, spells } of sources) {
    for (const { spellSlug } of spells) {
      if (!spellSlug) continue;
      granted.set(spellSlug, (granted.get(spellSlug) ?? new Set()).add(origin));
    }
  }
  return Object.fromEntries(
    [...granted].map(([slug, origins]) => [slug, [...origins]])
  );
}

const signed = (cell: string, modifier: number | undefined) =>
  modifier === undefined
    ? cell
    : cell.replace(
        '+ MOD CAR',
        `${modifier < 0 ? '-' : '+'} ${Math.abs(modifier)}`
      );

export function buildDevotion(
  kit: IClassKit,
  sheet: IClassSheet,
  { catalog, order: texts, domains }: IDevotionData,
  chaModifier?: number
): IKitSheetDevotion | undefined {
  const held = heldDevotion(kit, sheet);
  if (!held) return undefined;
  const found = devotionsOf(kit.slug, catalog).find(
    (d) => d.deity.slug === held.deitySlug
  );
  if (!found) return undefined;
  const { order, deity } = found;
  const level = classLevelOf(sheet);
  const granted = new Map(
    grantedPowers(kit, { ...sheet, level }).map((p) => [p.id, p])
  );

  const weapons = deity.favoriteWeapons;
  const weapon =
    weapons.length === 1
      ? weapons[0]
      : weapons.find((w) => slugify(w) === held.weaponId);

  const channel = granted.get(CHANNEL_POWER);
  const dice = channel?.tables?.[0]?.rows
    .filter((row) => Number(row[0]) <= level)
    .at(-1)?.[1];
  const aspectPower = granted.get(ASPECT_POWER);
  const aspect = aspectPower && texts?.aspects[0];

  return {
    deity: deity.name,
    order: order.name,
    ...(order.affinity ? { affinity: order.affinity } : {}),
    ...(texts?.levelOneAbility
      ? {
          ability: {
            level: 1,
            name: texts.levelOneAbility.name,
            text: texts.levelOneAbility.text,
          },
        }
      : {}),
    domains: held.domainSlugs.flatMap((slug) => {
      const name = catalog.domains.find((d) => d.slug === slug)?.name;
      const powers = domains.find((d) => d.slug === slug)?.powers ?? [];
      return name
        ? [
            {
              slug,
              name,
              powers: powers
                .map((p) => ({
                  level: p.level,
                  name: p.name,
                  text: p.text,
                  earned: p.level <= level,
                }))
                .sort((a, b) => a.level - b.level),
            },
          ]
        : [];
    }),
    ...(weapon ? { weapon } : {}),
    ...(channel && dice
      ? {
          channel: {
            level: channel.level ?? 1,
            value: signed(dice, chaModifier),
          },
        }
      : {}),
    ...(aspect
      ? {
          aspect: {
            level: aspectPower.level ?? 1,
            name: aspect.name,
            text: aspect.text,
          },
        }
      : {}),
  };
}
