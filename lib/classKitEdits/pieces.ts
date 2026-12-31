/**
 * The smaller editable pieces of a class: fact rows, stances, level rows,
 * choice sets and the single values of the class itself. Pure.
 */
import type {
  IClassKit,
  IKitArchetype,
  IKitChoiceSet,
  IKitLevel,
  IKitPower,
  IKitRequirement,
  IKitStance,
} from '../../db/classes/classKit.d';
import { hitDieSides } from '../classRules/hp';
import { PROFILE_AXES } from '../classView/screen';
import { archetypeRequirement } from './requirements';

export const lines = (value: string) =>
  value
    .split('\n')
    .map((part) => part.trim())
    .filter(Boolean);

const flat = (value: string) => value.replace(/\s*\n\s*/g, ' ').trim();

/** Optional text: empty removes the key instead of storing "". */
export function assign<T extends object>(
  piece: T,
  key: keyof T,
  value: string
) {
  if (value) Object.assign(piece, { [key]: value });
  else delete piece[key];
}

const asNumber = (value?: number) => (value === undefined ? '' : String(value));

// ── Fact rows ────────────────────────────────────────────

export const findInfo = (kit: IClassKit, label: string) =>
  kit.info.find((i) => i.label === label);

/** An edit settles whatever was still to be checked in the row. */
export function applyToInfo(kit: IClassKit, label: string, value: string) {
  const row = findInfo(kit, label);
  if (row) Object.assign(row, { value, pending: [] });
}

// ── Class values ─────────────────────────────────────────

/** Fact rows that only repeat a die of the header. */
const DIE_ROWS = {
  hitDie: ['Dado de Vida'],
  energyDie: ['Dado de Energia', 'Dado de Mana'],
};

/** Rows that said the same die follow it. */
function followDie(
  kit: IClassKit,
  labels: string[],
  was: string | undefined,
  value: string
) {
  for (const row of kit.info) {
    if (labels.includes(row.label) && row.value === was) row.value = value;
  }
}

export function applyClassValue(kit: IClassKit, field: string, value: string) {
  switch (field) {
    case 'name':
      kit.name = value;
      break;
    case 'hitDie':
      followDie(kit, DIE_ROWS.hitDie, kit.hitDie, value);
      assign(kit, 'hitDie', value);
      break;
    case 'energyDie': {
      followDie(kit, DIE_ROWS.energyDie, kit.energyDie, value);
      // The reserve the sheet rolls is a structured rule with the same die.
      const was = hitDieSides(kit.energyDie);
      const next = hitDieSides(value);
      for (const rule of kit.energy ?? []) {
        if (next && hitDieSides(rule.die) === was) rule.die = `d${next}`;
      }
      assign(kit, 'energyDie', value);
      break;
    }
    case 'resourceLabel':
      assign(kit, 'resourceLabel', value);
      break;
    case 'archetypeLevel':
      if (value) kit.archetypeLevel = Number(value);
      else delete kit.archetypeLevel;
      break;
    case 'stanceSwitch':
      if (value) kit.stanceSwitch = { ...kit.stanceSwitch, text: value };
      else delete kit.stanceSwitch;
      break;
  }
}

export function classValue(kit: IClassKit, field: string): string | null {
  switch (field) {
    case 'name':
      return kit.name;
    case 'hitDie':
      return kit.hitDie ?? '';
    case 'energyDie':
      return kit.energyDie ?? '';
    case 'resourceLabel':
      return kit.resourceLabel ?? '';
    case 'archetypeLevel':
      return asNumber(kit.archetypeLevel);
    case 'stanceSwitch':
      return kit.stanceSwitch?.text ?? '';
    default:
      return null;
  }
}

// ── Stances ──────────────────────────────────────────────

export function applyToStance(
  stance: IKitStance,
  field: string,
  value: string
) {
  if (field === 'name') stance.name = value;
  else if (field === 'summary') stance.summary = value;
}

export const stanceValue = (stance: IKitStance, field: string) =>
  field === 'name' ? stance.name : stance.summary;

/** The screen finds a stance's abilities by the tag "Postura <name>". */
export function renameStanceTags(base: IClassKit, kit: IClassKit) {
  const renamed = new Map<string, string>(
    base.stances.flatMap((before) => {
      const after = kit.stances.find((s) => s.id === before.id);
      return after && after.name !== before.name
        ? [
            [`Postura ${before.name}`, `Postura ${after.name}`] as [
              string,
              string,
            ],
          ]
        : [];
    })
  );
  if (!renamed.size) return;
  for (const power of kit.powers) {
    power.tags = power.tags.map((tag) => renamed.get(tag) ?? tag);
  }
}

// ── Level rows ───────────────────────────────────────────

/** What the import could not settle about the gains of a level. */
export const isSummaryPending = (text: string) =>
  text.startsWith('Habilidades-base');

export function applyToLevel(row: IKitLevel, field: string, value: string) {
  switch (field) {
    case 'summary':
      assign(row, 'baseAbilities', value);
      row.pending = row.pending.filter((p) => !isSummaryPending(p));
      row.summarySettled = true;
      break;
    case 'proficiencyBonus':
      if (value) row.proficiencyBonus = Number(value);
      else delete row.proficiencyBonus;
      break;
    case 'archetypeMilestone':
      row.archetypeMilestone = value === 'sim';
      break;
    case 'techniquePicks':
    case 'abilityScorePoints':
    case 'generalTalents':
      row[field] = Number(value || 0);
      break;
  }
}

export function levelValue(row: IKitLevel, field: string): string {
  switch (field) {
    case 'summary':
      return row.baseAbilities ?? '';
    case 'archetypeMilestone':
      return row.archetypeMilestone ? 'sim' : 'nao';
    case 'proficiencyBonus':
      return asNumber(row.proficiencyBonus);
    default:
      return asNumber(
        row[field as 'techniquePicks' | 'abilityScorePoints' | 'generalTalents']
      );
  }
}

// ── Archetype rules ──────────────────────────────────────

/** "3, 4, 2, 5, 1", in the order of `PROFILE_AXES`. */
export const profileText = (profile: IKitArchetype['profile']) =>
  profile ? PROFILE_AXES.map(([key]) => profile[key]).join(', ') : '';

const worded = (r: IKitRequirement) => r.kind === 'text' || r.kind === 'size';

export function applyArchetypeRule(
  kit: IClassKit,
  piece: IKitArchetype,
  field: string,
  value: string
) {
  if (field === 'profile') {
    const scores = value.split(',').map(Number);
    piece.profile = value
      ? (Object.fromEntries(
          PROFILE_AXES.map(([key], i) => [key, scores[i]])
        ) as unknown as IKitArchetype['profile'])
      : null;
  } else if (field === 'profileNote') assign(piece, 'profileNote', value);
  else if (field === 'dc') assign(piece, 'dc', value);
  else if (field === 'requirement') {
    // A lone written requirement that said the same is what the sheet warns.
    const [only, ...others] = piece.requires;
    if (
      value &&
      only &&
      !others.length &&
      (only.kind === 'text' || only.kind === 'size') &&
      only.text === archetypeRequirement(piece, kit)
    ) {
      only.text = value;
    }
    assign(piece, 'availability', value);
  }
}

export function archetypeRuleValue(
  kit: IClassKit,
  piece: IKitArchetype,
  field: string
): string | null {
  switch (field) {
    case 'profile':
      return profileText(piece.profile);
    case 'profileNote':
      return piece.profileNote ?? '';
    case 'dc':
      return piece.dc ?? '';
    case 'requirement':
      return archetypeRequirement(piece, kit) ?? '';
    default:
      return null;
  }
}

// ── Ability rules ────────────────────────────────────────

/** The written requirements of an ability, one per line. */
export const writtenRequirements = (power: IKitPower) =>
  (power.requires ?? [])
    .flatMap((r) => (worded(r) && 'text' in r ? [flat(r.text)] : []))
    .join('\n');

export function applyPowerRule(
  piece: IKitPower,
  field: string,
  value: string
): boolean {
  switch (field) {
    case 'level':
      if (value) piece.level = Number(value);
      else delete piece.level;
      return true;
    case 'tags':
      piece.tags = lines(value);
      return true;
    case 'requirementText': {
      const texts = lines(value);
      let at = 0;
      for (const r of piece.requires ?? []) {
        if (r.kind !== 'text' && r.kind !== 'size') continue;
        r.text = texts[at] ?? r.text;
        at += 1;
      }
      return true;
    }
    case 'repeatable':
      if (value) piece.repeatable = { distinctChoice: value === 'outra' };
      else delete piece.repeatable;
      return true;
    default:
      return false;
  }
}

export function powerRuleValue(power: IKitPower, field: string): string | null {
  switch (field) {
    case 'level':
      return asNumber(power.level);
    case 'tags':
      return power.tags.join('\n');
    case 'requirementText':
      return writtenRequirements(power);
    case 'repeatable':
      if (!power.repeatable) return '';
      return power.repeatable.distinctChoice ? 'outra' : 'sim';
    default:
      return null;
  }
}

// ── Choice sets ──────────────────────────────────────────

export function applyToChoice(
  set: IKitChoiceSet,
  field: string,
  value: string
) {
  if (field === 'name') set.name = value;
  else if (field === 'options') {
    const names = lines(value);
    // Renames only: the ids are what the sheets store.
    set.options = set.options.map((o, i) => ({
      ...o,
      name: names[i] ?? o.name,
    }));
  }
}

export const choiceValue = (set: IKitChoiceSet, field: string) =>
  field === 'name' ? set.name : set.options.map((o) => o.name).join('\n');
