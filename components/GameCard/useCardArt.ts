'use client';

import { useState } from 'react';
import type { ICardDef } from '@/lib/cardGame/types';
import type { TCardArtMap } from '@/lib/cardArt';

/** The image to show, falling back to the other variant when one breaks. */
export const useCardArt = (card?: ICardDef, artMap?: TCardArtMap) => {
  const [failed, setFailed] = useState<string[]>([]);
  const art = card?.art;
  let candidates: (string | undefined)[] = [];
  if (art && 'monsterSlug' in art) {
    const entry = artMap?.[art.monsterSlug];
    candidates =
      art.variant === 'icon'
        ? [entry?.icon, entry?.image]
        : [entry?.image, entry?.icon];
  }
  const src = candidates.find(
    (url): url is string => !!url && !failed.includes(url)
  );

  return {
    src,
    glyph: art && 'glyph' in art ? art.glyph : undefined,
    onError: () => {
      if (src) setFailed((list) => [...list, src]);
    },
  };
};
