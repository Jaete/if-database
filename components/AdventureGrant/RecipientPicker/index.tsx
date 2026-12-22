'use client';

import type { ReactNode } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { IGrantParticipant } from '../useAdventureGrant';
import AdventurePortrait from '../../AdventurePortrait';
import AdventureGrantHandles from '../handles';
import RecipientPickerHandles from './handles';

interface IProps {
  idPrefix: string;
  people: IGrantParticipant[];
  /** Ids of the marked people. */
  selected: string[];
  /** Section title, and the small text after it. */
  title: string;
  caption: string;
  /** "rows": one line each, with a value column. "chips": compact toggles. */
  variant: 'rows' | 'chips';
  onToggle: (id: string) => void;
  onAll: () => void;
  onNone: () => void;
  /** The value column of a row (preview, input…). Rows only. */
  renderValue?: (person: IGrantParticipant, on: boolean) => ReactNode;
}

const BLOCKED_NOTE = 'Ficha do narrador: não recebe lançamentos';

/** The group list with a checkbox each: who receives this entry. */
const RecipientPicker = ({
  idPrefix,
  people,
  selected,
  title,
  caption,
  variant,
  onToggle,
  onAll,
  onNone,
  renderValue,
}: IProps) => {
  const handles = useCssHandles(RecipientPickerHandles);
  const shared = useCssHandles(AdventureGrantHandles);

  const body = people.map((p) => {
    const on = selected.includes(p.id);
    const id = `${idPrefix}-${p.id}`;
    const sub = (
      <>
        {p.className} {p.level}
        {p.owner && (
          <>
            {' '}
            · jogador <b>{p.owner}</b>
          </>
        )}
      </>
    );
    const check = (
      <input
        id={id}
        type="checkbox"
        className={handles.adventureGrantCheck}
        checked={on}
        disabled={p.blocked}
        aria-label={`Dar a ${p.name}`}
        onChange={() => onToggle(p.id)}
      />
    );
    const off = !on || p.blocked;

    if (variant === 'chips') {
      return (
        <label
          key={p.id}
          htmlFor={id}
          className={`${handles.adventureGrantChip}${
            off ? ` ${applyModifiers(handles.adventureGrantChip, 'off')}` : ''
          }`}
          title={p.blocked ? BLOCKED_NOTE : undefined}
        >
          {check}
          <AdventurePortrait name={p.name} image={p.image} size="sm" />
          <span className={handles.adventureGrantPerson}>
            <b className={handles.adventureGrantPersonName}>{p.name}</b>
            <small className={handles.adventureGrantPersonSub}>
              {p.blocked ? BLOCKED_NOTE : sub}
            </small>
          </span>
        </label>
      );
    }
    return (
      <div
        key={p.id}
        className={`${handles.adventureGrantRow}${
          off ? ` ${applyModifiers(handles.adventureGrantRow, 'off')}` : ''
        }`}
      >
        {check}
        <AdventurePortrait name={p.name} image={p.image} size="md" />
        <label htmlFor={id} className={handles.adventureGrantPerson}>
          <span className={handles.adventureGrantPersonName}>{p.name}</span>
          <span className={handles.adventureGrantPersonSub}>
            {p.blocked ? BLOCKED_NOTE : sub}
          </span>
        </label>
        <div className={handles.adventureGrantRowValue}>
          {renderValue?.(p, on && !p.blocked)}
        </div>
      </div>
    );
  });

  return (
    <section>
      <h2 className={handles.adventureGrantHead}>
        {title}
        <small>{caption}</small>
        <span className={handles.adventureGrantHeadActs}>
          <button
            type="button"
            className={shared.adventureGrantLink}
            onClick={onAll}
          >
            Marcar todos
          </button>
          <button
            type="button"
            className={shared.adventureGrantLink}
            onClick={onNone}
          >
            Nenhum
          </button>
        </span>
      </h2>
      <div
        className={
          variant === 'chips'
            ? handles.adventureGrantChips
            : handles.adventureGrantRoster
        }
      >
        {body}
      </div>
    </section>
  );
};

export default RecipientPicker;
