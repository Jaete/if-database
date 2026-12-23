interface ICrested {
  slug: string;
  crest?: string;
}

/** The icon of a chosen sub-race, or else the race's. */
export const crestOf = (
  race: { crest?: string; subraces: readonly ICrested[] },
  subrace?: string
): string | undefined =>
  race.subraces.find((s) => s.slug === subrace)?.crest || race.crest;

/**
 * Icons are set only in the editor, so a re-import keeps the stored ones,
 * matching sub-races by slug.
 */
export function keepSubraceCrests<T extends ICrested>(
  next: readonly T[],
  stored: readonly ICrested[] | undefined
): T[] {
  const crests = new Map((stored ?? []).map((s) => [s.slug, s.crest]));
  return next.map((s) => {
    const crest = crests.get(s.slug);
    return crest ? { ...s, crest } : s;
  });
}
