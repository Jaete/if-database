'use client';

import type { IAdventureAdminView } from '@/lib/adventureAdminClient';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { isStalePending, isStalePendingLoot } from '@/lib/adventure';
import {
  XP_RETRYING_LABEL,
  lootAmountLabel,
  payoutState,
  reopenBlockedReason,
} from '@/lib/adventureFormat';
import { AlertIcon, CheckIcon, ClockIcon, RefreshIcon } from '../../Icons';
import Modal from '../../Modal';
import AdventureAdminHandles from '../../AdventureAdmin/handles';
import AdventureAdminDetailHandles from '../handles';
import ReopenModalHandles from './handles';

interface IProps {
  view: IAdventureAdminView;
  busy: boolean;
  /** Id of the running action. */
  busyKey: string | null;
  onClose: () => void;
  onConfirm: () => void;
  onRetryXp: () => void;
}

/** Confirms reopening a finished adventure (or explains why it cannot). */
const ReopenModal = ({
  view,
  busy,
  busyKey,
  onClose,
  onConfirm,
  onRetryXp,
}: IProps) => {
  const handles = useCssHandles(ReopenModalHandles);
  const page = useCssHandles(AdventureAdminDetailHandles);
  const shared = useCssHandles(AdventureAdminHandles);
  const button = (variant: 'primary' | 'secondary') =>
    `${shared.adventureAdminBtn} ${applyModifiers(shared.adventureAdminBtn, variant)}`;
  // The server refuses while any XP or loot delivery is pending or failed.
  const pending = view.participants.filter((p) => {
    const state = payoutState(p);
    return state === 'pending' || state === 'failed';
  });

  if (!view.canReopen) {
    const retriable =
      pending.length > 0 &&
      pending.every(
        (p) =>
          payoutState(p) === 'failed' ||
          isStalePending(p) ||
          isStalePendingLoot(p)
      );
    const retrying = busyKey === 'retry';
    return (
      <Modal isOpen onClose={onClose} title="Não dá para reabrir ainda">
        <div className={handles.detailReopen}>
          <div
            className={`${page.adventureDetailBanner} ${applyModifiers(page.adventureDetailBanner, 'warning')}`}
            role="status"
          >
            <ClockIcon />
            <div>
              <b>{reopenBlockedReason(retriable)}</b> Enquanto uma entrega não
              estiver resolvida, a aventura continua finalizada.
            </div>
          </div>
          {pending.length > 0 && (
            <ul className={handles.detailReopenList}>
              {pending.map((p) => (
                <li key={p.playerId}>
                  {p.sheet?.name ?? 'Ficha removida'}:{' '}
                  {payoutState(p) === 'failed' ? 'não entregue' : 'a caminho'}
                  {lootAmountLabel(p) && ` (${lootAmountLabel(p)})`}
                </li>
              ))}
            </ul>
          )}
          <div className={handles.detailReopenActions}>
            <button
              type="button"
              className={button('secondary')}
              data-autofocus
              disabled={retrying}
              onClick={onClose}
            >
              Fechar
            </button>
            {retriable && (
              <button
                type="button"
                className={button('primary')}
                disabled={busy || retrying}
                aria-busy={retrying}
                onClick={onRetryXp}
              >
                <RefreshIcon />
                {retrying ? XP_RETRYING_LABEL : 'Reenviar entregas'}
              </button>
            )}
          </div>
        </div>
      </Modal>
    );
  }

  const paid = view.participants.reduce(
    (sum, p) => sum + (p.xpStatus === 'granted' ? (p.xpAwarded ?? 0) : 0),
    0
  );

  return (
    <Modal isOpen onClose={onClose} title="Reabrir esta aventura?">
      <div className={handles.detailReopen}>
        <ul className={handles.detailReopenList}>
          <li className={handles.detailReopenItem}>
            <RefreshIcon />
            <span>
              Volta para <b>Em andamento</b> e abre a rodada{' '}
              {view.rounds.length + 1}: o grupo pode ser editado e a aventura
              finalizada de novo.
            </span>
          </li>
          <li className={handles.detailReopenItem}>
            <CheckIcon />
            <span>
              O que já foi entregue ({paid.toLocaleString('pt-BR')} XP, itens e
              gil) fica nas fichas, e os lançamentos consolidados não são pagos
              de novo.
            </span>
          </li>
          <li className={handles.detailReopenItem}>
            <AlertIcon />
            <span>
              <b>A próxima finalização entrega só o que for novo:</b> os
              lançamentos feitos na rodada {view.rounds.length + 1} e o
              fechamento que você der nela. Não substitui a anterior.
            </span>
          </li>
          <li className={handles.detailReopenItem}>
            <AlertIcon />
            <span>
              Se alguma ficha do grupo já entrou em outra aventura em andamento,
              o app recusa e diz qual.
            </span>
          </li>
        </ul>
        <div className={handles.detailReopenActions}>
          <button
            type="button"
            className={button('secondary')}
            disabled={busy}
            onClick={onClose}
          >
            Cancelar
          </button>
          <button
            type="button"
            className={button('primary')}
            data-autofocus
            disabled={busy}
            aria-busy={busy}
            onClick={onConfirm}
          >
            {busy ? (
              <>
                <span
                  className={page.adventureDetailSpinner}
                  aria-hidden="true"
                />
                Reabrindo…
              </>
            ) : (
              <>
                <RefreshIcon />
                Reabrir aventura
              </>
            )}
          </button>
        </div>
      </div>
    </Modal>
  );
};

export default ReopenModal;
