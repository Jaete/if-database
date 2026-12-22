'use client';

import { useState } from 'react';
import type { ILedgerEntryView } from '@/services/adventure.service';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { formatXp } from '@/lib/xp';
import AdventureLedgerList from '../../AdventureLedgerList';
import LedgerReviewHandles from './handles';

interface IProps {
  /** The open entries (what this finish consolidates). */
  entries: ILedgerEntryView[];
  people: { id: string; name: string }[];
  canEdit: boolean;
  postHref: (entry: ILedgerEntryView) => string | null;
  onEdit: (entry: ILedgerEntryView) => void;
  onDelete: (entry: ILedgerEntryView) => Promise<string | null>;
}

type View = 'entry' | 'person';

/** What one open entry gives one character, as a line of text. */
function lineOf(entry: ILedgerEntryView, playerId: string) {
  const r = entry.recipients.find((x) => x.playerId === playerId);
  if (!r) return null;
  if (entry.kind === 'xp') {
    return { lead: `+${formatXp(r.xp ?? 0)} XP`, why: entry.reason };
  }
  const loot = [
    ...(r.items ?? []).map((i) => `${i.qty}× ${i.name}`),
    ...(r.gil ? [`${formatXp(r.gil)} gil`] : []),
  ].join(', ');
  return { lead: loot, why: entry.reason };
}

/**
 * The ledger the finish consolidates, by entry (with edit and delete) or by
 * character (a reading of the same entries).
 */
const LedgerReview = ({
  entries,
  people,
  canEdit,
  postHref,
  onEdit,
  onDelete,
}: IProps) => {
  const handles = useCssHandles(LedgerReviewHandles);
  const [view, setView] = useState<View>('entry');

  const toggle = (value: View, label: string) => (
    <button
      type="button"
      aria-pressed={view === value}
      className={handles.adventureFinishSegBtn}
      onClick={() => setView(value)}
    >
      {label}
    </button>
  );

  return (
    <>
      {entries.length > 1 && (
        <span
          className={handles.adventureFinishSeg}
          role="group"
          aria-label="Agrupar"
        >
          {toggle('entry', 'Por lançamento')}
          {toggle('person', 'Por personagem')}
        </span>
      )}
      {view === 'entry' || entries.length < 2 ? (
        <AdventureLedgerList
          entries={entries}
          canEdit={canEdit}
          emptyText="Nenhum lançamento em aberto. Use [dar-xp] e [dar-item] nos posts para registrar o que cada um ganhou durante a aventura."
          postHref={postHref}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      ) : (
        <div className={handles.adventureFinishByWho}>
          {people.map((p) => {
            const lines = entries.flatMap((e) => {
              const line = lineOf(e, p.id);
              return line ? [{ id: e.id, ...line }] : [];
            });
            return (
              <div
                key={p.id}
                className={`${handles.adventureFinishByWhoRow}${
                  lines.length
                    ? ''
                    : ` ${applyModifiers(handles.adventureFinishByWhoRow, 'empty')}`
                }`}
              >
                <span className={handles.adventureFinishByWhoName}>
                  {p.name}
                </span>
                <span className={handles.adventureFinishByWhoLines}>
                  {lines.length ? (
                    lines.map((l) => (
                      <span
                        key={l.id}
                        className={handles.adventureFinishByWhoLine}
                      >
                        <b className={handles.adventureFinishByWhoLead}>
                          {l.lead}
                        </b>
                        {l.why && <q>{l.why}</q>}
                      </span>
                    ))
                  ) : (
                    <span className={handles.adventureFinishByWhoLine}>
                      nada lançado
                    </span>
                  )}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
};

export default LedgerReview;
