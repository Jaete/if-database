import type {
  IClassKit,
  IKitArchetype,
  IKitCastingRule,
  IKitChoiceSet,
  IKitLimit,
  IKitPower,
  IKitTable,
} from '../../db/classes/classKit.d';
import type { IKitEdit } from '../../db/classes/class.d';
import { shortText } from '../gameText/plain';
import { ABILITY_LABELS } from '../itemFormat';
import {
  appliesTo,
  documentValue,
  KIT_EDIT_FIELDS,
  type TKitTargetType,
} from '../classKitEdits';
import { plainValue } from '../classKitEdits/bound';
import {
  archetypeRequirement,
  requirementText,
} from '../classKitEdits/requirements';
import { scrubCodes } from './scrub';
import { pendingsOf } from '../classDoc/pendings';
import type {
  IClassView,
  IClassViewArchetype,
  IClassViewChoice,
  IClassViewLimit,
  IClassViewFact,
  IClassViewPower,
  IClassViewStaffPiece,
} from './types';
import { DEFAULT_UNAVAILABLE_REASON } from './visibility';

export interface IKitViewOptions {
  isStaff: boolean;
  selectable: boolean;
  unavailableReason?: string;
  isUnique?: boolean;
  supersededBy?: string;
  /** The stored class's card fields and edit trail; shown to staff only. */
  editing?: {
    base?: IClassKit;
    edits?: IKitEdit[];
    cardImage?: string;
    shortDescription?: string;
    hpAtFirstLevel?: string;
    hpPerLevel?: string;
    aliases?: string[];
  };
}

/** Fields the screen edits in place, whose forms open with these values. */
const IN_PLACE: Record<TKitTargetType, readonly string[]> = {
  class: [
    'name',
    'hitDie',
    'energyDie',
    'resourceLabel',
    'archetypeLevel',
    'stanceSwitch',
  ],
  archetype: ['profile', 'profileNote', 'dc', 'requirement'],
  power: ['level', 'tags', 'requirementText', 'repeatable'],
  info: Object.keys(KIT_EDIT_FIELDS.info),
  stance: Object.keys(KIT_EDIT_FIELDS.stance),
  level: Object.keys(KIT_EDIT_FIELDS.level),
  choice: Object.keys(KIT_EDIT_FIELDS.choice),
};

/** By target, then by field. */
function valuesOf(kit: IClassKit): Record<string, Record<string, string>> {
  const targets: [TKitTargetType, string][] = [
    ['class', 'class'],
    ...kit.info.map((i): [TKitTargetType, string] => ['info', i.label]),
    ...kit.stances.map((s): [TKitTargetType, string] => ['stance', s.id]),
    ...kit.progression.map((l): [TKitTargetType, string] => [
      'level',
      String(l.level),
    ]),
    ...kit.choiceSets.map((c): [TKitTargetType, string] => ['choice', c.id]),
    ...kit.archetypes.map((a): [TKitTargetType, string] => ['archetype', a.id]),
    ...kit.powers.map((p): [TKitTargetType, string] => ['power', p.id]),
  ];
  return Object.fromEntries(
    targets.map(([type, id]) => {
      const target = type === 'class' ? type : `${type}:${id}`;
      return [
        target,
        Object.fromEntries(
          IN_PLACE[type].map((field) => [
            field,
            documentValue(kit, { target, field }),
          ])
        ),
      ];
    })
  );
}

/** The editable side of a stored class, for the staff block. */
function editingOf(
  kit: IClassKit,
  {
    base,
    edits,
    cardImage,
    shortDescription,
    hpAtFirstLevel,
    hpPerLevel,
    aliases,
  }: NonNullable<IKitViewOptions['editing']>
) {
  const document = base ?? kit;
  return {
    values: valuesOf(kit),
    edits: (edits ?? []).map((edit) => ({
      target: edit.target,
      field: edit.field,
      value: plainValue(edit, edit.value),
      by: edit.by,
      at: new Date(edit.at).toISOString(),
      documentValue: documentValue(document, edit),
      ...(appliesTo(document, edit) ? {} : { orphan: true }),
    })),
    ...(cardImage ? { cardImage } : {}),
    ...(shortDescription ? { shortDescription } : {}),
    ...(hpAtFirstLevel ? { hpAtFirstLevel } : {}),
    ...(hpPerLevel ? { hpPerLevel } : {}),
    ...(aliases?.length ? { aliases } : {}),
  };
}

const costOf = (p: IKitPower) => {
  const cost = p.costs
    .map((c) => c.text)
    .filter(Boolean)
    .join(' + ');
  return cost ? { cost: shortText(cost) } : {};
};

/** The fields a kit may not have; an edited empty value stays absent. */
const usageOf = (p: IKitPower) => ({
  ...(p.activations !== undefined ? { activations: p.activations } : {}),
  ...(p.activationMode ? { activationMode: p.activationMode } : {}),
  ...(p.activationVariesBy !== undefined
    ? { activationVariesBy: p.activationVariesBy }
    : {}),
  ...(p.feature ? { feature: true } : {}),
  ...(p.trigger ? { trigger: shortText(p.trigger) } : {}),
  ...(p.duration ? { duration: shortText(p.duration) } : {}),
  ...(p.range ? { range: shortText(p.range) } : {}),
  ...(p.limitNote ? { limitNote: shortText(p.limitNote) } : {}),
});

/** Facts that have their own header field. */
/** What the casting rule says of a level, as table columns. */
const castingColumns = (
  casting: IKitCastingRule,
  level: number
): Record<string, string> => {
  const open = casting.circles.filter((c) => c.fromLevel <= level);
  const max = Math.max(0, ...open.map((c) => c.maxCircle));
  const { known } = casting;
  return {
    ...(open.length ? { 'Círculo máximo': max ? `0–${max}` : 'Truques' } : {}),
    ...(known
      ? {
          'Magias novas':
            level === 1
              ? `${known.cantrips} truques e ${known.spells} + MOD ${ABILITY_LABELS[casting.attribute]} de 1º`
              : `+${known.perLevel}`,
        }
      : {}),
  };
};

const DEDICATED = ['Dado de Vida', 'Dado de Energia', 'Atributos', 'Funções'];

const tablesOf = (tables?: IKitTable[]) =>
  (tables ?? []).map(({ head, rows }) => ({ head, rows }));

/**
 * The kit (edition 2) as a view. Returns null when a reader who is not staff
 * asks for an unpublished kit.
 */
export function viewFromKit(
  kit: IClassKit,
  options: IKitViewOptions
): IClassView | null {
  const { isStaff, selectable } = options;
  if (!isStaff && kit.status !== 'published') return null;

  const reason = selectable
    ? undefined
    : options.unavailableReason || DEFAULT_UNAVAILABLE_REASON;
  const visible = <T extends { status: string }>(list: T[]) =>
    isStaff ? list : list.filter((piece) => piece.status !== 'reserved');
  const staffOf = (
    piece: { status: IClassKit['status']; ref?: string; pending: string[] },
    notes?: string[]
  ): { staff?: IClassViewStaffPiece } =>
    isStaff
      ? {
          staff: {
            status: piece.status,
            ...(piece.ref ? { ref: piece.ref } : {}),
            pending: piece.pending,
            ...(notes?.length ? { notes } : {}),
          },
        }
      : {};

  const staffOfPower = (p: IKitPower) => {
    const { staff } = staffOf(p);
    return staff ? { staff: { ...staff, costs: p.costs } } : {};
  };

  const archetypes = visible(kit.archetypes);
  const archetypeIds = new Set(archetypes.map((a) => a.id));
  // Anything hanging on a hidden archetype goes with it.
  const owned = (id?: string) => !id || archetypeIds.has(id);
  const powers = visible(kit.powers).filter((p) => owned(p.archetypeId));
  const byId = new Map(powers.map((p) => [p.id, p]));
  // What a requirement may name: hidden pieces are not named.
  const shownKit = { ...kit, archetypes, powers };

  // A variation brought by a hidden ability is hidden with it; staff keeps
  // every one, or saving the list on screen would drop it.
  const limit = ({ variations, ...rest }: IKitLimit): IClassViewLimit => {
    const seen = (variations ?? []).flatMap((v) => {
      if (!v.powerId) return [v];
      const powerName = byId.get(v.powerId)?.name;
      if (powerName) return [{ ...v, powerName }];
      return isStaff ? [v] : [];
    });
    return { ...rest, ...(seen.length ? { variations: seen } : {}) };
  };

  const power = (p: IKitPower): IClassViewPower => ({
    id: p.id,
    name: shortText(p.name),
    kind:
      p.origin === 'general' || p.origin === 'exclusive'
        ? 'technique'
        : p.origin === 'shared'
          ? 'rule'
          : 'ability',
    origin: p.origin,
    ...(p.level !== undefined ? { level: p.level } : {}),
    ...(p.type ? { actionType: p.type } : {}),
    ...costOf(p),
    ...usageOf(p),
    tags: p.tags,
    requirements: (p.requires ?? [])
      .flatMap((r) => requirementText(r, shownKit) ?? [])
      .map(shortText),
    ...(p.requires ? { requires: p.requires } : {}),
    ...(p.summary ? { summary: shortText(p.summary) } : {}),
    description: p.description,
    tables: tablesOf(p.tables),
    ...(p.limits ? { limits: p.limits.map(limit) } : {}),
    ...(p.repeatable ? { repeatable: p.repeatable } : {}),
    improves: (p.improves ?? []).flatMap((id) => {
      const other = byId.get(id);
      return other ? [{ id, name: other.name }] : [];
    }),
    ...staffOfPower(p),
  });

  const choice = (c: IKitChoiceSet): IClassViewChoice => ({
    id: c.id,
    name: c.name,
    ...(c.powerId && byId.has(c.powerId) ? { powerId: c.powerId } : {}),
    ...(c.picks ? { picks: c.picks } : {}),
    ...(c.picksFormula ? { picksFormula: c.picksFormula } : {}),
    options: c.options,
    ...(c.freeText ? { freeText: true } : {}),
    ...staffOf(c),
  });

  // A catalog set not loaded from the catalog has nothing to show.
  const choiceSets = visible(kit.choiceSets).filter(
    (c) => owned(c.archetypeId) && !(c.optionsFrom && !c.options.length)
  );
  const devotion = visible(kit.choiceSets).find(
    (c) => c.optionsFrom === 'deific-orders'
  );
  const where = (origin: IKitPower['origin'], archetypeId?: string) =>
    powers
      .filter((p) => p.origin === origin && p.archetypeId === archetypeId)
      .sort((a, b) => (a.level ?? 0) - (b.level ?? 0))
      .map(power);

  const archetype = (a: IKitArchetype): IClassViewArchetype => {
    const text = archetypeRequirement(a, shownKit);
    const reserved = a.status === 'reserved';
    return {
      id: a.id,
      index: a.index,
      name: shortText(a.name),
      ...(a.image ? { image: { url: a.image.url, alt: a.image.alt } } : {}),
      roles: a.roles,
      ...(a.quote ? { quote: shortText(a.quote) } : {}),
      description: a.description,
      profile: a.profile,
      ...(a.profileNote ? { profileNote: shortText(a.profileNote) } : {}),
      ...(text ? { requirementText: shortText(text) } : {}),
      requires: a.requires,
      eligibility: reserved
        ? { status: 'closed', reason: 'vaga reservada' }
        : reason
          ? { status: 'closed', reason }
          : a.requires.length
            ? { status: 'restricted', reason: text }
            : { status: 'open' },
      ...(a.dc ? { dc: shortText(a.dc) } : {}),
      abilities: where('archetype', a.id),
      sharedRules: where('shared', a.id),
      choices: choiceSets.filter((c) => c.archetypeId === a.id).map(choice),
      techniques: where('exclusive', a.id),
      ...(reserved ? { reserved: true } : {}),
      ...staffOf(a, a.notes),
    };
  };

  const fact = (i: IClassKit['info'][number]): IClassViewFact => ({
    label: i.label,
    value: shortText(i.value),
    ...(isStaff && i.pending.length ? { staff: { pending: i.pending } } : {}),
  });
  // A value still to be checked is editorial text, not a fact.
  const info = kit.info.filter((i) => isStaff || !i.pending.length);
  const isProficiency = (label: string) => /^profici/i.test(label);
  const attributes = info.find((i) => i.label === 'Atributos')?.value;

  const base = where('base');
  /**
   * The level's text without what the row already shows: the abilities listed
   * by name and, at level 1, the spell count of "Magias novas".
   */
  const ownSummary = (level: number, text: string) => {
    const names = base.filter((p) => p.level === level).map((p) => p.name);
    const counted = level === 1 && !!kit.casting?.known;
    return text
      .split(';')
      .map((part) => part.trim())
      .filter(
        (part) =>
          part &&
          !names.includes(part.replace(/\.$/, '')) &&
          !(counted && /^\d+ truques\b/i.test(part))
      )
      .join('; ');
  };
  const view: IClassView = {
    edition: 2,
    ...(devotion ? { devotion: { powerId: devotion.powerId } } : {}),
    header: {
      slug: kit.slug,
      name: kit.name,
      ...(kit.image
        ? { image: { url: kit.image.url, alt: kit.image.alt } }
        : {}),
      roles: kit.roles,
      ...(kit.identity ? { tagline: shortText(kit.identity) } : {}),
      presentation: kit.description,
      ...(kit.hitDie ? { hitDie: kit.hitDie } : {}),
      ...(kit.energyDie
        ? {
            energy: {
              die: kit.energyDie,
              // "Nenhum concedido" is not a die the resource belongs to.
              ...(kit.resourceLabel && /d\d+/.test(kit.energyDie)
                ? { resource: kit.resourceLabel }
                : {}),
            },
          }
        : {}),
      ...(attributes ? { attributes: shortText(attributes) } : {}),
      proficiencies: info.filter((i) => isProficiency(i.label)).map(fact),
      equipment: [],
      facts: info
        .filter((i) => !DEDICATED.includes(i.label) && !isProficiency(i.label))
        .map(fact),
      selectable,
      ...(reason ? { unavailableReason: reason } : {}),
      isUnique: options.isUnique === true,
    },
    ...(kit.archetypeLevel ? { archetypeLevel: kit.archetypeLevel } : {}),
    progression: kit.progression.map((l) => {
      const summary =
        isStaff || l.summarySettled || !l.pending.length
          ? ownSummary(l.level, l.baseAbilities ?? '')
          : '';
      return {
        level: l.level,
        ...(l.proficiencyBonus !== undefined
          ? { proficiencyBonus: l.proficiencyBonus }
          : {}),
        ...(summary ? { summary: shortText(summary) } : {}),
        gains: base
          .filter((p) => p.level === l.level)
          .map((p) => ({ options: [{ label: p.name, powerId: p.id }] })),
        techniquePicks: l.techniquePicks,
        archetypeMilestone: l.archetypeMilestone,
        abilityScorePoints: l.abilityScorePoints,
        abilityScoreOrTalent: false,
        talents: {
          general: l.generalTalents,
          classOnly: 0,
          orArchetype: false,
        },
        columns: kit.casting ? castingColumns(kit.casting, l.level) : {},
        ...staffOf(l),
      };
    }),
    stances: visible(kit.stances).map((s) => ({
      id: s.id,
      name: s.name,
      summary: s.summary,
      ...staffOf(s),
    })),
    ...(kit.stanceSwitch ? { stanceSwitch: kit.stanceSwitch } : {}),
    sharedRules: kit.sharedRules,
    archetypes: archetypes.map(archetype),
    abilities: base,
    rules: where('shared'),
    techniques: where('general'),
    talents: [],
    choices: choiceSets.filter((c) => !c.archetypeId).map(choice),
    lists: [],
    orders: [],
    domains: [],
    ...(isStaff
      ? {
          staff: {
            status: kit.status,
            ...(kit.docVersion ? { docVersion: kit.docVersion } : {}),
            ...(options.supersededBy
              ? { supersededBy: options.supersededBy }
              : {}),
            pendings: pendingsOf(kit),
            notes: kit.notes,
            ...(options.editing ? editingOf(kit, options.editing) : {}),
          },
        }
      : {}),
  };

  if (isStaff) return view;
  const names = new Map(powers.map((p) => [p.ref ?? '', p.name]));
  return scrubCodes(view, names);
}
