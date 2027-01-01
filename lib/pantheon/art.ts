import type IDeity from '../../db/deities/deity';
import { isUploadedImageUrl } from '../imageUrl';

type TArt = Pick<IDeity, 'image' | 'art'>;

/** The stored copy, as long as it was made from the art the record holds. */
export function currentDeityArt({ image, art }: TArt) {
  return art && art.from === image && isUploadedImageUrl(art.src)
    ? art.src
    : undefined;
}

/**
 * Where the screens load a deity's art from. Without a current copy it is the
 * route that makes one, so a new deity or a changed art needs no extra step.
 */
export function deityArt(slug: string, deity: TArt) {
  if (!deity.image || isUploadedImageUrl(deity.image)) return deity.image;
  return currentDeityArt(deity) ?? `/api/deities/${slug}/art`;
}
