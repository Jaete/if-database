'use client';

import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import ItemButtonHandles from './handles';
import '@/styles/components/itemButton.scss';

interface IProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  // Nome acessível: o botão só tem ícone.
  label: string;
  danger?: boolean;
  children: ReactNode;
}

/** Botão quadrado só com ícone (editar, excluir, subir, descer, fechar). */
const ItemIconButton = ({
  label,
  danger = false,
  type = 'button',
  className,
  children,
  ...rest
}: IProps) => {
  const handles = useCssHandles(ItemButtonHandles);
  const classes = [
    handles.itemIconButton,
    danger ? applyModifiers(handles.itemIconButton, 'danger') : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <button
      type={type}
      className={classes}
      aria-label={label}
      title={label}
      {...rest}
    >
      {children}
    </button>
  );
};

export default ItemIconButton;
