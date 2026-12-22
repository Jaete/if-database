'use client';

import { useState } from 'react';
import type { IAdventureWatcherView } from '@/services/adventure.service';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import AdventurePortrait from '../AdventurePortrait';
import { CloseIcon } from '../Icons';
import AdventureWatcherListHandles from './handles';
import '@/styles/components/adventureWatcherList.scss';

interface IProps {
  watchers: IAdventureWatcherView[];
  /** Absent: read only. Resolves to an error message, or null on success. */
  onRemove?: (forumUserId: number) => Promise<string | null>;
  disabled?: boolean;
}

/** Players in the adventure without a sheet: post alerts only. */
const AdventureWatcherList = ({ watchers, onRemove, disabled }: IProps) => {
  const handles = useCssHandles(AdventureWatcherListHandles);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (watchers.length === 0) return null;

  const button = (mod: string) =>
    `${handles.adventureWatcherConfirmButton} ${applyModifiers(handles.adventureWatcherConfirmButton, mod)}`;

  const ask = (forumUserId: number | null) => {
    setConfirmId(forumUserId);
    setError('');
  };

  const remove = async (forumUserId: number) => {
    if (!onRemove) return;
    setBusy(true);
    const message = await onRemove(forumUserId);
    setBusy(false);
    if (message) setError(message);
    else ask(null);
  };

  return (
    <div className={handles.adventureWatcherList}>
      <p className={handles.adventureWatcherLabel}>Jogadores sem ficha</p>
      <ul className={handles.adventureWatcherItems} role="list">
        {watchers.map((w) => (
          <li key={w.forumUserId} className={handles.adventureWatcherRow}>
            <AdventurePortrait
              name={w.username}
              image={w.avatarUrl}
              size="sm"
            />
            <span className={handles.adventureWatcherText}>
              <span className={handles.adventureWatcherName}>{w.username}</span>
              <span className={handles.adventureWatcherSeal}>
                sem ficha · só avisos
              </span>
              <span className={handles.adventureWatcherInfo}>
                Não recebe XP nem itens por este sistema
              </span>
            </span>
            {onRemove && confirmId !== w.forumUserId && (
              <button
                type="button"
                className={handles.adventureWatcherRemove}
                aria-label={`Remover ${w.username}`}
                title="Remover da aventura"
                disabled={disabled || busy}
                onClick={() => ask(w.forumUserId)}
              >
                <CloseIcon />
              </button>
            )}
            {onRemove && confirmId === w.forumUserId && (
              <span className={handles.adventureWatcherConfirm} role="group">
                {error && (
                  <span className={handles.adventureWatcherError} role="alert">
                    {error}
                  </span>
                )}
                <button
                  type="button"
                  className={button('ghost')}
                  disabled={busy}
                  autoFocus
                  onClick={() => ask(null)}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  className={button('danger')}
                  disabled={disabled || busy}
                  aria-busy={busy}
                  onClick={() => void remove(w.forumUserId)}
                >
                  {busy ? 'Removendo…' : 'Remover'}
                </button>
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
};

export default AdventureWatcherList;
