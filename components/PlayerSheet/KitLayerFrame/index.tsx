'use client';

import { useEffect, type ReactNode } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { ArrowLeftIcon } from '../../Icons';
import GrantXpLayerHandles from '../GrantXpLayer/handles';
import KitFlowHandles from '../KitFlow/handles';
import { useLevelUp } from '../LevelUpContext';

/** The bar and the body every one of these layers has. */
const KitLayerFrame = ({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) => {
  const bar = useCssHandles(GrantXpLayerHandles);
  const handles = useCssHandles(KitFlowHandles);
  const { close } = useLevelUp();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      // A modal on top keeps its own Escape.
      if (document.querySelector('.modal--open')) return;
      event.preventDefault();
      close();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [close]);

  return (
    <div
      className={bar.luLayer}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      tabIndex={-1}
      ref={(node) => {
        if (node && !node.contains(document.activeElement)) {
          node.focus({ preventScroll: true });
        }
      }}
    >
      <div className={bar.luLayerBar}>
        <button type="button" className={bar.luLayerBack} onClick={close}>
          <ArrowLeftIcon />
          <span>Voltar à ficha</span>
        </button>
        <span className={bar.luLayerFor}>
          <b>{title}</b>
        </span>
      </div>
      <div className={handles.kfLayerBody}>{children}</div>
    </div>
  );
};

export default KitLayerFrame;
