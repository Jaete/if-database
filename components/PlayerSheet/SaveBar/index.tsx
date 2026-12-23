'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import Spinner from '@/components/Spinner';
import SaveBarHandles from './handles';

interface IProps {
  visible: boolean;
  count: number;
  /** "Raça, Magias +1 −1": o que mudou, em poucas palavras. */
  summary?: string;
  isSaving: boolean;
  error?: string;
  onSave: () => void;
  onDiscard: () => void;
  /** O rótulo do botão primário ("Salvar e aprovar" nos ajustes do narrador). */
  saveLabel?: string;
}

const SaveBar = ({
  visible,
  count,
  summary,
  isSaving,
  error,
  onSave,
  onDiscard,
  saveLabel = 'Salvar alterações',
}: IProps) => {
  const handles = useCssHandles(SaveBarHandles);

  if (!visible) return null;

  return (
    <div className={handles.sheetSaveBar} role="region" aria-label="Alterações">
      <span className={handles.sheetSaveBarCount}>
        {summary ? (
          <>
            <b>Não salvo:</b> {summary}
          </>
        ) : count === 1 ? (
          '1 campo alterado'
        ) : (
          `${count} campos alterados`
        )}
      </span>
      {error && <span className={handles.sheetSaveBarError}>{error}</span>}
      <div className={handles.sheetSaveBarActions}>
        <button
          type="button"
          className={handles.sheetSaveBarDiscard}
          onClick={onDiscard}
          disabled={isSaving}
        >
          Descartar
        </button>
        <button
          type="button"
          className={handles.sheetSaveBarSave}
          onClick={onSave}
          disabled={isSaving}
        >
          {isSaving ? (
            <>
              <Spinner /> Salvando...
            </>
          ) : (
            saveLabel
          )}
        </button>
      </div>
    </div>
  );
};

export default SaveBar;
