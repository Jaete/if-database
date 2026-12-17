'use client';

import { useId, useState } from 'react';
import {
  adventureLabel,
  type IAdventureAdminView,
} from '@/lib/adventureAdminClient';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { AlertIcon, CheckIcon, CloseIcon, TrashIcon } from '../../Icons';
import Modal from '../../Modal';
import AdventureAdminHandles from '../../AdventureAdmin/handles';
import AdventureAdminDetailHandles from '../handles';
import DeleteModalHandles from './handles';

interface IProps {
  view: IAdventureAdminView;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: (typed?: string) => void;
}

/**
 * Deleting asks for the topic number; a finished one warns about the XP. An
 * active adventure with no group has nothing to lose, so it skips the typing.
 */
const DeleteModal = ({ view, busy, error, onClose, onConfirm }: IProps) => {
  const handles = useCssHandles(DeleteModalHandles);
  const page = useCssHandles(AdventureAdminDetailHandles);
  const shared = useCssHandles(AdventureAdminHandles);
  const baseId = useId();
  const [typed, setTyped] = useState('');
  const finished = view.status === 'finished';
  const count = view.participants.length;
  const paid = view.participants.reduce(
    (sum, p) => sum + (p.xpStatus === 'granted' ? (p.xpAwarded ?? 0) : 0),
    0
  );
  const trivial = view.status === 'active' && count === 0;
  const matches = trivial || typed.trim() === String(view.forumTopicId);
  const blocked = view.deleteBlocker !== null;

  return (
    <Modal isOpen onClose={onClose} title="Excluir esta aventura?">
      <form
        className={handles.detailDelete}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (matches && !blocked && !busy) {
            onConfirm(trivial ? undefined : typed.trim());
          }
        }}
      >
        <p className={handles.detailDeleteLead}>
          {adventureLabel(view)} · tópico #{view.forumTopicId} · narrador{' '}
          {view.narrator.username}
        </p>

        {error && (
          <div className={page.adventureDetailBanner} role="alert">
            <AlertIcon />
            <div>
              <b>Não foi possível excluir.</b> {error}
            </div>
          </div>
        )}
        {blocked && (
          <div
            className={`${page.adventureDetailBanner} ${applyModifiers(page.adventureDetailBanner, 'warning')}`}
            role="alert"
          >
            <AlertIcon />
            <div>
              <b>A exclusão está bloqueada.</b> {view.deleteBlocker}
            </div>
          </div>
        )}
        {finished && (
          <div
            className={`${page.adventureDetailBanner} ${applyModifiers(page.adventureDetailBanner, 'warning')}`}
          >
            <AlertIcon />
            <div>
              <b>Esta aventura já foi finalizada</b> e entregou{' '}
              {paid.toLocaleString('pt-BR')} XP já entregue a {count}{' '}
              {count === 1 ? 'personagem' : 'personagens'}. Excluir{' '}
              <b>não devolve essa XP</b> (ela continua nas fichas), e recriar o
              tópico como aventura pode pagar a XP de novo. Para corrigir XP,
              use a ficha.
            </div>
          </div>
        )}

        {trivial ? (
          <p className={handles.detailDeleteLead}>
            Esta aventura está em andamento e sem participantes: não há nada a
            perder. O tópico e os posts no fórum não mudam.
          </p>
        ) : (
          <>
            <div className={handles.detailDeleteEffects}>
              <h3>Será apagado</h3>
              <ul className={handles.detailDeleteList}>
                <li>
                  <CloseIcon />
                  <span>
                    A aventura e o vínculo com o tópico #{view.forumTopicId}.
                  </span>
                </li>
                <li>
                  <CloseIcon />
                  <span>
                    A lista de {count}{' '}
                    {count === 1 ? 'participante' : 'participantes'}
                    {finished ? ', com a XP registrada de cada um' : ''}.
                  </span>
                </li>
              </ul>
            </div>
            <div
              className={`${handles.detailDeleteEffects} ${applyModifiers(handles.detailDeleteEffects, 'stay')}`}
            >
              <h3>Não muda</h3>
              <ul className={handles.detailDeleteList}>
                <li>
                  <CheckIcon />
                  <span>A XP já entregue e o histórico de XP nas fichas.</span>
                </li>
                <li>
                  <CheckIcon />
                  <span>
                    O tópico e os posts no fórum. O quadro do [aventura] volta a
                    “Aventura ainda não iniciada”.
                  </span>
                </li>
              </ul>
            </div>

            <div className={handles.detailDeleteField}>
              <label
                className={handles.detailDeleteLabel}
                htmlFor={`${baseId}-confirm`}
              >
                Para confirmar, digite o número do tópico:{' '}
                <b className={page.adventureDetailMono}>{view.forumTopicId}</b>
              </label>
              <input
                id={`${baseId}-confirm`}
                data-autofocus={blocked ? undefined : true}
                className={handles.detailDeleteInput}
                type="text"
                inputMode="numeric"
                autoComplete="off"
                value={typed}
                disabled={busy || blocked}
                onChange={(event) => setTyped(event.target.value)}
              />
            </div>
          </>
        )}

        <div className={handles.detailDeleteActions}>
          <button
            type="button"
            className={`${shared.adventureAdminBtn} ${applyModifiers(shared.adventureAdminBtn, 'secondary')}`}
            data-autofocus={blocked || trivial ? true : undefined}
            disabled={busy}
            onClick={onClose}
          >
            Cancelar
          </button>
          <button
            type="submit"
            className={`${shared.adventureAdminBtn} ${applyModifiers(shared.adventureAdminBtn, 'danger')}`}
            disabled={!matches || blocked || busy}
            aria-busy={busy}
          >
            {busy ? (
              <>
                <span
                  className={page.adventureDetailSpinner}
                  aria-hidden="true"
                />
                Excluindo…
              </>
            ) : (
              <>
                <TrashIcon />
                Excluir aventura
              </>
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
};

export default DeleteModal;
