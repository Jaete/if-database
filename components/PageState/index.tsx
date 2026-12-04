'use client';

import type { ReactNode } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import PageStateHandles from './handles';
import '@/styles/components/pageState.scss';

interface IProps {
  /** Ícone do círculo (um dos componentes de `components/Icons`). */
  icon: ReactNode;
  title: string;
  text?: string;
  /** `error` pinta o ícone de vermelho e anuncia o estado ao leitor de tela. */
  tone?: 'neutral' | 'error';
  /** Ações abaixo do texto (botão ou link). */
  children?: ReactNode;
}

/** Cartão centrado de estado de página: sem acesso, anônimo, erro de carga. */
const PageState = ({
  icon,
  title,
  text,
  tone = 'neutral',
  children,
}: IProps) => {
  const handles = useCssHandles(PageStateHandles);
  const isError = tone === 'error';

  return (
    <div className={handles.pageState} role={isError ? 'alert' : undefined}>
      <span
        className={`${handles.pageStateIcon}${
          isError ? ` ${applyModifiers(handles.pageStateIcon, 'error')}` : ''
        }`}
      >
        {icon}
      </span>
      <h1 className={handles.pageStateTitle}>{title}</h1>
      {text && <p className={handles.pageStateText}>{text}</p>}
      {children && <div className={handles.pageStateActions}>{children}</div>}
    </div>
  );
};

export default PageState;
