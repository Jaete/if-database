/**
 * The class 2.0 screens of the sheet, derived from the kit and the stored
 * picks. It travels in the public read: an unpublished class gives names and
 * levels only, and nothing here depends on who is looking.
 */

import type {
  IClassKit,
  IKitChoiceSet,
  IKitPower,
} from '../../db/classes/classKit.d';
import {
  buildDevotion,
  grantedSpellsOf,
  type IDevotionData,
  type IKitSheetDevotion,
} from '../pantheon/devotionRules';
import { leadOf } from '../classView/screen';
import type { IClassViewPower, IClassViewTable } from '../classView/types';
import type { IPowerUsage } from '../classView/usage';
import { isPublicClass } from '../classView/visibility';
import { ATTRIBUTE_LABELS } from '../levelUp';
import type { AttributeKey } from '../stats';
import { MAX_LEVEL } from '../xp';
import { dueChoices, staffChoices } from './choices';
import { awaitedAbilities, awaitedText, raceWarnings } from './eligibility';
import {
  castingRuleOf,
  knownBudget,
  opensAt,
  type IKnownBudget,
  type ISpellArchetype,
} from './casting';
import { faithView, type IKitSheetFaith } from './faith';
import { fragmentsView, type IKitSheetFragments } from './fragments';
import { ENERGY_ATTRIBUTE_SET, energyAttributeAt } from './hp';
import { toClassSheet, type IPlayerClassSource } from './fromPlayer';
import { heldChoices, heldParent, optionSetOf, replacementOf } from './options';
import { sheetProficiencies, type ISheetProficiency } from './proficiencies';
import { readerView } from './readerView';
import { usesArchetypeDc } from './saveDc';
import { grantedPowers, isTechnique, proficiencyAt, slotLevels } from './slots';
import type { IClassSheet, ISheetTechnique } from './types';

export interface IKitSheetEntry {
  /** Unique inside its list. */
  key: string;
  level: number;
  name: string;
  lead?: string;
  cost?: string;
  /** Activation, trigger, limits: what the use block reads. */
  usage?: IPowerUsage;
  requirements?: string;
  description?: string;
  tables?: IClassViewTable[];
  dc?: string;
  /** Why the sheet cannot use it: race, or a replaced class choice. */
  unusable?: string;
  /** A learned technique waiting for the ability it upgrades. */
  waiting?: string;
}

export interface IKitSheetSlot {
  key: string;
  slotLevel: number;
  /**
   * `gone`: the stored technique left the class. `foreign`: it belongs to
   * another archetype.
   */
  state: 'filled' | 'empty' | 'gone' | 'foreign';
  entry?: IKitSheetEntry;
}

export interface IKitSheetStance {
  id: string;
  name: string;
  value?: string;
  note?: string;
}

export interface IKitSheetArchetype {
  id: string;
  name: string;
  roles: string[];
  image?: { url: string; alt: string };
  dc?: string;
  /** The set that picks the attribute of the DC, when there is one. */
  dcSetId?: string;
  /** Internal choices due or made, by set (element, patron...). */
  sets: { id: string; name: string; values: string[] }[];
  abilities: IKitSheetEntry[];
  later: IKitSheetEntry[];
}

export interface IKitSheetCasting {
  attribute: AttributeKey;
  modifier?: number;
  proficiency?: number;
  /** By circle (index 0 = cantrips), the level it opens at. */
  opensAt: number[];
  only?: 'protection';
  referenceCosts?: number[];
  /** Only spells linked to this class. */
  classId?: string;
  /** With `classId`: also those open to this archetype alone. */
  archetype?: ISpellArchetype;
  /** With `classId`: also those the Order and Domains authorize, by slug. */
  granted?: Record<string, string[]>;
  /** Most spells known at the sheet's level. */
  budget?: IKnownBudget;
}

export interface IKitSheetLevelSet {
  id: string;
  name: string;
  values: string[];
  /** The parent options under which the set asks for something. */
  within?: { setId: string; held?: string; offering: string[] };
}

export interface IKitSheetView {
  /** Only for a class or archetype that casts, on a published class. */
  casting?: IKitSheetCasting;
  level: number;
  stances: IKitSheetStance[];
  abilities: IKitSheetEntry[];
  nextAbilities: { name: string; level: number }[];
  slots: IKitSheetSlot[];
  nextSlotLevel?: number;
  archetypeLevel?: number;
  archetype?: IKitSheetArchetype;
  /** Given by the archetype or a technique; laid over the stored proficiencies on screen. */
  proficiencies?: ISheetProficiency[];
  /** Class rules of the AC and of the unarmed attack. */
  combat?: ISheetCombatRules;
  /** Level choices of the class itself (weapon family), made or due. */
  levelSets?: IKitSheetLevelSet[];
  devotion?: IKitSheetDevotion;
  /** Only for a published class with a faith rule. */
  faith?: IKitSheetFaith;
  /** Only for a published class with the Temporal Fragments resource. */
  fragments?: IKitSheetFragments;
}

export { usesArchetypeDc };

export interface ISheetCombatRules {
  /** Each formula is 10 plus its attributes; they never add up. */
  unarmored?: { label: string; formulas: AttributeKey[][] };
  martialArts?: {
    dice: string;
    categories: string[];
    bodyWeapons: string[];
    weapons: string[];
  };
}

export const BROKEN_TEXT =
  'Inutilizável: a raça atual não tem a anatomia que ela usa.';

const ANATOMY_TAGS = ['anatomia', 'armas naturais'];

/** The option of an ability's set is an attribute: it sets the save DC. */
const isAttributeSet = (set: IKitChoiceSet) =>
  !!set.options.length &&
  set.options.every((o) =>
    Object.values(ATTRIBUTE_LABELS).some(([abbr]) => abbr === o.name)
  );

/** The "type; cost." opening line repeats what the reading already shows. */
export function withoutPreamble(text: string): string {
  const out = text.replace(/^[^.\n]*;\s*custo [^.\n]*\.\s*/i, '');
  return out ? out[0].toUpperCase() + out.slice(1) : '';
}

/** Only the fields of the use block: the entry travels with the sheet. */
const usageOnly = ({
  actionType,
  cost,
  activations,
  activationMode,
  activationVariesBy,
  feature,
  trigger,
  duration,
  range,
  limitNote,
  limits,
}: IClassViewPower): IPowerUsage => ({
  actionType,
  cost,
  activations,
  activationMode,
  activationVariesBy,
  feature,
  trigger,
  duration,
  range,
  limitNote,
  limits,
});

// ── Stances ──────────────────────────────────────────────

const RANGE = /N[íi]veis\s+(\d+)\s*[–-]\s*(\d+)\s*(?:\([^)]*\))?\s*:\s*/g;

/** The part of the summary that applies at `level`; all of it if unranged. */
export function stanceTextAt(summary: string, level: number): string {
  const marks = [...summary.matchAll(RANGE)];
  if (!marks.length) return summary.trim();
  const i = marks.findIndex(
    (m) => level >= Number(m[1]) && level <= Number(m[2])
  );
  if (i < 0) return '';
  const start = marks[i].index + marks[i][0].length;
  return summary.slice(start, marks[i + 1]?.index).trim();
}

/**
 * The figure of a stance line ("+metade da proficiência +1" → "+3"), only for
 * the wordings that add up safely; otherwise the text speaks alone.
 */
export function stanceValue(
  text: string,
  proficiency: number | undefined
): string | undefined {
  if (/\d+d\d+|\bd\d+\b|\bn[ãa]o\b/i.test(text)) return undefined;
  const half = /metade da (?:sua )?profici[êe]ncia/i;
  const hasHalf = half.test(text);
  const hasFull = /profici[êe]ncia/i.test(text.replace(half, ''));
  if ((hasHalf || hasFull) && proficiency === undefined) return undefined;
  const flat = [...text.matchAll(/\+(\d+)/g)].reduce(
    (sum, m) => sum + Number(m[1]),
    0
  );
  const total =
    flat +
    (hasHalf ? Math.ceil((proficiency ?? 0) / 2) : 0) +
    (hasFull ? (proficiency ?? 0) : 0);
  if (!total) return undefined;
  const unit = /\bCA\b/.test(text)
    ? ' CA'
    : /\bdano\b/i.test(text)
      ? ' de dano'
      : '';
  return `+${total}${unit}`;
}

// ── Slots ────────────────────────────────────────────────

/** One entry per open slot, with the stored pick that fills it. */
export function assignSlots(
  kit: IClassKit,
  sheet: IClassSheet
): { slotLevel: number; pick?: ISheetTechnique }[] {
  const left = [...sheet.techniques];
  return slotLevels(kit, sheet.level, sheet.archetype?.id).map((slotLevel) => {
    const i = left.findIndex((t) => t.slotLevel === slotLevel);
    return i < 0 ? { slotLevel } : { slotLevel, pick: left.splice(i, 1)[0] };
  });
}

/**
 * Why a power cannot be used, by id: the sheet no longer has the anatomy or race
 * it needs, or the archetype replaced the class choice it requires.
 */
function unusableReasons(
  kit: IClassKit,
  sheet: IClassSheet
): Map<string, string> {
  const replaced = kit.powers.flatMap((p): [string, string][] => {
    for (const r of p.requires ?? []) {
      if (r.kind !== 'choice') continue;
      const own = replacementOf(kit, sheet, r.set);
      if (!own) continue;
      const set = kit.choiceSets.find((c) => c.id === r.set);
      return [
        [
          p.id,
          `Inutilizável: requer ${set?.name ?? r.set}, substituída por ${own.name}.`,
        ],
      ];
    }
    return [];
  });
  const fails = (power: IKitPower) =>
    !!power.requires?.some((r) => r.kind === 'race') &&
    raceWarnings(kit, {
      ...sheet,
      archetype: undefined,
      techniques: [{ slotLevel: 1, powerId: power.id, acquiredAtLevel: 1 }],
    }).some((w) => w.startsWith(`${power.name}:`));
  const archetype = kit.archetypes.find((a) => a.id === sheet.archetype?.id);
  const lostArchetype =
    !!archetype &&
    raceWarnings(kit, sheet).some((w) => w.startsWith(`${archetype.name}:`));
  const broken = kit.powers
    .filter(
      (p) =>
        fails(p) ||
        (lostArchetype &&
          p.archetypeId === archetype.id &&
          p.tags.some((t) => ANATOMY_TAGS.includes(t.toLowerCase())))
    )
    .map((p): [string, string] => [p.id, BROKEN_TEXT]);
  return new Map([...replaced, ...broken]);
}

// ── Combat ───────────────────────────────────────────────

function combatRules(
  kit: IClassKit,
  sheet: IClassSheet
): ISheetCombatRules | undefined {
  const { unarmored, martialArts } = kit.combat ?? {};
  const granted = new Set(grantedPowers(kit, sheet).map((p) => p.id));
  const rules: ISheetCombatRules = {};
  if (unarmored && granted.has(unarmored.powerId)) {
    const chosen = sheet.choices.find(
      (c) => c.setId === unarmored.setId
    )?.optionId;
    const attribute =
      (Object.keys(ATTRIBUTE_LABELS) as AttributeKey[]).find(
        (k) => ATTRIBUTE_LABELS[k][0].toLowerCase() === chosen
      ) ?? 'dex';
    const { integrated } = unarmored;
    rules.unarmored = {
      label:
        kit.powers.find((p) => p.id === unarmored.powerId)?.name ??
        'Defesa desarmada',
      formulas: [
        [attribute],
        ...(integrated &&
        sheet.techniques.some((t) => t.powerId === integrated.powerId)
          ? [integrated.attributes]
          : []),
      ],
    };
  }
  if (martialArts && granted.has(martialArts.powerId)) {
    const { dice, categories, bodyWeapons, weapons } = martialArts;
    const current = dice.filter((d) => d.fromLevel <= sheet.level).at(-1);
    if (current) {
      rules.martialArts = {
        dice: current.dice,
        categories,
        bodyWeapons,
        weapons,
      };
    }
  }
  return rules.unarmored || rules.martialArts ? rules : undefined;
}

// ── Build ────────────────────────────────────────────────

export interface IKitSheetSource extends IPlayerClassSource {
  classId?: unknown;
  playerStats?: Partial<Record<AttributeKey, { modifier?: number }>>;
  proficiencyBonus?: number;
  faith?: unknown;
  fragments?: unknown;
}

export function buildKitSheet(
  player: IKitSheetSource,
  klass: { edition?: number; kit?: IClassKit },
  raceSlug?: string,
  devotionData?: IDevotionData
): IKitSheetView | undefined {
  const { kit } = klass;
  if (klass.edition !== 2 || !kit) return undefined;
  const published = isPublicClass(klass);
  const view = readerView(kit);
  const sheet = toClassSheet(kit, player, raceSlug);
  const chosen = view.archetypes.find((a) => a.id === sheet.archetype?.id);
  if (!chosen) delete sheet.archetype;

  const shown = new Map<string, IClassViewPower>(
    [
      ...view.abilities,
      ...view.techniques,
      ...view.archetypes.flatMap((a) => [...a.abilities, ...a.techniques]),
    ].map((p) => [p.id, p])
  );
  const choiceViews = new Map(
    [...view.choices, ...view.archetypes.flatMap((a) => a.choices)].map((c) => [
      c.id,
      c,
    ])
  );
  const optionName = (set: IKitChoiceSet, optionId: string) =>
    set.freeText
      ? optionId.trim()
      : choiceViews.get(set.id)?.options.find((o) => o.id === optionId)?.name;
  const chosenIn = (set: IKitChoiceSet) =>
    (replacementOf(kit, sheet, set.id) ? [] : heldChoices(kit, sheet))
      .filter((c) => c.setId === set.id)
      .flatMap((c) => optionName(set, c.optionId) || []);

  const unusable = unusableReasons(kit, sheet);
  const pb = proficiencyAt(kit, sheet.level);
  const archetypeSets = chosen
    ? kit.choiceSets.filter((s) => s.archetypeId === chosen.id)
    : [];
  /** The number when the attribute is settled, else the document's line. */
  const saveDc = () => {
    if (!published || !chosen?.dc || pb === undefined) return undefined;
    const set = archetypeSets.find(isAttributeSet);
    const written = Object.values(ATTRIBUTE_LABELS).filter(([abbr]) =>
      new RegExp(`\\b${abbr}\\b`).test(chosen.dc!)
    );
    // "MOD Energético": the attribute that feeds this sheet's Chi.
    const energetic =
      /energ[ée]tic/i.test(chosen.dc) &&
      kit.choiceSets.some((s) => s.id === ENERGY_ATTRIBUTE_SET);
    const abbr = energetic
      ? ATTRIBUTE_LABELS[
          energyAttributeAt(kit, chosen.id, sheet.level, sheet.choices)
        ][0]
      : set
        ? chosenIn(set)[0]
        : written.length === 1
          ? written[0][0]
          : undefined;
    // "FOR ou DES" is decided at each use: both numbers are shown.
    const either =
      !abbr && !set && /\bFOR ou DES$/.test(chosen.dc) ? written : [];
    const options = (Object.keys(ATTRIBUTE_LABELS) as AttributeKey[]).flatMap(
      (k) => {
        const [label, name] = ATTRIBUTE_LABELS[k];
        const modifier = player.playerStats?.[k]?.modifier;
        return (label === abbr || either.some(([a]) => a === label)) &&
          typeof modifier === 'number'
          ? [{ total: 8 + pb + modifier, name }]
          : [];
      }
    );
    if (options.length !== (either.length || 1)) return chosen.dc;
    return options.every((o) => o.total === options[0].total)
      ? `${options[0].total}, com ${options.map((o) => o.name).join(' ou ')}`
      : options.map((o) => `${o.total}, com ${o.name}`).join(', ou ');
  };
  const dc = saveDc();
  const castingView = (): IKitSheetCasting | undefined => {
    const rule = castingRuleOf(kit, chosen?.id);
    if (!published || !rule) return undefined;
    const modifier = player.playerStats?.[rule.attribute]?.modifier;
    const budget = knownBudget(rule, sheet.level, modifier ?? 0);
    const granted = devotionData && grantedSpellsOf(kit, sheet, devotionData);
    return {
      ...(rule.list && player.classId
        ? {
            classId: String(player.classId),
            ...(granted ? { granted } : {}),
            ...(chosen
              ? { archetype: { classSlug: kit.slug, archetypeId: chosen.id } }
              : {}),
          }
        : {}),
      ...(budget ? { budget } : {}),
      attribute: rule.attribute,
      ...(typeof modifier === 'number' ? { modifier } : {}),
      ...(pb !== undefined ? { proficiency: pb } : {}),
      opensAt: opensAt(rule),
      ...(rule.only ? { only: rule.only } : {}),
      ...(rule.referenceCosts ? { referenceCosts: rule.referenceCosts } : {}),
    };
  };
  const casting = castingView();

  const entry = (
    power: IClassViewPower,
    key: string,
    level: number,
    name = power.name
  ): IKitSheetEntry => {
    if (!published) return { key, level, name };
    const raw = kit.powers.find((p) => p.id === power.id);
    // Only the chosen archetype's own powers, never a general technique.
    const showsDc =
      !!dc &&
      !!raw &&
      raw.origin !== 'general' &&
      raw.archetypeId === chosen?.id &&
      usesArchetypeDc(raw, chosen!.dc!);
    return {
      key,
      level,
      name,
      lead: withoutPreamble(leadOf(power)),
      description: withoutPreamble(power.description || power.summary || ''),
      tables: power.tables,
      ...(power.cost ? { cost: power.cost } : {}),
      usage: usageOnly(power),
      ...(power.requirements.length
        ? { requirements: power.requirements.join('; ') }
        : {}),
      ...(showsDc ? { dc } : {}),
      ...(unusable.has(power.id) ? { unusable: unusable.get(power.id) } : {}),
      ...(raw && awaitedAbilities(kit, sheet, raw).length
        ? {
            waiting: `Aguardando ${awaitedText(awaitedAbilities(kit, sheet, raw))} para ser usada.`,
          }
        : {}),
    };
  };

  const granted = grantedPowers(kit, sheet).filter((p) => shown.has(p.id));
  const abilities = granted
    .filter((p) => p.origin === 'base')
    .map((p) => {
      const values = published
        ? kit.choiceSets
            .filter((s) => s.powerId === p.id && !isTechnique(p))
            .flatMap(chosenIn)
        : [];
      const { name } = shown.get(p.id)!;
      const replaced = published
        ? kit.choiceSets
            .filter((s) => s.powerId === p.id)
            .flatMap((s) => replacementOf(kit, sheet, s.id) ?? [])
        : [];
      return entry(
        shown.get(p.id)!,
        p.id,
        p.level ?? 1,
        replaced.length
          ? `${name}: substituída por ${replaced[0].name}`
          : values.length
            ? `${name}: ${values.join(', ')}`
            : name
      );
    });

  const slots = assignSlots(kit, sheet).map(
    ({ slotLevel, pick }, i): IKitSheetSlot => {
      const key = `v${i}`;
      if (!pick) return { key, slotLevel, state: 'empty' };
      const raw = kit.powers.find((p) => p.id === pick.powerId);
      const power = shown.get(pick.powerId);
      if (!raw || !power || !isTechnique(raw)) {
        return { key, slotLevel, state: 'gone' };
      }
      if (raw.origin === 'exclusive' && raw.archetypeId !== chosen?.id) {
        return { key, slotLevel, state: 'foreign' };
      }
      const set = optionSetOf(kit, raw);
      const option =
        published && set && pick.option
          ? (optionName(set, pick.option) ?? shown.get(pick.option)?.name)
          : undefined;
      return {
        key,
        slotLevel,
        state: 'filled',
        entry: entry(
          power,
          key,
          slotLevel,
          option ? `${power.name}: ${option}` : power.name
        ),
      };
    }
  );

  const archetypeView = (): IKitSheetArchetype | undefined => {
    if (!chosen) return undefined;
    const own = chosen.abilities.map((p) => entry(p, p.id, p.level ?? 1));
    const sets = archetypeSets;
    const dcSetId = sets.find(isAttributeSet)?.id;
    const due = new Set(dueChoices(kit, sheet).map((c) => c.set.id));
    return {
      id: chosen.id,
      name: chosen.name,
      roles: published ? chosen.roles : [],
      ...(published && chosen.image ? { image: chosen.image } : {}),
      ...(dc ? { dc } : {}),
      ...(dc && dcSetId ? { dcSetId } : {}),
      sets: published
        ? sets
            .filter((s) => {
              const power = kit.powers.find((p) => p.id === s.powerId);
              // Reserved sets are not in the reader view.
              return (
                choiceViews.has(s.id) &&
                !isAttributeSet(s) &&
                !(power && isTechnique(power))
              );
            })
            .flatMap((s) => {
              const values = chosenIn(s);
              return values.length || due.has(s.id)
                ? [{ id: s.id, name: s.name, values }]
                : [];
            })
        : [],
      abilities: own.filter((e) => e.level <= sheet.level),
      // What is not earned yet stays hidden while the class is unfinished.
      later: published ? own.filter((e) => e.level > sheet.level) : [],
    };
  };
  const archetype = archetypeView();

  // The staff edit may pick a parent and what is within it at once.
  const dueSets = new Set(staffChoices(kit, sheet).map((c) => c.set.id));
  const levelSets = kit.choiceSets.flatMap((set) => {
    const power = kit.powers.find((p) => p.id === set.powerId);
    // A technique asks for its own; reserved sets are not in the reader view.
    if (set.archetypeId || (power && isTechnique(power))) return [];
    if (!choiceViews.has(set.id)) return [];
    if (replacementOf(kit, sheet, set.id)) return [];
    const values = chosenIn(set);
    if (!values.length && !dueSets.has(set.id)) return [];
    const held = heldParent(sheet, set);
    return [
      {
        id: set.id,
        name: set.name,
        values: published ? values : [],
        ...(published && set.within
          ? {
              within: {
                setId: set.within,
                ...(held ? { held } : {}),
                offering: [...new Set(set.options.flatMap((o) => o.of ?? []))],
              },
            }
          : {}),
      },
    ];
  });

  const devotion =
    published && devotionData
      ? buildDevotion(
          kit,
          sheet,
          devotionData,
          player.playerStats?.cha?.modifier
        )
      : undefined;
  const proficiencies: ISheetProficiency[] = published
    ? sheetProficiencies(kit, sheet)
    : [];
  if (devotion?.weapon) {
    proficiencies.push({
      origin: devotion.deity,
      base: true,
      list: { field: 'weapons', label: `${devotion.weapon} (arma predileta)` },
    });
  }

  const combat = published ? combatRules(kit, sheet) : undefined;
  const faith = published
    ? faithView(kit, player, player.proficiencyBonus ?? pb)
    : undefined;
  const fragments = published
    ? fragmentsView(kit, sheet.level, player.fragments)
    : undefined;

  const nextSlotLevel = slotLevels(kit, MAX_LEVEL, sheet.archetype?.id).find(
    (level) => level > sheet.level
  );

  return {
    level: sheet.level,
    ...(casting ? { casting } : {}),
    stances: published
      ? view.stances.map((s) => {
          const note = stanceTextAt(s.summary, sheet.level);
          const value = stanceValue(note, pb);
          return {
            id: s.id,
            name: s.name,
            ...(value ? { value } : {}),
            ...(note ? { note } : {}),
          };
        })
      : [],
    abilities,
    nextAbilities: published
      ? view.abilities
          .filter((p) => (p.level ?? 1) > sheet.level)
          .map((p) => ({ name: p.name, level: p.level! }))
      : [],
    slots,
    ...(nextSlotLevel !== undefined ? { nextSlotLevel } : {}),
    ...(kit.archetypeLevel !== undefined
      ? { archetypeLevel: kit.archetypeLevel }
      : {}),
    ...(archetype ? { archetype } : {}),
    ...(proficiencies.length ? { proficiencies } : {}),
    ...(combat ? { combat } : {}),
    ...(levelSets.length ? { levelSets } : {}),
    ...(devotion ? { devotion } : {}),
    ...(faith ? { faith } : {}),
    ...(fragments ? { fragments } : {}),
  };
}
