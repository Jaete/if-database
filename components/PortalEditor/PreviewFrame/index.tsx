'use client';

import { useEffect, useRef, useState } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { PortalEditorApi } from '../usePortalEditor';
import { SyncIcon } from '../../Icons';
import PortalEditorHandles from '../handles';
import PreviewFrameHandles from './handles';

interface IProps {
  editor: PortalEditorApi;
}

const WIDTHS = [1200, 936, 400] as const;

const timeOf = (date: Date) =>
  date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

/**
 * Prévia da home: o iframe de `/embed/portal/previa`, que mostra o rascunho
 * SALVO. O portal é desenhado na largura escolhida e reduzido para caber.
 */
const PreviewFrame = ({ editor }: IProps) => {
  const handles = useCssHandles(PreviewFrameHandles);
  const shared = useCssHandles(PortalEditorHandles);
  const boxRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const width = editor.previewWidth;

  useEffect(() => {
    const element = boxRef.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      setBox({
        width: entry.contentRect.width,
        height: entry.contentRect.height,
      });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const scale = box.width > 0 ? Math.min(1, box.width / width) : 1;
  const stale = editor.dirty;

  return (
    <section className={handles.portalEditorPreview} aria-label="Prévia">
      <div className={handles.portalEditorPreviewBar}>
        <div className={handles.portalEditorPreviewControls}>
          <div
            className={handles.portalEditorPreviewWidths}
            role="group"
            aria-label="Largura da prévia"
          >
            {WIDTHS.map((option) => (
              <button
                key={option}
                type="button"
                className={handles.portalEditorPreviewWidth}
                aria-pressed={width === option}
                onClick={() => editor.setPreviewWidth(option)}
              >
                {option}
              </button>
            ))}
          </div>
          <button
            type="button"
            className={`${shared.portalEditorButton} ${applyModifiers(shared.portalEditorButton, 'secondary')} ${applyModifiers(shared.portalEditorButton, 'sm')}`}
            onClick={editor.refreshPreview}
          >
            <SyncIcon />
            Atualizar prévia
          </button>
        </div>
        <span className={handles.portalEditorPreviewStamp} aria-live="polite">
          {editor.previewAt
            ? `Atualizada às ${timeOf(editor.previewAt)}`
            : 'Carregada com a página'}
          {stale && (
            <span className={handles.portalEditorPreviewStale}>
              desatualizada
            </span>
          )}
        </span>
      </div>
      <div ref={boxRef} className={handles.portalEditorPreviewBox}>
        <div
          className={handles.portalEditorPreviewScaler}
          style={{ width: width * scale, height: box.height }}
        >
          <iframe
            key={editor.previewKey}
            className={handles.portalEditorPreviewFrame}
            title={`Prévia do portal em ${width}px`}
            src={`/embed/portal/previa?tema=${editor.previewTheme}`}
            style={{
              width,
              height: box.height / scale,
              transform: `scale(${scale})`,
            }}
          />
        </div>
      </div>
      <p className={handles.portalEditorPreviewNote}>
        Mostra o rascunho salvo: o que está só no formulário aparece depois de
        salvar. A home já corta as listas no limite, então o corte fica visível.
      </p>
    </section>
  );
};

export default PreviewFrame;
