'use client';

import { useId } from 'react';
import type { IAdventureAdminView } from '@/lib/adventureAdminClient';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { isStalePending, isStalePendingLoot } from '@/lib/adventure';
import {
  XP_RETRYING_LABEL,
  payoutState,
  reopenBlockedReason,
} from '@/lib/adventureFormat';
import { ClockIcon, RefreshIcon, TrashIcon } from '../../Icons';
import AdventureAdminHandles from '../../AdventureAdmin/handles';
import AdventureAdminDetailHandles from '../handles';
import DangerZoneHandles from './handles';

interface IProps {
  view: IAdventureAdminView;
  canWrite: boolean;
  busy: boolean;
  /** Id of the running action (the retry shows its own wait text). */
  busyKey: string | null;
  onReopen: () => void;
  onRetryXp: () => void;
  onDelete: () => void;
}

/** Reopen and delete: the actions that change what the adventure is. */
const DangerZone = ({
  view,
  canWrite,
  busy,
  busyKey,
  onReopen,
  onRetryXp,
  onDelete,
}: IProps) => {
  const handles = useCssHandles(DangerZoneHandles);
  const page = useCssHandles(AdventureAdminDetailHandles);
  const shared = useCssHandles(AdventureAdminHandles);
  const baseId = useId();
  const finished = view.status === 'finished';
  // The server refuses to reopen while any participant is 'pending'.
  const blocked = !view.canReopen;
  // XP and loot: any delivery failed, or pending and stale, can be resent.
  const open = view.participants.filter((p) => {
    const state = payoutState(p);
    return state === 'pending' || state === 'failed';
  });
  const retriable =
    open.length > 0 &&
    open.every(
      (p) =>
        payoutState(p) === 'failed' ||
        isStalePending(p) ||
        isStalePendingLoot(p)
    );
  const reasonId = `${baseId}-reopen-reason`;

  return (
    <section
      className={`${page.adventureDetailPanel} ${handles.detailDanger}`}
      aria-labelledby={`${baseId}-title`}
    >
      <h2 id={`${baseId}-title`} className={page.adventureDetailPanelTitle}>
        Ações críticas
      </h2>
      {finished && (
        <div className={handles.detailDangerRow}>
          <b>Reabrir aventura</b>
          <p className={handles.detailDangerText}>
            Volta o grupo para “em andamento” e abre a próxima rodada. O que já
            foi entregue (XP, itens e gil) fica nas fichas e os lançamentos
            consolidados não são pagos de novo.
          </p>
          {blocked && (
            <p id={reasonId} className={handles.detailDangerReason}>
              <ClockIcon />
              {reopenBlockedReason(retriable)}
            </p>
          )}
          <div className={handles.detailDangerActions}>
            <button
              type="button"
              className={`${shared.adventureAdminBtn} ${applyModifiers(shared.adventureAdminBtn, 'secondary')}`}
              disabled={!canWrite || busy || blocked}
              aria-describedby={blocked ? reasonId : undefined}
              onClick={onReopen}
            >
              <RefreshIcon />
              Reabrir
            </button>
            {blocked && retriable && (
              <button
                type="button"
                className={`${shared.adventureAdminBtn} ${applyModifiers(shared.adventureAdminBtn, 'primary')}`}
                disabled={!canWrite || busy}
                aria-busy={busyKey === 'retry'}
                onClick={onRetryXp}
              >
                <RefreshIcon />
                {busyKey === 'retry' ? XP_RETRYING_LABEL : 'Reenviar entregas'}
              </button>
            )}
          </div>
        </div>
      )}
      <div className={handles.detailDangerRow}>
        <b>Excluir aventura</b>
        <p className={handles.detailDangerText}>
          Apaga a aventura e a lista de participantes. Não tem volta.
        </p>
        <button
          type="button"
          className={`${shared.adventureAdminBtn} ${applyModifiers(shared.adventureAdminBtn, 'danger')}`}
          disabled={!canWrite || busy}
          onClick={onDelete}
        >
          <TrashIcon />
          Excluir
        </button>
      </div>
    </section>
  );
};

export default DangerZone;
