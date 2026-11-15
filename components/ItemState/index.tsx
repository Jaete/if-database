'use client';

import type { ReactNode } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import ItemStateHandles from './handles';
import '@/styles/components/itemState.scss';

interface IProps {
  title: string;
  children: ReactNode;
  actions?: ReactNode;
}

/** Estado vazio ou sem resultados: um ◆, o título, a explicação e a saída. */
const ItemState = ({ title, children, actions }: IProps) => {
  const handles = useCssHandles(ItemStateHandles);
  return (
    <div className={handles.itemState}>
      <span className={handles.itemStateOrn} aria-hidden="true">
        ◆
      </span>
      <h3>{title}</h3>
      <p>{children}</p>
      {actions && <div className={handles.itemStateActions}>{actions}</div>}
    </div>
  );
};

export default ItemState;
