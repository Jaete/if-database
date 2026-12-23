import type { ISheetHeritage } from '@/lib/hybrid/heritage';

interface IAbilityEntry {
  name: string;
  source?: string;
  /** Position among the racial abilities. */
  at: number;
  noEffect?: boolean;
  pendingAnatomy?: boolean;
}

const PRICE: Record<string, string> = { C: '1 ponto', S: '2 pontos' };

/**
 * What the private read says about one racial ability. Abilities and heritage
 * traits come from the same list in the same order; the name confirms it.
 */
export function heritageState(
  entry: IAbilityEntry,
  racialCount: number,
  heritage: ISheetHeritage | null
) {
  const racial = entry.source === 'race';
  const trait = !racial
    ? undefined
    : heritage?.traits.length === racialCount &&
        heritage.traits[entry.at]?.ref.name === entry.name
      ? heritage.traits[entry.at]
      : heritage?.traits.find((t) => t.ref.name === entry.name);
  const inert = racial && (trait ? !trait.effective : !!entry.noEffect);
  const pending =
    racial && (trait ? trait.pendingAnatomy : !!entry.pendingAnatomy);
  const reason = inert
    ? heritage?.issues.find((i) => i.message.startsWith(`"${entry.name}"`))
        ?.message
    : undefined;
  const row =
    trait?.via === 'heritage'
      ? heritage?.rows?.find(
          (r) =>
            r.race === trait.ref.race &&
            (r.subrace ?? '') === (trait.ref.subrace ?? '') &&
            r.trait === trait.ref.name
        )
      : undefined;
  return { inert, pending, reason, cost: row ? PRICE[row.cls] : undefined };
}
