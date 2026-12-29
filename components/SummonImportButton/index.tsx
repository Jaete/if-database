'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import SummonImportButtonHandles from './handles';
import '@/styles/components/summonImport.scss';

interface IProps {
  onClick: () => void;
}

const SummonImportButton = ({ onClick }: IProps) => {
  const handles = useCssHandles(SummonImportButtonHandles);

  return (
    <button
      type="button"
      className={handles.summonImportButton}
      onClick={onClick}
    >
      Importar .md
    </button>
  );
};

export default SummonImportButton;
