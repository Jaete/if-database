'use client';

import type { IHomeBackground, IPoint } from '@/db/home/home';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { HOME_DEFAULTS } from '@/lib/homeContent';
import { useImageWidth } from './useImageWidth';
import UploadImageField from '../../UploadImageField';
import { AlertIcon } from '../../Icons';
import PortalEditorHandles from '../../PortalEditor/handles';
import ImagePanelHandles from './handles';

interface IProps {
  background: IHomeBackground;
  onChange: (change: (current: IHomeBackground) => IHomeBackground) => void;
}

const MIN_WIDTH = 1600;

const FRAMINGS = [
  { key: 'focus', title: 'Enquadramento no computador' },
  { key: 'focusMobile', title: 'Enquadramento no celular' },
] as const;

const AXES = [
  { axis: 'x', label: 'Horizontal' },
  { axis: 'y', label: 'Vertical' },
] as const;

/** Background art and which part of it stays visible when cropped. */
const ImagePanel = ({ background, onChange }: IProps) => {
  const handles = useCssHandles(ImagePanelHandles);
  const shared = useCssHandles(PortalEditorHandles);
  const width = useImageWidth(background.image);
  const original = HOME_DEFAULTS.background;
  const isOriginal = JSON.stringify(background) === JSON.stringify(original);

  const setFocus = (key: 'focus' | 'focusMobile', point: Partial<IPoint>) =>
    onChange((current) => ({
      ...current,
      [key]: { ...current[key], ...point },
    }));

  return (
    <div className={handles.homeEditorImage}>
      <UploadImageField
        id="home-background"
        label="Imagem de fundo"
        value={background.image}
        aspect="wide"
        hint="Paisagem, 2400×1056 ou maior. Até 10 MB, sem animação."
        onChange={(image) => onChange((current) => ({ ...current, image }))}
      />
      {width !== null && width < MIN_WIDTH && (
        <p className={handles.homeEditorImageWarning} role="status">
          <AlertIcon />
          Esta imagem tem {width}px de largura e pode ficar borrada em telas
          grandes. O ideal é 2400px.
        </p>
      )}

      {FRAMINGS.map(({ key, title }) => (
        <fieldset key={key} className={handles.homeEditorFocus}>
          <legend>{title}</legend>
          {AXES.map(({ axis, label }) => (
            <label key={axis} className={handles.homeEditorSlider}>
              <span>{label}</span>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={background[key][axis]}
                onChange={(event) =>
                  setFocus(key, { [axis]: Number(event.target.value) })
                }
              />
              <output>{Math.round(background[key][axis])}</output>
            </label>
          ))}
        </fieldset>
      ))}
      <p className={shared.portalEditorNote}>
        O enquadramento só tem efeito na direção em que a imagem é cortada.
      </p>

      <button
        type="button"
        className={`${shared.portalEditorButton} ${applyModifiers(shared.portalEditorButton, 'secondary')}`}
        disabled={isOriginal}
        onClick={() => onChange(() => original)}
      >
        Voltar à imagem original
      </button>
    </div>
  );
};

export default ImagePanel;
