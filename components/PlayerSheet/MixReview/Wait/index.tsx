'use client';

import { useEffect, useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import LevelUpButton from '@/components/LevelUpButton';
import Spinner from '@/components/Spinner';
import MixReviewHandles from '../handles';

interface IProps {
  failed: boolean;
  onRetry: () => void;
  onBack: () => void;
}

/** After this long the wait says it is taking more than usual. */
const SLOW_MS = 8000;

const Wait = ({ failed, onRetry, onBack }: IProps) => {
  const handles = useCssHandles(MixReviewHandles);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (failed) return;
    const timer = window.setTimeout(() => setSlow(true), SLOW_MS);
    return () => {
      window.clearTimeout(timer);
      setSlow(false);
    };
  }, [failed]);

  if (failed) {
    return (
      <div className={handles.mixRevError} role="alert">
        <h3>A mestiçagem não abriu</h3>
        <p>O servidor não respondeu. A ficha não mudou.</p>
        <LevelUpButton onClick={onRetry}>Tentar de novo</LevelUpButton>
        <LevelUpButton onClick={onBack}>Voltar à ficha</LevelUpButton>
      </div>
    );
  }
  return (
    <div className={handles.mixRevWait}>
      <div className={handles.mixRevRun} aria-hidden="true" />
      <Spinner>
        {slow
          ? 'Ainda buscando a mestiçagem… Está demorando mais que o normal. A ficha não mudou.'
          : 'Buscando a mestiçagem e as raças de origem…'}
      </Spinner>
      <div className={handles.mixRevSkeletons} aria-hidden="true">
        <span className={handles.mixRevSkeleton} />
        <span className={handles.mixRevSkeleton} />
      </div>
    </div>
  );
};

export default Wait;
