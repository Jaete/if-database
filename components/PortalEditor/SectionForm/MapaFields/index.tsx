'use client';

import {
  PORTAL_LIST_MAX,
  PORTAL_LIST_MIN,
  PORTAL_TEXT,
} from '@/lib/portalLimits';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { PortalEditorApi } from '../../usePortalEditor';
import { portalAnchorSuggestions } from '../../sections';
import { getIn, portalFieldId } from '../../paths';
import LinesField from '../../../LinesField';
import LinkField from '../../../LinkField';
import TextField from '../../../TextField';
import UploadImageField from '../../../UploadImageField';
import SectionFormHandles from '../handles';

interface IProps {
  editor: PortalEditorApi;
  /** Path of the block: `rows.N.blocks.M`. */
  base: string;
}

const IMAGE_HINT = 'PNG, JPG ou WEBP, até 10 MB. O app converte e reduz.';

/** Mapa: o card do atlas, com uma lista curta e um botão. */
const MapaFields = ({ editor, base }: IProps) => {
  const handles = useCssHandles(SectionFormHandles);
  const { content } = editor;
  const text = (path: string) => (getIn(content, path) as string) ?? '';
  const full = (node: React.ReactNode) => (
    <div className={handles.portalEditorFull}>{node}</div>
  );

  return (
    <div className={handles.portalEditorCard}>
      <div className={handles.portalEditorGrid}>
        {full(
          <UploadImageField
            id={portalFieldId(`${base}.image`)}
            label="Imagem do mapa"
            aspect="landscape"
            hint={IMAGE_HINT}
            value={text(`${base}.image`)}
            onChange={(value) => editor.edit(`${base}.image`, value)}
            error={editor.errorOf(`${base}.image`)}
          />
        )}
        <TextField
          id={portalFieldId(`${base}.eyebrow`)}
          label="Sobretítulo"
          max={PORTAL_TEXT.short * 2}
          value={text(`${base}.eyebrow`)}
          onChange={(value) => editor.edit(`${base}.eyebrow`, value)}
          error={editor.errorOf(`${base}.eyebrow`)}
        />
        <TextField
          id={portalFieldId(`${base}.title`)}
          label="Título"
          max={PORTAL_TEXT.title}
          value={text(`${base}.title`)}
          onChange={(value) => editor.edit(`${base}.title`, value)}
          error={editor.errorOf(`${base}.title`)}
        />
        {full(
          <LinesField
            id={portalFieldId(`${base}.items`)}
            label="Itens da lista"
            values={(getIn(content, `${base}.items`) as string[]) ?? []}
            min={PORTAL_LIST_MIN.mapItems}
            max={PORTAL_LIST_MAX.mapItems}
            maxLength={PORTAL_TEXT.label}
            addLabel="Adicionar item"
            lineLabel={(index) => `Item ${index + 1}`}
            lineError={(index) => editor.errorOf(`${base}.items.${index}`)}
            error={editor.errorOf(`${base}.items`)}
            onChange={(next) => editor.edit(`${base}.items`, next)}
          />
        )}
        <TextField
          id={portalFieldId(`${base}.action.label`)}
          label="Texto do botão"
          max={PORTAL_TEXT.label}
          value={text(`${base}.action.label`)}
          onChange={(value) => editor.edit(`${base}.action.label`, value)}
          error={editor.errorOf(`${base}.action.label`)}
        />
        <LinkField
          id={portalFieldId(`${base}.action.href`)}
          label="Link do botão"
          suggestions={portalAnchorSuggestions(content!)}
          value={text(`${base}.action.href`)}
          onChange={(value) => editor.edit(`${base}.action.href`, value)}
          error={editor.errorOf(`${base}.action.href`)}
        />
      </div>
    </div>
  );
};

export default MapaFields;
