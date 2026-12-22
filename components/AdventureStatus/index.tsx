'use client';

import type { AdventureStatus as AdventureStatusValue } from '@/db/adventures/adventure';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { AlertIcon, CheckIcon, ClockIcon, UsersIcon } from '../Icons';
import AdventureStatusHandles from './handles';
import '@/styles/components/adventureStatus.scss';

interface IProps {
  status: AdventureStatusValue;
  /** Participants whose payout (XP, items or gil) is still being delivered / could not be delivered. */
  xpPending?: number;
  xpFailed?: number;
  /** Active and nobody in the group yet: flagged so it does not look like the others. */
  noGroup?: boolean;
  /** Flags on their own lines (table) or inline (cards). */
  layout?: 'stack' | 'inline';
}

/** Situation seal of an adventure, with the XP warnings under it. */
const AdventureStatus = ({
  status,
  xpPending = 0,
  xpFailed = 0,
  noGroup = false,
  layout = 'stack',
}: IProps) => {
  const handles = useCssHandles(AdventureStatusHandles);
  return (
    <span
      className={`${handles.adventureStatus} ${applyModifiers(handles.adventureStatus, layout)}`}
    >
      {status === 'finished' ? (
        <span className={handles.adventureStatusSeal}>
          <CheckIcon aria-hidden="true" />
          Finalizada
        </span>
      ) : (
        <span className={handles.adventureStatusChip}>Em andamento</span>
      )}
      {xpPending > 0 && (
        <span className={handles.adventureStatusFlag}>
          <ClockIcon aria-hidden="true" />
          {xpPending} {xpPending === 1 ? 'entrega' : 'entregas'} a caminho
        </span>
      )}
      {xpFailed > 0 && (
        <span
          className={`${handles.adventureStatusFlag} ${applyModifiers(handles.adventureStatusFlag, 'error')}`}
        >
          <AlertIcon aria-hidden="true" />
          {xpFailed} {xpFailed === 1 ? 'entrega' : 'entregas'} não concluída
          {xpFailed === 1 ? '' : 's'}
        </span>
      )}
      {noGroup && (
        <span
          className={`${handles.adventureStatusFlag} ${applyModifiers(handles.adventureStatusFlag, 'muted')}`}
        >
          <UsersIcon aria-hidden="true" />
          Sem grupo
        </span>
      )}
    </span>
  );
};

export default AdventureStatus;
