'use client';

import type { HomePlateKey, IHomeContent, IPoint } from '@/db/home/home';
import type { INavGroup } from '@/lib/navEntries';
import { useCssHandles } from '@/hooks/useCssHandles';
import { usePlateDrag } from './usePlateDrag';
import { useStage } from './useStage';
import HomeScene from '../../HomeScene';
import { AlertIcon } from '../../Icons';
import StageHandles from './handles';

interface IProps {
  content: IHomeContent;
  groups: readonly INavGroup[];
  /** Logical width of the previewed container. */
  width: number;
  onMove: (key: HomePlateKey, point: IPoint) => void;
}

/** The real scene, scaled to fit, with draggable plates. */
const Stage = ({ content, groups, width, onMove }: IProps) => {
  const handles = useCssHandles(StageHandles);
  const { viewportRef, canvasRef, scale, height, overlaps } = useStage(
    width,
    content,
    groups
  );
  const dragProps = usePlateDrag(content.plates, onMove);
  const narrow = width < 1000;

  return (
    <div className={handles.homeEditorStage}>
      <div
        ref={viewportRef}
        className={handles.homeEditorViewport}
        style={{ height }}
      >
        <div
          ref={canvasRef}
          className={handles.homeEditorCanvas}
          style={{ width, transform: `scale(${scale})` }}
          {...dragProps}
        >
          <HomeScene content={content} groups={groups} editing />
        </div>
      </div>
      <p className={handles.homeEditorStageHint}>
        {narrow
          ? 'No celular as placas viram uma lista, na ordem do menu. Aqui só o enquadramento da imagem muda.'
          : 'Arraste uma placa. Com o teclado: Tab escolhe, as setas movem 0,5 e Shift + seta move 5.'}
        {scale < 1 && ` Prévia a ${Math.round(scale * 100)}%.`}
      </p>
      {overlaps.length > 0 && (
        <p className={handles.homeEditorWarning} role="status">
          <AlertIcon />
          Placas sobrepostas nesta largura: {overlaps.join('; ')}.
        </p>
      )}
    </div>
  );
};

export default Stage;
