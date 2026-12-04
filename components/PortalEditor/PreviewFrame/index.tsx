'use client';

import { useEffect, useRef, useState } from 'react';
import { blockIdOfScreen } from '../sections';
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

const SEND_DELAY_MS = 120;

/**
 * Prévia da home: o iframe de `/embed/portal/previa`. Ele abre com o rascunho
 * salvo e, a partir daí, recebe o formulário por `postMessage` (só entre
 * janelas da mesma origem), então muda ao vivo enquanto se digita. O portal é
 * desenhado na largura escolhida e reduzido para caber.
 */
const PreviewFrame = ({ editor }: IProps) => {
  const handles = useCssHandles(PreviewFrameHandles);
  const shared = useCssHandles(PortalEditorHandles);
  const boxRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const frameRef = useRef<HTMLIFrameElement>(null);
  // Counts the frame's "ready" messages: every (re)load must get the form again.
  const [ready, setReady] = useState(0);
  const width = editor.previewWidth;
  const { content, screen } = editor;
  const focusId = blockIdOfScreen(screen);

  const send = (message: Record<string, unknown>) =>
    frameRef.current?.contentWindow?.postMessage(
      message,
      window.location.origin
    );

  // The frame says when its listener is up (it also reloads on "Atualizar").
  useEffect(() => {
    const listener = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.source !== frameRef.current?.contentWindow) return;
      const data: unknown = event.data;
      if (
        typeof data === 'object' &&
        data !== null &&
        (data as { type?: unknown }).type === 'portal-preview:ready'
      ) {
        setReady((count) => count + 1);
      }
    };
    window.addEventListener('message', listener);
    return () => window.removeEventListener('message', listener);
  }, []);

  // The form goes to the frame a moment after the last keystroke.
  useEffect(() => {
    if (ready === 0 || !content) return;
    const timer = window.setTimeout(
      () => send({ type: 'portal-preview:content', content }),
      SEND_DELAY_MS
    );
    return () => window.clearTimeout(timer);
  }, [ready, content]);

  // The block selected in the tree comes into view in the preview.
  useEffect(() => {
    if (ready > 0 && focusId)
      send({ type: 'portal-preview:focus', id: focusId });
  }, [ready, focusId]);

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
            ? `Recarregada às ${timeOf(editor.previewAt)}`
            : ready > 0
              ? null
              : 'Carregando…'}
          {ready > 0 && (
            <span className={handles.portalEditorPreviewLive}>ao vivo</span>
          )}
        </span>
      </div>
      <div ref={boxRef} className={handles.portalEditorPreviewBox}>
        <div
          className={handles.portalEditorPreviewScaler}
          style={{ width: width * scale, height: box.height }}
        >
          <iframe
            ref={frameRef}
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
        A prévia acompanha o que você digita, mesmo antes de salvar. A home já
        corta as listas no limite, então o corte fica visível.
      </p>
    </section>
  );
};

export default PreviewFrame;
