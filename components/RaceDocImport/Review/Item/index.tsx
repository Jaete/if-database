'use client';

import { useId, type KeyboardEvent } from 'react';
import type { IReviewItem, TReviewState } from '@/lib/raceDoc/review';
import { plural } from '@/lib/plural';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { ChevronDownIcon, LockIcon } from '../../../Icons';
import Pill from '../../Pill';
import Value from '../Value';
import RaceDocReviewItemHandles from './handles';

interface IProps {
  item: IReviewItem;
  /** The row the reader is on (roving tabindex, highlighted). */
  current: boolean;
  /** Narrow screen: the row folds and opens to the two stacked sides. */
  compact: boolean;
  open: boolean;
  full: boolean;
  onToggleOpen: () => void;
  onToggleFull: () => void;
  onFocusRow: () => void;
  /** J/K and arrows walk the rows while the row itself has focus. */
  onKeyDown: (event: KeyboardEvent) => void;
}

export const STATE_LABEL: Record<TReviewState, string> = {
  new: 'Novo',
  changed: 'Alterado',
  removed: 'Removido',
  same: 'Igual',
};

const TONE = {
  new: 'ok',
  changed: 'acc',
  removed: 'err',
  same: 'dash',
} as const;

/** Passages that changed: runs of added/removed parts. */
const passages = (item: IReviewItem) => {
  const parts = item.detail?.textDiff;
  if (!parts) return 0;
  let runs = 0;
  let inside = false;
  for (const p of parts) {
    if (p.type === 'same') inside = false;
    else if (!inside) {
      inside = true;
      runs += 1;
    }
  }
  return runs;
};

/** One line of the review book: label and state, then current × document. */
const Item = ({
  item,
  current,
  compact,
  open,
  full,
  onToggleOpen,
  onToggleFull,
  onFocusRow,
  onKeyDown,
}: IProps) => {
  const handles = useCssHandles(RaceDocReviewItemHandles);
  const labelId = useId();
  const sidesId = useId();
  const changed = item.state === 'changed';
  const runs = passages(item);
  const shown = !compact || open;
  const hint = [
    item.hint,
    runs > 0 && plural(runs, 'trecho alterado', 'trechos alterados'),
  ].filter(Boolean);

  const label = (
    <span id={labelId} className={handles.raceDocRvLabel}>
      {item.label}
    </span>
  );
  const tags = (
    <span className={handles.raceDocRvTags}>
      <Pill tone={TONE[item.state]}>{STATE_LABEL[item.state]}</Pill>
      {item.blocking && (
        <Pill tone="err" icon={<LockIcon />}>
          Bloqueado
        </Pill>
      )}
    </span>
  );

  return (
    <div
      role="group"
      aria-labelledby={labelId}
      data-rv-item={item.id}
      tabIndex={current ? 0 : -1}
      onFocus={onFocusRow}
      onKeyDown={onKeyDown}
      className={`${handles.raceDocRvItem} ${applyModifiers(handles.raceDocRvItem, item.state)}${
        current ? ` ${applyModifiers(handles.raceDocRvItem, 'current')}` : ''
      }${open ? ` ${applyModifiers(handles.raceDocRvItem, 'open')}` : ''}`}
    >
      <div className={handles.raceDocRvItemHead}>
        {compact ? (
          <button
            type="button"
            className={handles.raceDocRvTog}
            aria-expanded={open}
            aria-controls={sidesId}
            onClick={onToggleOpen}
          >
            <span>
              {label}
              {tags}
            </span>
            <ChevronDownIcon aria-hidden="true" />
          </button>
        ) : (
          <>
            {label}
            {tags}
          </>
        )}
        {hint.length > 0 && (!compact || open) && (
          <small className={handles.raceDocRvHint}>{hint.join(' · ')}</small>
        )}
      </div>
      <div id={sidesId} className={handles.raceDocRvSides} hidden={!shown}>
        <div role="group" aria-label="Atual" className={handles.raceDocRvSide}>
          <span className={handles.raceDocRvCap}>Atual</span>
          <Value
            value={item.current}
            other={item.next}
            side="current"
            changed={changed}
            parts={item.detail?.textDiff}
            full={full}
            onToggleFull={onToggleFull}
          />
        </div>
        <div
          role="group"
          aria-label="Documento"
          className={handles.raceDocRvSide}
        >
          <span className={handles.raceDocRvCap}>Documento</span>
          <Value
            value={item.next}
            other={item.current}
            side="next"
            changed={changed}
            parts={item.detail?.textDiff}
            full={full}
            onToggleFull={onToggleFull}
          />
        </div>
      </div>
      {item.blocking && shown && (
        <div className={handles.raceDocRvLock} role="note">
          <p>
            <b>Remoção bloqueada.</b>{' '}
            {plural(item.blocking.affected.length, 'ficha usa', 'fichas usam')}{' '}
            isto e ficaria órfã. A gravação só libera quando as fichas forem
            corrigidas ou o documento voltar a trazer este item.
          </p>
          <ul className={handles.raceDocRvLockSheets}>
            {item.blocking.affected.map((sheet) => (
              <li key={sheet.id}>
                <span>
                  <b>{sheet.name}</b>
                  <small>
                    {sheet.relation === 'parent' ? 'Mestiço · ' : ''}
                    {sheet.reasons.join(' · ')}
                  </small>
                </span>
                <Pill tone="err">Ficaria órfã</Pill>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

export default Item;
