'use client';

import { useCssHandles } from '@/hooks/useCssHandles';

import AdminShieldIcon from '@/components/Icons/AdminShieldIcon';
import PortalAdminButtonHandles from './handles';

interface IProps {
  onClick: () => void;
}

/** Floating shortcut to the forum's admin panel, as on the forum pages. */
const AdminButton = ({ onClick }: IProps) => {
  const handles = useCssHandles(PortalAdminButtonHandles);

  return (
    <button
      type="button"
      className={handles.portalAdmin}
      aria-label="Painel administrativo"
      title="Painel administrativo"
      onClick={onClick}
    >
      <AdminShieldIcon className={handles.portalAdminIcon} />
    </button>
  );
};

export default AdminButton;
