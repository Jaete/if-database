'use client';

import { useState } from 'react';
import type { ILedgerEntryView } from '@/services/adventure.service';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { formatXp } from '@/lib/xp';
import { CheckIcon } from '../Icons';
import LevelUpButton from '../LevelUpButton';
import AdventureLedgerListHandles from './handles';
import '@/styles/components/adventureLedgerList.scss';

interface IProps {
  entries: ILedgerEntryView[];
  /** Shows "Editar" and "Apagar" on the open entries. Writes are the API's call. */
  canEdit: boolean;
  /** The entry the form is editing right now (marked, no actions). */
  editingId?: string | null;
  /** "Editar" only appears on entries of this kind (the open screen's). */
  editableKind?: 'xp' | 'item';
  emptyText?: string;
  onEdit?: (entry: ILedgerEntryView) => void;
  /** Link of "Ver no post" (forum URL of the entry's post), or null for none. */
  postHref?: (entry: ILedgerEntryView) => string | null;
  /** Deletes the entry; resolves to an error message, or null on success. */
  onDelete?: (entry: ILedgerEntryView) => Promise<string | null>;
}

const when = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

const first = (name: string) => name.split(' ')[0] || 'Ficha removida';

const lootLabel = (i: { name: string; qty: number }) => `${i.qty}× ${i.name}`;

/** "4 itens · 200 gil" of an item entry. */
function itemTotal(entry: ILedgerEntryView) {
  let items = 0;
  let gil = 0;
  for (const r of entry.recipients) {
    items += (r.items ?? []).reduce((sum, i) => sum + i.qty, 0);
    gil += r.gil ?? 0;
  }
  return [
    items ? `${items} ${items === 1 ? 'item' : 'itens'}` : '',
    gil ? `${formatXp(gil)} gil` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/**
 * The entries of the adventure ledger, public to read. The narrator also gets
 * edit and delete on the open ones (the deletion asks to confirm in place).
 */
const AdventureLedgerList = ({
  entries,
  canEdit,
  editingId = null,
  editableKind,
  emptyText = 'Nenhum lançamento ainda.',
  onEdit,
  postHref,
  onDelete,
}: IProps) => {
  const handles = useCssHandles(AdventureLedgerListHandles);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<{ id: string; text: string } | null>(null);

  if (entries.length === 0) {
    return <p className={handles.adventureLedgerEmpty}>{emptyText}</p>;
  }

  const confirmDelete = async (entry: ILedgerEntryView) => {
    if (!onDelete) return;
    setBusyId(entry.id);
    setError(null);
    const text = await onDelete(entry);
    setBusyId(null);
    if (text) setError({ id: entry.id, text });
    else setConfirmId(null);
  };

  return (
    <ul className={handles.adventureLedger}>
      {entries.map((entry) => {
        const settled = entry.status === 'settled';
        const editingNow = entry.id === editingId;
        const acts = canEdit && !settled && !editingNow;
        const same =
          entry.kind === 'xp' &&
          entry.recipients.every((r) => r.xp === entry.recipients[0]?.xp);
        const href = postHref?.(entry) ?? null;
        const xpTotal = entry.recipients.reduce((s, r) => s + (r.xp ?? 0), 0);
        return (
          <li
            key={entry.id}
            className={`${handles.adventureLedgerEntry}${
              editingNow
                ? ` ${applyModifiers(handles.adventureLedgerEntry, 'editing')}`
                : ''
            }`}
            aria-current={editingNow ? 'true' : undefined}
          >
            <div className={handles.adventureLedgerBody}>
              <div className={handles.adventureLedgerTop}>
                <span className={handles.adventureLedgerKind}>
                  {entry.kind === 'xp' ? 'XP' : 'Item'}
                </span>
                <span className={handles.adventureLedgerAmt}>
                  {entry.kind === 'xp'
                    ? `+${formatXp(same ? (entry.recipients[0]?.xp ?? 0) : xpTotal)} XP${
                        same || entry.recipients.length < 2 ? '' : ' no total'
                      }`
                    : itemTotal(entry)}
                </span>
                <span
                  className={`${handles.adventureLedgerSeal} ${applyModifiers(
                    handles.adventureLedgerSeal,
                    editingNow ? 'edit' : settled ? 'done' : 'open'
                  )}`}
                >
                  {settled && <CheckIcon width={10} height={10} />}
                  {editingNow
                    ? 'Editando agora'
                    : settled
                      ? `Consolidado · rodada ${entry.settledRound ?? ''}`.trim()
                      : 'Aberto'}
                </span>
                {entry.rev > 1 && (
                  <span className={handles.adventureLedgerEdited}>editado</span>
                )}
              </div>

              {entry.kind === 'xp' ? (
                same ? (
                  <p className={handles.adventureLedgerLine}>
                    para{' '}
                    <b>
                      {entry.recipients.map((r) => first(r.name)).join(', ')}
                    </b>
                  </p>
                ) : (
                  <div className={handles.adventureLedgerWho}>
                    {entry.recipients.map((r) => (
                      <span key={r.playerId}>
                        {first(r.name)} <em>+{formatXp(r.xp ?? 0)}</em>
                      </span>
                    ))}
                  </div>
                )
              ) : (
                entry.recipients.map((r) => (
                  <div key={r.playerId} className={handles.adventureLedgerSub}>
                    <span className={handles.adventureLedgerSubName}>
                      {first(r.name)}
                    </span>
                    <span className={handles.adventureLedgerGiven}>
                      {(r.items ?? []).map((i) => (
                        <span key={i.itemId}>{lootLabel(i)}</span>
                      ))}
                      {r.gil ? <span>{formatXp(r.gil)} gil</span> : null}
                    </span>
                  </div>
                ))
              )}

              {entry.reason && (
                <p className={handles.adventureLedgerWhy}>
                  <q>{entry.reason}</q>
                </p>
              )}
              <p className={handles.adventureLedgerMeta}>
                {entry.createdByUsername} · {when(entry.createdAt)}
              </p>
            </div>

            {(acts || href) && (
              <div className={handles.adventureLedgerActs}>
                {href && (
                  <a
                    className={handles.adventureLedgerLink}
                    href={href}
                    target="_top"
                  >
                    Ver no post
                  </a>
                )}
                {acts &&
                  onEdit &&
                  (!editableKind || editableKind === entry.kind) && (
                    <button
                      type="button"
                      className={handles.adventureLedgerLink}
                      onClick={() => onEdit(entry)}
                    >
                      Editar
                    </button>
                  )}
                {acts && onDelete && (
                  <button
                    type="button"
                    className={`${handles.adventureLedgerLink} ${applyModifiers(
                      handles.adventureLedgerLink,
                      'danger'
                    )}`}
                    aria-expanded={confirmId === entry.id}
                    onClick={() =>
                      setConfirmId(confirmId === entry.id ? null : entry.id)
                    }
                  >
                    Apagar
                  </button>
                )}
              </div>
            )}

            {acts && confirmId === entry.id && (
              <div
                className={handles.adventureLedgerConfirm}
                role="group"
                aria-label="Confirmar exclusão"
              >
                <p>
                  <b>Apagar este lançamento?</b> Some do cartão do post e do
                  recibo da finalização. O registro fica no histórico da
                  aventura.
                </p>
                {error?.id === entry.id && (
                  <p className={handles.adventureLedgerError} role="alert">
                    {error.text}
                  </p>
                )}
                <div className={handles.adventureLedgerConfirmBtns}>
                  <LevelUpButton
                    disabled={busyId === entry.id}
                    onClick={() => setConfirmId(null)}
                  >
                    Cancelar
                  </LevelUpButton>
                  <LevelUpButton
                    variant="danger"
                    disabled={busyId === entry.id}
                    onClick={() => void confirmDelete(entry)}
                  >
                    {busyId === entry.id ? 'Apagando…' : 'Apagar lançamento'}
                  </LevelUpButton>
                </div>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
};

export default AdventureLedgerList;
