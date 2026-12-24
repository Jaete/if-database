'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { CloseIcon, PencilIcon, PlusIcon } from '../../Icons';
import EditToolsHandles from './handles';

interface IProps {
  /** What the buttons act on, for their labels. */
  name?: string;
  onEdit?: () => void;
  onRemove?: () => void;
  /** Renders an "add" button with this label instead. */
  add?: string;
  onAdd?: () => void;
}

/** Staff pencil, X and "add" buttons. Styles come with the screen. */
const EditTools = ({ name, onEdit, onRemove, add, onAdd }: IProps) => {
  const handles = useCssHandles(EditToolsHandles);

  if (add) {
    return (
      <button type="button" className={handles.csAdd} onClick={onAdd}>
        <PlusIcon />
        {add}
      </button>
    );
  }

  return (
    <span className={handles.csTools}>
      {onEdit && (
        <button
          type="button"
          className={handles.csTool}
          onClick={onEdit}
          aria-label={`Editar ${name}`}
          title={`Editar ${name}`}
        >
          <PencilIcon />
        </button>
      )}
      {onRemove && (
        <button
          type="button"
          className={`${handles.csTool} ${applyModifiers(handles.csTool, 'danger')}`}
          onClick={onRemove}
          aria-label={`Excluir ${name}`}
          title={`Excluir ${name}`}
        >
          <CloseIcon />
        </button>
      )}
    </span>
  );
};

export default EditTools;
