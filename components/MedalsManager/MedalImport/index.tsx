'use client';

import { useCallback, useRef, useState, type DragEvent } from 'react';
import { DEFAULT_MEDAL_ICON, type IMedalView } from '@/lib/medal';
import { MEDAL_IMPORT_MAX } from '@/lib/medalImport';
import { MEDAL_DOC_TEMPLATE } from '@/lib/medalImportTemplate';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { useMedalImport, type TImportStatus } from './useMedalImport';
import { CopyIcon, DownloadIcon, UploadIcon } from '../../Icons';
import ImageField from '../../ImageField';
import MedalBadge from '../../MedalBadge';
import MedalsManagerHandles from '../handles';
import MedalImportHandles from './handles';

interface IProps {
  medals: IMedalView[];
  onImported: (medals: IMedalView[]) => void;
  onDone: () => void;
}

const STATUS_LABEL: Record<TImportStatus, string> = {
  new: 'Nova',
  exists: 'Já existe',
  problem: 'Com problema',
};

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/** Many medals from one markdown document. */
const MedalImport = ({ medals, onImported, onDone }: IProps) => {
  const handles = useCssHandles(MedalImportHandles);
  const shared = useCssHandles(MedalsManagerHandles);
  const imp = useMedalImport(medals, onImported);
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [copied, setCopied] = useState('');
  // Row icons still on their way: importing now would leave them behind.
  const [uploads, setUploads] = useState(0);
  const trackUpload = useCallback(
    (uploading: boolean) => setUploads((n) => n + (uploading ? 1 : -1)),
    []
  );
  const button = (variant: 'primary' | 'secondary') =>
    `${shared.medalsButton} ${applyModifiers(shared.medalsButton, variant)}`;

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    const file = event.dataTransfer.files[0];
    if (file) void imp.readFile(file);
  };

  const download = () => {
    const url = URL.createObjectURL(
      new Blob([MEDAL_DOC_TEMPLATE], { type: 'text/markdown;charset=utf-8' })
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = 'modelo-medalhas.md';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(MEDAL_DOC_TEMPLATE);
      setCopied('Modelo copiado.');
    } catch {
      setCopied('Não consegui copiar. Use “Baixar modelo”.');
    }
  };

  if (imp.result) {
    const { created, updated, ignored } = imp.result;
    return (
      <div className={handles.medalImport}>
        <p className={handles.medalImportSummary} role="status">
          {plural(created, 'medalha criada', 'medalhas criadas')},{' '}
          {plural(updated, 'atualizada', 'atualizadas')} e{' '}
          {plural(ignored, 'ignorada', 'ignoradas')}.
        </p>
        <div className={handles.medalImportFoot}>
          <button type="button" className={button('primary')} onClick={onDone}>
            Ver as medalhas
          </button>
          <button
            type="button"
            className={button('secondary')}
            onClick={imp.reset}
          >
            Importar outro documento
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={handles.medalImport}>
      <p className={shared.medalsLead}>
        Envie um documento em Markdown com até {MEDAL_IMPORT_MAX} medalhas.{' '}
        <b>Nada é gravado antes de você confirmar.</b>
      </p>
      {imp.error && (
        <p className={handles.medalImportError} role="alert">
          {imp.error}
        </p>
      )}

      {!imp.doc ? (
        <>
          <div className={handles.medalImportPick}>
            <button
              type="button"
              className={`${handles.medalImportDrop}${
                over
                  ? ` ${applyModifiers(handles.medalImportDrop, 'over')}`
                  : ''
              }`}
              onClick={() => input.current?.click()}
              onDragOver={(event) => {
                event.preventDefault();
                setOver(true);
              }}
              onDragLeave={() => setOver(false)}
              onDrop={onDrop}
            >
              <UploadIcon />
              <strong>Escolher arquivo</strong>
              <span>.md ou .txt, ou arraste para cá</span>
            </button>
            <input
              ref={input}
              type="file"
              hidden
              accept=".md,.markdown,.txt,text/markdown,text/plain"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) void imp.readFile(file);
              }}
            />
            <span className={handles.medalImportOr} aria-hidden="true">
              ou
            </span>
            <div className={handles.medalImportPaste}>
              <label htmlFor="medal-import-text">Ou cole o texto</label>
              <textarea
                id="medal-import-text"
                spellCheck={false}
                value={imp.pasted}
                onChange={(event) => imp.setPasted(event.target.value)}
              />
              <button
                type="button"
                className={button(imp.pasted.trim() ? 'primary' : 'secondary')}
                disabled={!imp.pasted.trim()}
                onClick={() => imp.read(imp.pasted)}
              >
                Ler texto colado
              </button>
            </div>
          </div>
          <div className={handles.medalImportLinks}>
            <button
              type="button"
              className={button('secondary')}
              onClick={download}
            >
              <DownloadIcon />
              Baixar modelo
            </button>
            <button
              type="button"
              className={button('secondary')}
              onClick={copy}
            >
              <CopyIcon />
              Copiar modelo
            </button>
            <span className={handles.medalImportCopied} role="status">
              {copied}
            </span>
          </div>
        </>
      ) : (
        <>
          {imp.existingCount > 0 && (
            <label className={handles.medalImportOption}>
              <input
                type="checkbox"
                checked={imp.updateExisting}
                disabled={imp.saving || uploads > 0}
                onChange={(event) =>
                  imp.setUpdateExisting(event.target.checked)
                }
              />
              Atualizar as que já existem ({imp.existingCount})
            </label>
          )}
          <ul className={handles.medalImportRows}>
            {imp.rows.map(({ item, status, icon, existing }) => {
              const writes =
                status === 'new' || (status === 'exists' && imp.updateExisting);
              const shown = writes
                ? (icon ?? existing?.icon ?? DEFAULT_MEDAL_ICON)
                : status === 'exists'
                  ? existing?.icon
                  : item.icon;
              const thumb = (
                <span className={handles.medalImportThumb}>
                  <MedalBadge icon={shown} />
                </span>
              );
              return (
                <li key={item.line} className={handles.medalImportRow}>
                  {!writes && thumb}
                  <div className={handles.medalImportText}>
                    <p className={handles.medalImportTitle}>
                      {item.title || `Sem título (linha ${item.line})`}
                    </p>
                    <p className={handles.medalImportDescription}>
                      {item.description}
                    </p>
                    {item.problems.map((problem) => (
                      <p
                        key={`${problem.line}-${problem.message}`}
                        className={handles.medalImportProblem}
                      >
                        Linha {problem.line}: {problem.message}
                      </p>
                    ))}
                    {writes && (
                      <span className={handles.medalImportIcon}>
                        <ImageField
                          value={icon ?? ''}
                          onChange={(url) => imp.setIcon(item.line, url)}
                          aspect="square"
                          allowExternal={false}
                          uploadUrl="/api/images?use=medal"
                          thumb={thumb}
                          subject={item.title}
                          onUploadingChange={trackUpload}
                        />
                      </span>
                    )}
                  </div>
                  <span
                    className={`${handles.medalImportStatus} ${applyModifiers(handles.medalImportStatus, status)}`}
                  >
                    {STATUS_LABEL[status]}
                  </span>
                </li>
              );
            })}
          </ul>
          <div className={handles.medalImportFoot}>
            <button
              type="button"
              className={button('primary')}
              disabled={imp.saving || uploads > 0 || !imp.writable}
              onClick={() => void imp.confirm()}
            >
              {imp.saving
                ? 'Importando…'
                : imp.writable
                  ? `Importar ${plural(imp.writable, 'medalha', 'medalhas')}`
                  : 'Nada para importar'}
            </button>
            <button
              type="button"
              className={button('secondary')}
              disabled={imp.saving || uploads > 0}
              onClick={imp.reset}
            >
              Enviar outro documento
            </button>
          </div>
        </>
      )}
    </div>
  );
};

export default MedalImport;
