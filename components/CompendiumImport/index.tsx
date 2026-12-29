'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import type { TCompendiumKind } from '@/lib/compendiumBatch';
import { compendiumTemplate } from '@/lib/compendiumDoc';
import Modal from '../Modal';
import { useCompendiumImport } from './useCompendiumImport';
import CompendiumImportHandles from './handles';
import '@/styles/components/compendiumImport.scss';

interface IProps {
  kind: TCompendiumKind;
  onClose: () => void;
  /** Called after a write, to reload the list. */
  onDone: () => void;
}

/** Markdown batch: choose a file, check the preview, import. */
const CompendiumImport = ({ kind, onClose, onDone }: IProps) => {
  const handles = useCssHandles(CompendiumImportHandles);
  const { preview, error, busy, pick, apply } = useCompendiumImport(
    kind,
    onDone
  );
  const spells = kind === 'spells';
  const changes = preview ? preview.create.length + preview.update.length : 0;

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={spells ? 'Importar magias (.md)' : 'Importar talentos (.md)'}
    >
      <div className={handles.compendiumImport}>
        <p className={handles.compendiumImportText}>
          Escolha o arquivo em Markdown e confira a prévia. Nada é apagado e
          registro novo sem estado entra como rascunho.{' '}
          <a
            href={`data:text/markdown;charset=utf-8,${encodeURIComponent(compendiumTemplate(kind))}`}
            download={spells ? 'modelo-magias.md' : 'modelo-talentos.md'}
          >
            Baixar modelo
          </a>
        </p>
        <input
          className={handles.compendiumImportFile}
          type="file"
          accept=".md,.markdown,.txt,text/markdown,text/plain"
          aria-label="Arquivo Markdown"
          disabled={busy}
          // The same file, corrected, is read again.
          onClick={(e) => {
            e.currentTarget.value = '';
          }}
          onChange={(e) => pick(e.target.files?.[0])}
        />
        <p className={handles.compendiumImportText} role="status">
          {busy && 'Lendo...'}
          {!busy &&
            preview &&
            `${preview.applied ? 'Importado: ' : 'Prévia: '}${preview.create.length} novo(s), ${preview.update.length} alterado(s), ${preview.unchanged} igual(is), ${preview.errors.length} erro(s).`}
        </p>
        {error && (
          <p className={handles.compendiumImportError} role="alert">
            {error}
          </p>
        )}
        {preview && preview.errors.length > 0 && (
          <ul className={handles.compendiumImportError}>
            {preview.errors.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        )}
        {preview && changes > 0 && (
          <ul className={handles.compendiumImportList}>
            {preview.create.map((name) => (
              <li key={name}>Novo: {name}</li>
            ))}
            {preview.update.map((item) => (
              <li key={item.slug}>
                Altera {item.slug}: {item.fields.join(', ')}
              </li>
            ))}
          </ul>
        )}
        <div className={handles.compendiumImportActions}>
          <button
            type="button"
            className={handles.compendiumImportButton}
            onClick={onClose}
          >
            {preview?.applied ? 'Fechar' : 'Cancelar'}
          </button>
          <button
            type="button"
            className={`${handles.compendiumImportButton} ${handles.compendiumImportConfirm}`}
            disabled={
              busy ||
              !preview ||
              preview.applied ||
              preview.errors.length > 0 ||
              changes === 0
            }
            onClick={apply}
          >
            Importar
          </button>
        </div>
      </div>
    </Modal>
  );
};

export default CompendiumImport;
