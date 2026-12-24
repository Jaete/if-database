// Card art taken from the bestiary. Pure: safe on server, client and tests.
import { isImageUrl } from './imageUrl';
import type { TCardPool } from './cardGame/types';

export interface IMonsterArtRow {
  slug: string;
  image?: string;
  icon?: string;
  /** Monster type. */
  type?: string;
}

/** Monster slug -> usable image URLs. A missing slug means fallback art. */
export type TCardArtMap = Record<
  string,
  Pick<IMonsterArtRow, 'image' | 'icon'>
>;

export const artSlugsOf = (cards: TCardPool): string[] => [
  ...new Set(
    Object.values(cards).flatMap((card) =>
      card.art && 'monsterSlug' in card.art ? [card.art.monsterSlug] : []
    )
  ),
];

const validUrl = (value?: string) =>
  value && isImageUrl(value) ? value : undefined;

/**
 * The map travels to the browser with the whole pool, so each monster carries
 * only the variants its cards draw (the other one when that is unusable). Two
 * cards can share a monster, e.g. a creature and a token.
 */
export const toCardArtMap = (
  rows: IMonsterArtRow[],
  cards: TCardPool
): TCardArtMap => {
  const wanted = new Map<string, Set<'image' | 'icon'>>();
  Object.values(cards).forEach(({ art }) => {
    if (!art || !('monsterSlug' in art)) return;
    const variants = wanted.get(art.monsterSlug) ?? new Set();
    wanted.set(art.monsterSlug, variants.add(art.variant));
  });
  return Object.fromEntries(
    rows.map((row) => {
      const urls = { image: validUrl(row.image), icon: validUrl(row.icon) };
      const entry: TCardArtMap[string] = {};
      (wanted.get(row.slug) ?? ['image' as const]).forEach((variant) => {
        const other = variant === 'image' ? 'icon' : 'image';
        const used = urls[variant] ? variant : other;
        if (urls[used]) entry[used] = urls[used];
      });
      return [row.slug, entry];
    })
  );
};

/** cardId -> monster type ("Gosma"), for the deck builder. */
export const toCardFamilies = (
  rows: IMonsterArtRow[],
  cards: TCardPool
): Record<string, string> => {
  const families = new Map(rows.map((row) => [row.slug, row.type]));
  return Object.fromEntries(
    Object.values(cards).flatMap((card) => {
      if (!card.art || !('monsterSlug' in card.art)) return [];
      const family = families.get(card.art.monsterSlug)?.trim();
      return family ? [[card.id, family]] : [];
    })
  );
};
