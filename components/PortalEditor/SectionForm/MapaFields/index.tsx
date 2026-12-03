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
}

const IMAGE_HINT = 'PNG, JPG ou WEBP, até 10 MB. O app converte e reduz.';

/** Mapa: o card do atlas no fim da home. */
const MapaFields = ({ editor }: IProps) => {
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
            id={portalFieldId('map.image')}
            label="Imagem do mapa"
            aspect="landscape"
            hint={IMAGE_HINT}
            value={text('map.image')}
            onChange={(value) => editor.edit('map.image', value)}
            error={editor.errorOf('map.image')}
          />
        )}
        <TextField
          id={portalFieldId('map.eyebrow')}
          label="Sobretítulo"
          max={PORTAL_TEXT.short * 2}
          value={text('map.eyebrow')}
          onChange={(value) => editor.edit('map.eyebrow', value)}
          error={editor.errorOf('map.eyebrow')}
        />
        <TextField
          id={portalFieldId('map.title')}
          label="Título"
          max={PORTAL_TEXT.title}
          value={text('map.title')}
          onChange={(value) => editor.edit('map.title', value)}
          error={editor.errorOf('map.title')}
        />
        {full(
          <LinesField
            id={portalFieldId('map.items')}
            label="Itens da lista"
            values={content!.map.items}
            min={PORTAL_LIST_MIN.mapItems}
            max={PORTAL_LIST_MAX.mapItems}
            maxLength={PORTAL_TEXT.label}
            addLabel="Adicionar item"
            lineLabel={(index) => `Item ${index + 1}`}
            lineError={(index) => editor.errorOf(`map.items.${index}`)}
            error={editor.errorOf('map.items')}
            onChange={(next) => editor.edit('map.items', next)}
          />
        )}
        <TextField
          id={portalFieldId('map.action.label')}
          label="Texto do botão"
          max={PORTAL_TEXT.label}
          value={text('map.action.label')}
          onChange={(value) => editor.edit('map.action.label', value)}
          error={editor.errorOf('map.action.label')}
        />
        <LinkField
          id={portalFieldId('map.action.href')}
          label="Link do botão"
          suggestions={portalAnchorSuggestions(content!)}
          value={text('map.action.href')}
          onChange={(value) => editor.edit('map.action.href', value)}
          error={editor.errorOf('map.action.href')}
        />
      </div>
    </div>
  );
};

export default MapaFields;
