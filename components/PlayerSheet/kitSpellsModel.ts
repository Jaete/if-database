import type {
  IPlayerSpell,
  IPlayerSpellLevel,
  IPlayerSpellRef,
} from '@/db/citizens/citizen';
import type ISpell from '@/db/spells/spell.d';

export const SC = 'playerSpellcasting';
export const REFS_PATH = `${SC}.spellRefs`;
export const LEVELS_PATH = `${SC}.spellLevels`;
export const REASON_PATH = `${SC}.staffReason`;

export interface IKnownSpell {
  key: string;
  circle: number;
  spell: IPlayerSpell;
  /** From the grimoire; without it the spell was written by hand. */
  spellId?: string;
  /** Position inside its circle, for a hand-written one. */
  at?: number;
}

const fromGrimoire = (spell: ISpell) =>
  ({
    ...(spell as unknown as IPlayerSpell),
    spellId: String(spell._id),
  }) as IPlayerSpell;

/**
 * The known spells of the sheet: the grimoire ones (resolved by the server, or
 * just added in the draft) and the hand-written ones.
 */
export function knownSpells(
  refs: IPlayerSpellRef[],
  levels: IPlayerSpellLevel[],
  catalog: ISpell[]
): IKnownSpell[] {
  const resolved = new Map(
    levels.flatMap((l) =>
      (l.spells ?? [])
        .filter((s) => s.spellId)
        .map((s) => [String(s.spellId), { circle: l.level, spell: s }] as const)
    )
  );
  const byId = new Map(catalog.map((s) => [String(s._id), s]));
  const linked = refs.flatMap((ref): IKnownSpell[] => {
    const spellId = String(ref.spellId);
    const known = resolved.get(spellId);
    if (known) return [{ key: spellId, spellId, ...known }];
    const found = byId.get(spellId);
    // A spell removed from the grimoire shows nothing.
    return found
      ? [
          {
            key: spellId,
            spellId,
            circle: found.circle,
            spell: fromGrimoire(found),
          },
        ]
      : [];
  });
  const byHand = levels.flatMap((l) =>
    (l.spells ?? []).flatMap((spell, at) =>
      spell.spellId
        ? []
        : [{ key: `h${l.level}:${at}`, circle: l.level, spell, at }]
    )
  );
  return [...linked, ...byHand];
}

export const costText = (cost: number | null | undefined) =>
  typeof cost !== 'number'
    ? 'Sem custo definido'
    : cost
      ? `${cost} MP`
      : 'Sem custo';

export const metaOf = (spell: IPlayerSpell) =>
  [spell.castingTime, spell.range, spell.duration].filter(Boolean).join(' · ');
