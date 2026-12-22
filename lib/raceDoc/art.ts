import { isPublicHttpsUrl } from '../publicUrl';

/** Where a document image goes: the race cover, a sub-race or an evolution. */
export type TArtTarget =
  | { kind: 'race' }
  | { kind: 'sub'; slug: string }
  | { kind: 'evo'; slug: string };

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** "race" | "sub:<slug>" | "evo:<slug>" (the `where` of `IRaceDocImage`). */
export function parseArtWhere(where: unknown): TArtTarget | null {
  if (where === 'race') return { kind: 'race' };
  if (typeof where !== 'string') return null;
  const match = /^(sub|evo):(.+)$/.exec(where);
  if (!match || !SLUG.test(match[2]) || match[2].length > 80) return null;
  return { kind: match[1] as 'sub' | 'evo', slug: match[2] };
}

/** Any public https URL can be fetched and stored by the server. */
export const isConvertibleUrl = isPublicHttpsUrl;

/** Uploaded by the app (`/api/images/<id>`), as opposed to an external link. */
export const isStoredArt = (url: string | undefined) =>
  !!url && /^\/api\/images\/[0-9a-f]{24}$/i.test(url);
