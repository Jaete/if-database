import Deity from '../db/deities/deities';
import type IDeity from '../db/deities/deity';
import { isUploadedImageUrl, uploadedImageId } from '../lib/imageUrl';
import { currentDeityArt } from '../lib/pantheon/art';
import { createImage, deleteUnreferencedImages } from './image.service';

const MAX_SIDE = 1000;
const FETCH_TIMEOUT_MS = 15_000;

// Several visitors can ask for the same missing copy at once.
const pending = new Map<string, Promise<string | undefined>>();

async function makeCopy(slug: string) {
  const deity = await Deity.findOne({ slug })
    .select('image art')
    .lean<Pick<IDeity, 'image' | 'art'>>();
  const image = deity?.image;
  // An image sent to the app is already reduced and stored.
  if (!deity || !image || isUploadedImageUrl(image)) return image;
  const current = currentDeityArt(deity);
  if (current) return current;

  try {
    const response = await fetch(image, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!response.ok) return image;
    const { id } = await createImage(
      Buffer.from(await response.arrayBuffer()),
      'deity-art',
      { maxSide: MAX_SIDE }
    );
    const src = `/api/images/${id}`;
    // The copy is not an edit of the deity: `updatedAt` stays.
    await Deity.updateOne(
      { slug },
      { $set: { art: { src, from: image } } },
      { timestamps: false }
    );
    const old = uploadedImageId(deity.art?.src);
    if (old) await deleteUnreferencedImages([old]);
    return src;
  } catch (error) {
    console.error(`Arte de ${slug}: a cópia reduzida falhou`, error);
    return image;
  }
}

/**
 * The address to show a deity's art from, making the reduced copy in the
 * database if it is missing or the art changed. Falls back to the original.
 */
export function ensureDeityArt(slug: string) {
  let copy = pending.get(slug);
  if (!copy) {
    copy = makeCopy(slug).finally(() => pending.delete(slug));
    pending.set(slug, copy);
  }
  return copy;
}
