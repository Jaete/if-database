'use client';

import type { PortalView } from '../usePortalEditor';
import { useCssHandles } from '@/hooks/useCssHandles';
import { EyeIcon, PencilIcon } from '../../Icons';
import ViewSwitchHandles from './handles';

interface IProps {
  view: PortalView;
  onChange: (view: PortalView) => void;
  /** Só os ícones (celular); os nomes seguem como rótulo acessível. */
  compact?: boolean;
}

/** Chave Editar | Prévia: o centro mostra os cartões ou a home. */
const ViewSwitch = ({ view, onChange, compact }: IProps) => {
  const handles = useCssHandles(ViewSwitchHandles);
  const items = [
    { id: 'form', label: 'Editar', Icon: PencilIcon },
    { id: 'preview', label: 'Prévia', Icon: EyeIcon },
  ] as const;

  return (
    <div
      className={handles.portalEditorViewSwitch}
      role="group"
      aria-label="Mostrar"
    >
      {items.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          className={handles.portalEditorViewButton}
          aria-pressed={view === id}
          aria-label={compact ? label : undefined}
          onClick={() => onChange(id)}
        >
          <Icon />
          {!compact && label}
        </button>
      ))}
    </div>
  );
};

export default ViewSwitch;
