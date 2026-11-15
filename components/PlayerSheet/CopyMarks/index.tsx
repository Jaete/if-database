'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import CopyMarksHandles from './handles';

interface IProps {
  refine?: number;
  /** A cópia veio de um item que saiu do catálogo. */
  gone?: boolean;
}

/** As marcas de uma cópia: o refino (+N) e "fora do catálogo". */
const CopyMarks = ({ refine = 0, gone = false }: IProps) => {
  const handles = useCssHandles(CopyMarksHandles);
  if (!refine && !gone) return null;
  return (
    <>
      {refine > 0 && (
        <span className={handles.sheetMarkRefine} title={`Refino +${refine}`}>
          +{refine}
        </span>
      )}
      {gone && (
        <span
          className={handles.sheetMarkGone}
          title="O item saiu do catálogo. A ficha guarda a cópia completa."
        >
          fora do catálogo
        </span>
      )}
    </>
  );
};

export default CopyMarks;
