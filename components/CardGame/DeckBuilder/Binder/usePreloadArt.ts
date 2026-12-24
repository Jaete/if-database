// Warms the art of the spreads next to the open one, so a turned page does not
// land blank. Same URLs GameCard asks for.
import { useEffect } from 'react';
import { getImageProps } from 'next/image';
import type { TCardArtMap } from '@/lib/cardArt';
import type { ICardDef } from '@/lib/cardGame/types';

export const usePreloadArt = (cards: ICardDef[], artMap: TCardArtMap) => {
  const urls = cards.flatMap((card) => {
    if (!card.art || !('monsterSlug' in card.art)) return [];
    const entry = artMap[card.art.monsterSlug];
    const src = entry?.[card.art.variant] ?? entry?.image ?? entry?.icon;
    return src ? [src] : [];
  });
  const key = urls.join(' ');

  useEffect(() => {
    if (!key) return;
    key.split(' ').forEach((src) => {
      const { props } = getImageProps({
        src,
        alt: '',
        fill: true,
        sizes: '240px',
      });
      const image = new window.Image();
      image.sizes = props.sizes ?? '';
      image.srcset = props.srcSet ?? '';
      image.src = props.src;
    });
  }, [key]);
};
