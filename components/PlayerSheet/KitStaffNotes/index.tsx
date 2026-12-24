'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { AlertIcon } from '../../Icons';
import { useKitNotes } from '../KitNotesContext';
import KitStaffNotesHandles from './handles';

const KitStaffNotes = () => {
  const handles = useCssHandles(KitStaffNotesHandles);
  const flags = useKitNotes()?.staff?.flags ?? [];
  return flags.map((text) => (
    <div key={text} className={handles.kitStaffNote} role="note">
      <AlertIcon />
      <p>
        <b>Só a staff vê.</b> {text}
      </p>
    </div>
  ));
};

export default KitStaffNotes;
