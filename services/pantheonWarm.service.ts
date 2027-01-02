import { THUMB_WIDTHS, uploadedImageId } from '../lib/imageUrl';
import { getImageVariant } from './image.service';
import { getDeityPage, getPantheonGroups } from './pantheon.service';

// The widths a card and a deity's art are asked at on a 1x screen.
const [CARD, ART] = THUMB_WIDTHS;

let warming: Promise<void> | undefined;

async function warm() {
  const groups = await getPantheonGroups();
  // One at a time: this must not crowd out the visitor who triggered it.
  for (const { slug, page } of groups.flatMap((group) => group.deities)) {
    if (!page) continue;
    await getDeityPage(slug);
    const id = uploadedImageId(page.image);
    if (!id) continue;
    await getImageVariant(id, CARD);
    await getImageVariant(id, ART);
  }
}

/** Fills the Pantheon caches once per server start. */
export function warmPantheon() {
  warming ??= warm().catch((error) => {
    warming = undefined;
    console.error('Panteão: o aquecimento do cache falhou', error);
  });
  return warming;
}
