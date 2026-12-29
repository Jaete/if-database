'use client';

import { useId } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { plural } from '@/lib/plural';
import Modal from '../Modal';
import Report from './Report';
import { useSummonImport } from './useSummonImport';
import SummonImportHandles from './handles';
import '@/styles/components/summonImport.scss';

interface IProps {
  onClose: () => void;
}

/** Choose a sheet, check what was read, open it in the form. Saves nothing. */
const SummonImport = ({ onClose }: IProps) => {
  const handles = useCssHandles(SummonImportHandles);
  const { use, error, preview, loading, unsaved, pick, open } =
    useSummonImport(onClose);
  const fileId = useId();
  const errorId = useId();

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={use === 'animal' ? 'Importar animal' : 'Importar invocação'}
    >
      <div className={handles.summonImport}>
        <p className={handles.summonImportIntro}>
          Escolha a ficha em Markdown. Nada é gravado aqui: depois de conferir,
          salve pelo formulário.
        </p>
        <div className={handles.summonImportField}>
          <label htmlFor={fileId}>
            Arquivo da ficha (.md, .markdown ou .txt, até 512 KB)
          </label>
          <input
            id={fileId}
            className={handles.summonImportFile}
            type="file"
            accept=".md,.markdown,.txt,text/markdown,text/plain"
            data-autofocus
            aria-describedby={error ? errorId : undefined}
            aria-invalid={error ? true : undefined}
            // The same file, corrected, is read again.
            onClick={(e) => {
              e.currentTarget.value = '';
            }}
            onChange={(e) => pick(e.target.files?.[0])}
          />
          {error && (
            <p id={errorId} className={handles.summonImportError} role="alert">
              {error}
            </p>
          )}
        </div>
        {/* Always mounted: a live region has to exist before its text. */}
        <p className={handles.summonImportStatus} role="status">
          {preview &&
            `Ficha lida: ${preview.summon.name}, ${plural(preview.warnings.length, 'aviso', 'avisos')}.`}
        </p>
        {preview && (
          <Report
            summon={preview.summon}
            warnings={preview.warnings}
            registered={preview.match?.name}
            published={preview.match?.status === 'published'}
            refused={preview.refused}
            waiting={loading}
            unsaved={unsaved}
            onOpen={open}
          />
        )}
        <button
          type="button"
          className={handles.summonImportCancel}
          onClick={onClose}
        >
          Cancelar
        </button>
      </div>
    </Modal>
  );
};

export default SummonImport;
