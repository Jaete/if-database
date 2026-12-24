'use client';

import type { ILogEntry } from '@/lib/cardGame/controller';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import MatchLogHandles from './handles';

interface IProps {
  entries: ILogEntry[];
  open: boolean;
  onToggle: () => void;
}

const MatchLog = ({ entries, open, onToggle }: IProps) => {
  const handles = useCssHandles(MatchLogHandles);

  return (
    <button
      type="button"
      className={`${handles.cardGameJournal}${
        open ? ` ${applyModifiers(handles.cardGameJournal, 'open')}` : ''
      }`}
      aria-label="Caderno da partida: abrir ou fechar"
      aria-expanded={open}
      onClick={onToggle}
    >
      <span className={handles.cardGameJournalCover} />
      <span className={handles.cardGameJournalPage}>
        <span className={handles.cardGameJournalTitle}>Caderno da mesa</span>
        {/* Anchored at the bottom: the oldest lines run off the top. */}
        <span className={handles.cardGameJournalList} aria-live="polite">
          {entries.slice(-24).map(({ id, text }) => (
            <span
              key={id}
              className={`${handles.cardGameJournalLine}${
                text.startsWith('Turno ')
                  ? ` ${applyModifiers(handles.cardGameJournalLine, 'turn')}`
                  : ''
              }`}
            >
              {text}
            </span>
          ))}
        </span>
      </span>
    </button>
  );
};

export default MatchLog;
