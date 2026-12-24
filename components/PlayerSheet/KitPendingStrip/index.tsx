'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import type { IKitSheetView } from '@/lib/classRules/sheetView';
import LevelUpButton from '../../LevelUpButton';
import { useKitNotes } from '../KitNotesContext';
import { useLevelUp } from '../LevelUpContext';
import type { ScreenId } from '../sheetData';
import KitPendingStripHandles from './handles';

interface IProps {
  /** The open screen: its own pendings are already in sight. */
  current: ScreenId;
  sheet?: IKitSheetView;
}

const KitPendingStrip = ({ current, sheet }: IProps) => {
  const handles = useCssHandles(KitPendingStripHandles);
  const notes = useKitNotes();
  const elsewhere = notes?.pendings.filter((p) => p.to !== current) ?? [];
  const { access, openPick, openArchetype } = useLevelUp();
  if (elsewhere.length === 0) return null;
  const first = elsewhere[0];
  const slot = sheet?.slots.findIndex((s) => s.state === 'empty') ?? -1;
  const action = first.setId
    ? {
        label: 'Escolher',
        run: () => openPick({ kind: 'choice', setId: first.setId! }),
      }
    : first.to === 'arquetipo'
      ? { label: 'Escolher arquétipo', run: openArchetype }
      : first.to === 'tecnicas' && slot >= 0
        ? {
            label: 'Escolher técnica',
            run: () => openPick({ kind: 'technique', slot }),
          }
        : null;
  return (
    <div className={handles.kitPending} role="status">
      <span aria-hidden="true">◆</span>
      <p>
        <b className={handles.kitPendingCount}>
          {elsewhere.length === 1
            ? '1 escolha pendente'
            : `${elsewhere.length} escolhas pendentes`}
        </b>{' '}
        {first.text}.
      </p>
      {access.isOwner && action && (
        <LevelUpButton variant="primary" onClick={action.run}>
          {action.label}
        </LevelUpButton>
      )}
    </div>
  );
};

export default KitPendingStrip;
