'use client';

import { useRef, useState } from 'react';
import { useAuth } from '@/app/context/AuthContext';
import type { IPlayerSummonView } from '@/db/playerSummons/playerSummon';
import type IPlayer from '@/db/players/player';
import type { TUse } from '@/db/summons/summon';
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
  use: TUse;
  link?: IPlayerSummonView;
}

const BLOCKS: {
  use: TUse;
  title: string;
  loading: string;
  failed: string;
  none: string;
  add: string;
}[] = [
  {
    use: 'summon',
    title: 'Invocações',
    loading: 'Carregando invocações...',
    failed: 'Não foi possível carregar as invocações.',
    none: 'Nenhuma invocação vinculada.',
    add: 'Vincular invocação',
  },
  {
    use: 'animal',
    title: 'Animais e Companheiros',
    loading: 'Carregando animais...',
    failed: 'Não foi possível carregar os animais.',
    none: 'Nenhum animal vinculado.',
    add: 'Vincular animal',
  },
];

const categoryOf = (item: IPlayerSummonView): TUse => item.category ?? 'summon';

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
  /** A link that turned out to be already gone. */
  const [gone, setGone] = useState<{ name: string; use: TUse } | null>(null);
  const addRefs = useRef<Partial<Record<TUse, HTMLButtonElement | null>>>({});
  const rootRef = useRef<HTMLDivElement>(null);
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
    setGone(null);
    setDialog(next);
  };

  const save = async (
    { kind, use, link: target }: IDialog,
    data: Parameters<typeof link>[0]
  ) => {
    try {
      if (!target) await link(data);
      else if (kind === 'unlink') await unlink(target._id);
      else await change(target._id, data);
    } catch (failure) {
      const missing = failure instanceof RequestError && failure.status === 404;
      if (!target || !missing) throw failure;
      setGone({ name: nameOf(target), use });
      reload();
      setDialog(null);
      // The card is about to go: focus the explanation, bringing it into view.
      requestAnimationFrame(() => goneRef.current?.focus());
      return;
    }
    setDialog(null);
    if (!target) return;
    // The button that opened the dialog may be gone, with its whole card.
    requestAnimationFrame(() => {
      if (kind === 'unlink') addRefs.current[use]?.focus();
      else if (document.activeElement === document.body) {
        rootRef.current
          ?.querySelector<HTMLElement>(`[data-link="${target._id}"] button`)
          ?.focus();
      }
    });
  };

  return (
    <div ref={rootRef} className={handles.playerSummons}>
      {BLOCKS.map(({ use, title, loading, failed, none, add }) => {
        const own = links.filter((item) => categoryOf(item) === use);
        return (
          <StatSection key={use} title={title}>
            {status === 'loading' && (
              <p className={handles.playerSummonsEmpty} role="status">
                {loading}
              </p>
            )}
            {status === 'error' && (
              <div className={handles.playerSummonsError}>
                <InlineNotice tone="error">{failed}</InlineNotice>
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
                {gone?.use === use && (
                  <div
                    ref={goneRef}
                    tabIndex={-1}
                    className={handles.playerSummonsError}
                  >
                    <InlineNotice tone="error" onDismiss={() => setGone(null)}>
                      O vínculo de {gone.name} não existe mais: foi removido em
                      outro lugar. A lista foi atualizada.
                    </InlineNotice>
                  </div>
                )}
                {own.length ? (
                  <div className={handles.playerSummonsList}>
                    {own.map((item) => (
                      <LinkCard
                        key={item._id}
                        link={item}
                        player={player}
                        invoker={invoker}
                        isStaff={isStaff}
                        canWrite={canWrite}
                        ordinal={ordinalOf(item)}
                        onView={() => view(item)}
                        onAction={(kind) => open({ kind, use, link: item })}
                      />
                    ))}
                  </div>
                ) : (
                  <p className={handles.playerSummonsEmpty}>{none}</p>
                )}
                {canWrite && (
                  <button
                    ref={(node) => {
                      addRefs.current[use] = node;
                    }}
                    type="button"
                    className={`${handles.playerSummonButton} ${applyModifiers(handles.playerSummonButton, 'main')}`}
                    onClick={() => open({ kind: 'link', use })}
                  >
                    {add}
                  </button>
                )}
              </>
            )}
          </StatSection>
        );
      })}

      {dialog && canWrite && (
        <LinkDialog
          kind={dialog.kind}
          use={dialog.use}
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
