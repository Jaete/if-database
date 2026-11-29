'use client';

import { type KeyboardEvent, useId, useRef } from 'react';
import type { QuestionStatus } from '@/db/questions/question';
import {
  STATUSES,
  STATUS_LABELS,
  canSetStatus,
  statusUnavailableReason,
} from '@/lib/questionView';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import QuestionStatusMark from '../QuestionStatusMark';
import QuestionStatusPickerHandles from './handles';
import '@/styles/components/questionStatusPicker.scss';

interface IProps {
  status: QuestionStatus;
  hasAnswer: boolean;
  /** Gravando: ignora novos cliques até terminar. */
  busy: boolean;
  /** Mensagem de erro da última tentativa de mudar o status. */
  error: string | null;
  onSelect: (status: QuestionStatus) => void;
}

/** Seletor segmentado de status (radiogroup). Opções indisponíveis ficam desabilitadas, com o motivo logo abaixo. */
const QuestionStatusPicker = ({
  status,
  hasAnswer,
  busy,
  error,
  onSelect,
}: IProps) => {
  const handles = useCssHandles(QuestionStatusPickerHandles);
  const id = useId();
  const optionRefs = useRef<Partial<Record<QuestionStatus, HTMLButtonElement>>>(
    {}
  );
  const available = STATUSES.filter((s) => canSetStatus(status, hasAnswer, s));
  const reason = statusUnavailableReason(status, hasAnswer);

  const choose = (target: QuestionStatus) => {
    if (busy || target === status || !canSetStatus(status, hasAnswer, target)) {
      return;
    }
    onSelect(target);
    optionRefs.current[target]?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent, target: QuestionStatus) => {
    const index = available.indexOf(target);
    let next: QuestionStatus | undefined;
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        next = available[(index + 1) % available.length];
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        next = available[(index - 1 + available.length) % available.length];
        break;
      case 'Home':
        next = available[0];
        break;
      case 'End':
        next = available[available.length - 1];
        break;
      default:
        return;
    }
    event.preventDefault();
    if (next) choose(next);
  };

  return (
    <div className={handles.questionStatus}>
      <span className={handles.questionStatusLabel} id={`${id}-label`}>
        Status
      </span>
      <div
        className={handles.questionStatusPicker}
        role="radiogroup"
        aria-labelledby={`${id}-label`}
        aria-describedby={`${id}-why`}
      >
        {STATUSES.map((option) => {
          const checked = status === option;
          const enabled = canSetStatus(status, hasAnswer, option);
          return (
            <button
              key={option}
              ref={(node) => {
                if (node) optionRefs.current[option] = node;
              }}
              type="button"
              role="radio"
              aria-checked={checked}
              aria-disabled={!enabled || undefined}
              tabIndex={checked ? 0 : -1}
              className={`${handles.questionStatusOption} ${applyModifiers(
                handles.questionStatusOption,
                option
              )}`}
              onClick={() => choose(option)}
              onKeyDown={(event) => handleKeyDown(event, option)}
            >
              <QuestionStatusMark status={option} inherit />
              {STATUS_LABELS[option].name}
            </button>
          );
        })}
      </div>
      <span className={handles.questionStatusWhy} id={`${id}-why`}>
        {error ? (
          <span className={handles.questionStatusWhyError}>{error}</span>
        ) : (
          reason
        )}
      </span>
    </div>
  );
};

export default QuestionStatusPicker;
