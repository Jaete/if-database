'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { isImageUrl } from '@/lib/imageUrl';
import ItemIconHandles from './handles';
import '@/styles/components/itemIcon.scss';

interface IProps {
  // Ícone próprio do item; sem ele vale o banner da categoria.
  icon: string | null;
  fallback: string | null;
  size?: 'sm' | 'md' | 'lg' | 'book';
}

/** Miniatura do item: o ícone enviado pela staff ou a arte da categoria. */
const ItemIcon = ({ icon, fallback, size = 'sm' }: IProps) => {
  const handles = useCssHandles(ItemIconHandles);
  const src = icon && isImageUrl(icon) ? icon : fallback;
  return (
    <span
      className={`${handles.itemIcon} ${applyModifiers(handles.itemIcon, size)}${
        icon ? ` ${applyModifiers(handles.itemIcon, 'own')}` : ''
      }`}
      style={
        src && isImageUrl(src)
          ? { backgroundImage: `url(${JSON.stringify(src)})` }
          : undefined
      }
      aria-hidden="true"
    />
  );
};

export default ItemIcon;
