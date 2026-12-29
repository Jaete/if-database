'use client';

import { useRef, useState } from 'react';
import { useAuth } from '@/app/context/AuthContext';
import type { IPlayerSummonView } from '@/db/playerSummons/playerSummon';
import type IPlayer from '@/db/players/player';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { canModerateSheets } from '@/lib/roles';
import { invokerContextOf } from '@/lib/summon/invoker';
import InlineNotice from '@/components/InlineNotice';
import StatSection from '@/components/StatSection';
import { RequestError, usePlayerSummons } from './usePlayerSummons';
import LinkCard from './LinkCard';
import LinkDialog, { type TLinkDialogKind } from './LinkDialog';
import SpeciesDrawer from './SpeciesDrawer';
import PlayerSummonsHandles from './handles';
import '@/styles/components/playerSummons.scss';

interface IProps {
  player: IPlayer;
}

interface IDialog {
  kind: TLinkDialogKind;
  link?: IPlayerSummonView;
}

const PlayerSummons = ({ player }: IProps) => {
  const handles = useCssHandles(PlayerSummonsHandles);
  const { user } = useAuth();
  const isStaff = canModerateSheets(user?.role);
  // Same guard as the API: a linked forum account, and not the sheet's owner.
  const canWrite =
    isStaff &&
    typeof user?.forumUserId === 'number' &&
    user.forumUserId !== player.ownerForumUserId;
  const { links, status, retry, reload, link, change, unlink } =
    usePlayerSummons(player.slug, user?.username);
  const [dialog, setDialog] = useState<IDialog | null>(null);
  const [viewing, setViewing] = useState<{
    link: IPlayerSummonView;
    turn: number;
  } | null>(null);
  /** Name of a link that turned out to be already gone. */
  const [gone, setGone] = useState('');
  const addRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const goneRef = useRef<HTMLDivElement>(null);
  const invoker = invokerContextOf(player);

  const view = (target: IPlayerSummonView) =>
    setViewing((prev) => ({ link: target, turn: (prev?.turn ?? 0) + 1 }));

  const nameOf = (item: IPlayerSummonView) => item.name || item.summon.name;
  const ordinalOf = (item: IPlayerSummonView) => {
    const same = links.filter((other) => nameOf(other) === nameOf(item));
    return same.length > 1 ? same.indexOf(item) + 1 : undefined;
  };

  const open = (next: IDialog) => {
    setGone('');
    setDialog(next);
  };

  const save = async (
    { kind, link: target }: IDialog,
    data: Parameters<typeof link>[0]
  ) => {
    try {
      if (!target) await link(data);
      else if (kind === 'unlink') await unlink(target._id);
      else await change(target._id, data);
    } catch (failure) {
      const missing = failure instanceof RequestError && failure.status === 404;
      if (!target || !missing) throw failure;
      setGone(nameOf(target));
      reload();
      setDialog(null);
      // The card is about to go: focus the explanation, bringing it into view.
      requestAnimationFrame(() => goneRef.current?.focus());
      return;
    }
    setDialog(null);
    if (!target) return;
    // The button that opened the dialog may be gone: the whole card after
    // unlinking, or "Trocar forma" once a species of one form is fixed.
    requestAnimationFrame(() => {
      if (kind === 'unlink') addRef.current?.focus();
      else if (document.activeElement === document.body) {
        listRef.current
          ?.querySelector<HTMLElement>(`[data-link="${target._id}"] button`)
          ?.focus();
      }
    });
  };

  return (
    <div className={handles.playerSummons}>
      <StatSection title="Invocações">
        {status === 'loading' && (
          <p className={handles.playerSummonsEmpty} role="status">
            Carregando invocações...
          </p>
        )}
        {status === 'error' && (
          <div className={handles.playerSummonsError}>
            <InlineNotice tone="error">
              Não foi possível carregar as invocações.
            </InlineNotice>
            <button
              type="button"
              className={handles.playerSummonButton}
              onClick={retry}
            >
              Tentar de novo
            </button>
          </div>
        )}
        {status === 'ready' && (
          <>
            {gone && (
              <div
                ref={goneRef}
                tabIndex={-1}
                className={handles.playerSummonsError}
              >
                <InlineNotice tone="error" onDismiss={() => setGone('')}>
                  O vínculo de {gone} não existe mais: foi removido em outro
                  lugar. A lista foi atualizada.
                </InlineNotice>
              </div>
            )}
            {links.length ? (
              <div ref={listRef} className={handles.playerSummonsList}>
                {links.map((item) => (
                  <LinkCard
                    key={item._id}
                    link={item}
                    player={player}
                    invoker={invoker}
                    isStaff={isStaff}
                    canWrite={canWrite}
                    ordinal={ordinalOf(item)}
                    onView={() => view(item)}
                    onAction={(kind) => open({ kind, link: item })}
                  />
                ))}
              </div>
            ) : (
              <p className={handles.playerSummonsEmpty}>
                Nenhuma invocação vinculada.
              </p>
            )}
            {canWrite && (
              <button
                ref={addRef}
                type="button"
                className={`${handles.playerSummonButton} ${applyModifiers(handles.playerSummonButton, 'main')}`}
                onClick={() => open({ kind: 'link' })}
              >
                Vincular invocação
              </button>
            )}
          </>
        )}
      </StatSection>

      {dialog && canWrite && (
        <LinkDialog
          kind={dialog.kind}
          link={dialog.link}
          player={player}
          onClose={() => setDialog(null)}
          onConfirm={(data) => save(dialog, data)}
        />
      )}

      {viewing && (
        <SpeciesDrawer
          link={viewing.link}
          turn={viewing.turn}
          invoker={invoker}
        />
      )}
    </div>
  );
};

export default PlayerSummons;
