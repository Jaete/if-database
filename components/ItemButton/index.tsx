'use client';

import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import ItemButtonHandles from './handles';
import '@/styles/components/itemButton.scss';

interface IProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  small?: boolean;
  icon?: ReactNode;
}

/** Botão de texto das telas de itens: gradiente dourado, contorno, fantasma. */
const ItemButton = ({
  variant = 'secondary',
  small = false,
  icon,
  type = 'button',
  className,
  children,
  ...rest
}: IProps) => {
  const handles = useCssHandles(ItemButtonHandles);
  const classes = [
    handles.itemButton,
    applyModifiers(handles.itemButton, variant),
    small ? applyModifiers(handles.itemButton, 'small') : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <button type={type} className={classes} {...rest}>
      {icon}
      {children}
    </button>
  );
};

export default ItemButton;
