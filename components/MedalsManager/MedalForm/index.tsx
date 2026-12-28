'use client';

import { useState } from 'react';
import type { IMedalView } from '@/lib/medal';
import {
  DEFAULT_MEDAL_ICON,
  MEDAL_DESCRIPTION_MAX,
  MEDAL_TITLE_MAX,
} from '@/lib/medal';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { IMedalDraft, TMedalErrors } from '../useMedalsManager';
import FieldFrame from '../../FieldFrame';
import { fieldErrorId, fieldLabelId } from '../../FieldFrame/aria';
import ImageField from '../../ImageField';
import TextField from '../../TextField';
import { TrashIcon } from '../../Icons';
import MedalBadge from '../../MedalBadge';
import MedalPreview from '../MedalPreview';
import MedalsManagerHandles from '../handles';
import MedalFormHandles from './handles';

interface IProps {
  draft: IMedalDraft;
  errors: TMedalErrors;
  /** Neighbors of the preview. */
  others: IMedalView[];
  isNew: boolean;
  busy: boolean;
  onChange: (field: keyof IMedalDraft, value: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
  onDelete: () => void;
}

const MedalForm = ({
  draft,
  errors,
  others,
  isNew,
  busy,
  onChange,
  onSubmit,
  onCancel,
  onDelete,
}: IProps) => {
  const handles = useCssHandles(MedalFormHandles);
  const shared = useCssHandles(MedalsManagerHandles);
  const [uploading, setUploading] = useState(false);
  const button = (variant: 'primary' | 'secondary' | 'danger') =>
    `${shared.medalsButton} ${applyModifiers(shared.medalsButton, variant)}`;

  // Only a saved medal with the default icon has an empty field.
  const shownIcon = draft.icon || (isNew ? '' : DEFAULT_MEDAL_ICON);

  return (
    <div className={handles.medalEdit}>
      <form
        className={handles.medalForm}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <FieldFrame
          id="medal-icon"
          label="Ícone"
          labelFor={false}
          error={errors.icon}
        >
          <span className={handles.medalIconField}>
            <ImageField
              id="medal-icon"
              describedBy={`${fieldLabelId('medal-icon')}${
                errors.icon ? ` ${fieldErrorId('medal-icon')}` : ''
              }`}
              value={draft.icon}
              onChange={(icon) => onChange('icon', icon)}
              aspect="square"
              allowExternal={false}
              uploadUrl="/api/images?use=medal"
              hint="Imagem quadrada, com o desenho no centro: a moldura corta os cantos."
              onUploadingChange={setUploading}
              thumb={
                <span className={handles.medalIconThumb}>
                  <MedalBadge icon={shownIcon} />
                </span>
              }
            />
          </span>
        </FieldFrame>
        <TextField
          id="medal-title"
          label="Título"
          value={draft.title}
          onChange={(value) => onChange('title', value)}
          max={MEDAL_TITLE_MAX}
          error={errors.title}
        />
        <TextField
          id="medal-description"
          label="Descrição"
          value={draft.description}
          onChange={(value) => onChange('description', value)}
          max={MEDAL_DESCRIPTION_MAX}
          multiline
          rows={3}
          error={errors.description}
        />
        <div className={handles.medalActions}>
          <button
            type="submit"
            className={button('primary')}
            disabled={busy || uploading}
          >
            {isNew ? 'Criar medalha' : 'Salvar'}
          </button>
          <button
            type="button"
            className={button('secondary')}
            onClick={onCancel}
          >
            Cancelar
          </button>
          {!isNew && (
            <button
              type="button"
              className={`${button('danger')} ${handles.medalDelete}`}
              disabled={busy}
              onClick={onDelete}
            >
              <TrashIcon />
              Excluir
            </button>
          )}
        </div>
      </form>
      <MedalPreview draft={{ ...draft, icon: shownIcon }} others={others} />
    </div>
  );
};

export default MedalForm;
