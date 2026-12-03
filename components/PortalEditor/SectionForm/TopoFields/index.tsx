'use client';

import {
  PORTAL_LIST_MAX,
  PORTAL_LIST_MIN,
  PORTAL_TEXT,
} from '@/lib/portalLimits';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { PortalEditorApi } from '../../usePortalEditor';
import { getIn, portalFieldId } from '../../paths';
import LinesField from '../../../LinesField';
import TextField from '../../../TextField';
import UploadImageField from '../../../UploadImageField';
import SectionFormHandles from '../handles';

interface IProps {
  editor: PortalEditorApi;
}

const IMAGE_HINT = 'PNG, JPG ou WEBP, até 10 MB. O app converte e reduz.';

/** Topo e hero: logo, nome ao lado, imagem, selo e as frases. */
const TopoFields = ({ editor }: IProps) => {
  const handles = useCssHandles(SectionFormHandles);
  const { content } = editor;
  const text = (path: string) => (getIn(content, path) as string) ?? '';
  const lines = content!.hero.lines;

  return (
    <div className={handles.portalEditorCard}>
      <div className={handles.portalEditorGrid}>
        <UploadImageField
          id={portalFieldId('logo')}
          label="Logo"
          aspect="wide"
          hint={IMAGE_HINT}
          value={text('logo')}
          onChange={(value) => editor.edit('logo', value)}
          error={editor.errorOf('logo')}
        />
        <TextField
          id={portalFieldId('eyebrow')}
          label="Nome ao lado do logo"
          max={PORTAL_TEXT.short * 2}
          value={text('eyebrow')}
          onChange={(value) => editor.edit('eyebrow', value)}
          error={editor.errorOf('eyebrow')}
        />
        <div className={handles.portalEditorFull}>
          <UploadImageField
            id={portalFieldId('hero.image')}
            label="Imagem do hero"
            aspect="wide"
            hint={IMAGE_HINT}
            value={text('hero.image')}
            onChange={(value) => editor.edit('hero.image', value)}
            error={editor.errorOf('hero.image')}
          />
        </div>
        <div className={handles.portalEditorFull}>
          <TextField
            id={portalFieldId('hero.label')}
            label="Selo acima da frase"
            max={PORTAL_TEXT.label}
            value={text('hero.label')}
            onChange={(value) => editor.edit('hero.label', value)}
            error={editor.errorOf('hero.label')}
          />
        </div>
        <div className={handles.portalEditorFull}>
          <LinesField
            id={portalFieldId('hero.lines')}
            label="Frases do hero"
            values={lines}
            min={PORTAL_LIST_MIN.heroLines}
            max={PORTAL_LIST_MAX.heroLines}
            maxLength={PORTAL_TEXT.heroLine}
            addLabel="Adicionar frase"
            lineLabel={(index) =>
              index === 0 ? 'Frase principal' : 'Frase de apoio'
            }
            lineError={(index) => editor.errorOf(`hero.lines.${index}`)}
            error={editor.errorOf('hero.lines')}
            onChange={(next) => editor.edit('hero.lines', next)}
          />
        </div>
      </div>
    </div>
  );
};

export default TopoFields;
