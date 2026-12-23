'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import InlineNotice from '../../InlineNotice';
import Spinner from '../../Spinner';
import CategoryLegendHandles from './handles';
import '@/styles/components/categoryLegend.scss';

interface IProps {
  failed: boolean;
  loading: boolean;
  onRetry: () => void;
}

/** Key of the category badges, or why they are not there yet. Staff only. */
const CategoryLegend = ({ failed, loading, onRetry }: IProps) => {
  const handles = useCssHandles(CategoryLegendHandles);

  if (loading) {
    return (
      <p className={handles.raceCategoryKey}>
        <Spinner>Buscando a classificação…</Spinner>
      </p>
    );
  }
  if (failed) {
    return (
      <div className={handles.raceCategoryKey}>
        <InlineNotice tone="error">
          <b>A classificação não carregou.</b> As habilidades abaixo estão
          completas.
        </InlineNotice>
        <button
          type="button"
          className={handles.raceCategoryRetry}
          onClick={onRetry}
        >
          Tentar de novo
        </button>
      </div>
    );
  }
  return (
    <p className={handles.raceCategoryKey}>
      <b>No Mestiço</b>
      <span>◆ é o custo em pontos. Só a staff vê estes selos.</span>
    </p>
  );
};

export default CategoryLegend;
