'use client';

import type { PortalView } from '../usePortalEditor';
import { useCssHandles } from '@/hooks/useCssHandles';
import { EyeIcon, ListIcon } from '../../Icons';
import ViewSwitchHandles from './handles';

interface IProps {
  view: PortalView;
  onChange: (view: PortalView) => void;
  /** Só os ícones (celular); os nomes seguem como rótulo acessível. */
  compact?: boolean;
}

/** Chave Formulário / Prévia (telas abaixo de 1360px). */
const ViewSwitch = ({ view, onChange, compact }: IProps) => {
  const handles = useCssHandles(ViewSwitchHandles);
  const items = [
    { id: 'form', label: 'Formulário', Icon: ListIcon },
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
