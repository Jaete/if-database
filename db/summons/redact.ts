import { fold } from '../../lib/raceDoc/text';
import { hiddenFormIds } from '../../lib/summon/tree';
import type {
  ISummonForm,
  ISummonLevel,
  ISummonView,
  IUseOverride,
  TUse,
} from './summon';

/** Records of hidden forms only are gone; mixed ones lose the hidden ids. */
function visibleOnly<T extends { formIds?: string[] }>(
  records: T[],
  visible: Set<string>
): T[] {
  return records.flatMap((record) => {
    if (!record.formIds?.length) return [record];
    const formIds = record.formIds.filter((id) => visible.has(id));
    // An emptied list would read as "every form".
    return formIds.length ? [{ ...record, formIds }] : [];
  });
}

const pick = <T>(byFormId: Record<string, T>, visible: Set<string>) =>
  Object.fromEntries(
    Object.entries(byFormId).filter(([id]) => visible.has(id))
  );

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Folded names that only hidden forms carry: writing one gives it away. */
export function secretNames(forms: ISummonForm[]): string[] {
  const hidden = hiddenFormIds(forms);
  // A name a visible form also carries gives nothing away.
  const open = new Set(
    forms.filter((f) => !hidden.has(f.id)).map((f) => fold(f.name ?? ''))
  );
  return forms
    .filter((form) => hidden.has(form.id))
    .map((form) => fold(form.name ?? ''))
    .filter((name) => name && !open.has(name));
}

/** Without the progression marks that name a hidden form. */
export function unnamed(
  levels: ISummonLevel[],
  names: string[]
): ISummonLevel[] {
  if (!names.length) return levels;
  const named = new RegExp(
    `(?<![\\p{L}\\p{N}])(?:${names.map(escaped).join('|')})(?![\\p{L}\\p{N}])`,
    'u'
  );
  return levels.filter(
    (level) =>
      ![
        level.title,
        ...(level.acquiredPerks ?? []).flatMap((p) => [p.name, p.description]),
      ].some((text) => !!text && named.test(fold(text)))
  );
}

/** Takes out, in place, the hidden forms and all that only speaks of them. */
function hideForms(copy: ISummonView): boolean {
  const forms = copy.forms ?? [];
  const hidden = hiddenFormIds(forms);
  const shown = forms.filter((form) => !hidden.has(form.id));
  if (forms.length && !shown.length) return false;
  const visible = new Set(shown.map((form) => form.id));

  copy.forms = shown.map((form) => {
    const seen = { ...form };
    delete seen.staffNotes;
    delete seen.hidden;
    return seen;
  });
  copy.powers = visibleOnly(copy.powers ?? [], visible);
  if (copy.drops) copy.drops = visibleOnly(copy.drops, visible);
  if (copy.products) copy.products = visibleOnly(copy.products, visible);
  if (copy.monsters) copy.monsters = pick(copy.monsters, visible);
  if (copy.overrides) {
    copy.overrides = Object.fromEntries(
      Object.entries(copy.overrides).map(
        ([use, override]: [string, IUseOverride]) => [
          use as TUse,
          override.forms
            ? { ...override, forms: pick(override.forms, visible) }
            : override,
        ]
      )
    );
  }

  if (copy.levels) copy.levels = unnamed(copy.levels, secretNames(forms));
  return true;
}

/**
 * What a reader may see of a species: a draft only exists for the staff, and so
 * do the linked class power, the state of the origin, the form usage, the staff
 * notes and the hidden forms (as if they did not exist). A reserved archetype is
 * not named; without proof that it is open, it is hidden. Free text of what is
 * visible is not censored.
 */
export function redactSummon<T extends object>(
  doc: T,
  isStaff: boolean
): T | null {
  if (isStaff) return doc;
  const copy = { ...(doc as unknown as ISummonView) };
  if (copy.status !== 'published') return null;
  const { origin, originStatus } = copy;
  if (origin && originStatus?.archetypeReserved !== false) {
    const shown = { ...origin };
    delete shown.archetypeSlug;
    delete shown.archetypeName;
    copy.origin = shown;
  }
  delete copy.originStatus;
  delete copy.formUsage;
  // Its date would tell that something was written that does not show.
  delete copy.updatedAt;
  if (!hideForms(copy)) return null;
  copy.powers = copy.powers.map((power) => {
    const shown = { ...power };
    delete shown.classPowerId;
    return shown;
  });
  return copy as unknown as T;
}
