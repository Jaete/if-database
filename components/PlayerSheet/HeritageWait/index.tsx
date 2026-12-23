'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import Spinner from '../../Spinner';
import { useHeritage } from '../HeritageContext';
import HeritageWaitHandles from './handles';
import '@/styles/components/heritageWait.scss';

/** The wait for, or the failure of, what only owner and staff see. */
const HeritageWait = () => {
  const handles = useCssHandles(HeritageWaitHandles);
  const { status, retry } = useHeritage();

  if (status === 'loading') {
    return (
      <div className={handles.sheetHeritageWait}>
        <Spinner>Lendo pontos e avisos da mistura…</Spinner>
      </div>
    );
  }
  if (status !== 'failed') return null;
  return (
    <div className={handles.sheetHeritageWait} role="alert">
      <span>Pontos e avisos da mistura não carregaram.</span>
      <button type="button" onClick={retry}>
        Tentar de novo
      </button>
    </div>
  );
};

export default HeritageWait;
