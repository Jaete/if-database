'use client';

import { useEffect, useRef } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import LevelUpButton from '@/components/LevelUpButton';
import Spinner from '@/components/Spinner';
import { useCreation } from '../CreationContext';
import CreationLoadingHandles from './handles';
import '@/styles/components/creation.scss';

/** The creation screen or the review, opened before the draft arrived. */
const CreationLoading = () => {
  const handles = useCssHandles(CreationLoadingHandles);
  const { failed, forbidden, retryLoad, close } = useCreation();
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    rootRef.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault();
        close();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [close]);

  return (
    <div
      ref={rootRef}
      tabIndex={-1}
      className={handles.crLoading}
      role="dialog"
      aria-label="Criação da ficha"
    >
      {failed || forbidden ? (
        <p role="alert">
          {forbidden
            ? 'Você não pode ver o rascunho desta ficha.'
            : 'Não foi possível carregar o rascunho.'}
        </p>
      ) : (
        <Spinner>Carregando o rascunho…</Spinner>
      )}
      {failed && (
        <LevelUpButton variant="primary" onClick={retryLoad}>
          Tentar de novo
        </LevelUpButton>
      )}
      <LevelUpButton variant="ghost" onClick={close}>
        Voltar à ficha
      </LevelUpButton>
    </div>
  );
};

export default CreationLoading;
