'use client';

import { useId } from 'react';
import type { QuestionStatus } from '@/db/questions/question';
import { STATUSES, STATUS_LABELS } from '@/lib/questionView';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { CheckIcon } from '../../Icons';
import QuestionStatusMark from '../../QuestionStatusMark';
import QuestionStatusTallyHandles from './handles';

interface IProps {
  selected: Record<QuestionStatus, boolean>;
  counts: Record<QuestionStatus, number>;
  onToggle: (status: QuestionStatus) => void;
}

/** Contadores por status; cada um também liga e desliga o filtro do status. */
const StatusTally = ({ selected, counts, onToggle }: IProps) => {
  const handles = useCssHandles(QuestionStatusTallyHandles);
  const labelId = useId();

  return (
    <div
      className={handles.questionTally}
      role="group"
      aria-labelledby={labelId}
    >
      <div className={handles.questionTallyLabel}>
        <span id={labelId}>Mostrar por status</span>
        <span className={handles.questionTallyHelp}>
          Clique para incluir ou tirar
        </span>
      </div>
      {STATUSES.map((status) => (
        <button
          key={status}
          type="button"
          aria-pressed={selected[status]}
          className={`${handles.questionTallyItem} ${applyModifiers(
            handles.questionTallyItem,
            status
          )}`}
          onClick={() => onToggle(status)}
        >
          <span className={handles.questionTallyCount}>{counts[status]}</span>
          <span className={handles.questionTallyName}>
            <QuestionStatusMark status={status} />
            {STATUS_LABELS[status].plural}
          </span>
          <span className={handles.questionTallyHint}>
            {STATUS_LABELS[status].hint}
          </span>
          <span className={handles.questionTallyCheck} aria-hidden="true">
            <CheckIcon />
          </span>
        </button>
      ))}
    </div>
  );
};

export default StatusTally;
