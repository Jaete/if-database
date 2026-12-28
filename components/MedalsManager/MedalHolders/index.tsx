'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { MIN_QUERY, useMedalHolders } from './useMedalHolders';
import { CloseIcon } from '../../Icons';
import ItemSearch from '../../ItemSearch';
import AccountLine from '../AccountLine';
import MedalsManagerHandles from '../handles';
import MedalHoldersHandles from './handles';

interface IProps {
  medalId: string;
  onCount: (id: string, holders: number) => void;
  onNotice: (text: string) => void;
}

/** "Quem tem": grant to accounts found by name and take medals back. */
const MedalHolders = ({ medalId, onCount, onNotice }: IProps) => {
  const handles = useCssHandles(MedalHoldersHandles);
  const shared = useCssHandles(MedalsManagerHandles);
  const h = useMedalHolders(medalId, onCount, onNotice);
  const holders = h.holders ?? [];
  const has = new Set(holders.map((a) => a.forumUserId));
  const free = h.found.filter((a) => !has.has(a.forumUserId));
  const marked = h.marked.filter((a) => !has.has(a.forumUserId));
  const rows = [
    ...marked,
    ...free.filter((a) => !marked.some((m) => m.forumUserId === a.forumUserId)),
  ];
  const revokeButton = (variant: 'ghost' | 'danger') =>
    `${handles.medalRevokeButton} ${applyModifiers(handles.medalRevokeButton, variant)}`;

  return (
    <>
      <p className={handles.medalHoldersLead}>
        A medalha fica na conta do fórum. Conceder e retirar valem na hora.
      </p>
      {h.error && (
        <p className={handles.medalHoldersError} role="alert">
          {h.error}{' '}
          {!h.holders && (
            <button
              type="button"
              className={revokeButton('ghost')}
              onClick={h.retry}
            >
              Tentar de novo
            </button>
          )}
        </p>
      )}
      <div className={handles.medalHolders}>
        <section>
          <h2 className={handles.medalHoldersTitle}>Conceder</h2>
          <ItemSearch
            label="Buscar conta"
            placeholder="Personagem ou conta do fórum"
            value={h.query}
            onChange={h.setQuery}
          />
          <p className={handles.medalHoldersStatus} role="status">
            {h.short
              ? `Digite ao menos ${MIN_QUERY} letras.`
              : h.loading
                ? 'Buscando…'
                : h.searchError ||
                  (!h.found.length
                    ? 'Nenhuma conta encontrada.'
                    : !free.length
                      ? 'Quem você procura já tem esta medalha.'
                      : '')}
          </p>
          {rows.length > 0 && (
            <ul className={handles.medalResults}>
              {rows.map((account) => (
                <li key={account.forumUserId}>
                  <label className={handles.medalResult}>
                    <input
                      type="checkbox"
                      className={handles.medalCheck}
                      checked={marked.some(
                        (m) => m.forumUserId === account.forumUserId
                      )}
                      disabled={h.busy}
                      onChange={() => h.toggle(account)}
                    />
                    <AccountLine account={account} />
                  </label>
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            className={`${shared.medalsButton} ${applyModifiers(shared.medalsButton, 'primary')} ${handles.medalGrantAction}`}
            disabled={h.busy || !marked.length || !h.holders}
            onClick={() => void h.grant()}
          >
            {marked.length
              ? `Conceder a ${marked.length} ${marked.length === 1 ? 'conta' : 'contas'}`
              : 'Conceder'}
          </button>
        </section>
        <section>
          <h2 className={handles.medalHoldersTitle}>
            Quem tem{h.holders ? ` (${holders.length})` : ''}
          </h2>
          {!h.holders ? (
            <p className={handles.medalHoldersStatus}>
              {h.error ? '' : 'Carregando…'}
            </p>
          ) : holders.length === 0 ? (
            <p className={handles.medalHoldersStatus}>
              Ninguém recebeu esta medalha ainda.
            </p>
          ) : (
            <ul className={handles.medalResults}>
              {holders.map((account) => (
                <li
                  key={account.forumUserId}
                  className={handles.medalHolderRow}
                >
                  <AccountLine account={account} />
                  {h.retiring === account.forumUserId ? (
                    <span className={handles.medalRevokeConfirm}>
                      <button
                        type="button"
                        className={revokeButton('ghost')}
                        onClick={() => h.setRetiring(null)}
                      >
                        Manter
                      </button>
                      <button
                        type="button"
                        className={revokeButton('danger')}
                        autoFocus
                        disabled={h.busy}
                        onClick={() => void h.revoke(account)}
                      >
                        Retirar
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      className={handles.medalRevoke}
                      aria-label={`Retirar a medalha de ${account.name}`}
                      onClick={() => h.setRetiring(account.forumUserId)}
                    >
                      <CloseIcon />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
};

export default MedalHolders;
