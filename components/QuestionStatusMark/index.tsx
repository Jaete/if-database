'use client';

import type { QuestionStatus } from '@/db/questions/question';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { CheckIcon, PencilIcon } from '../Icons';
import QuestionStatusMarkHandles from './handles';
import '@/styles/components/questionStatusMark.scss';

interface IProps {
  status: QuestionStatus;
  /** Usa a cor do elemento pai em vez da cor do status. */
  inherit?: boolean;
}

/** Glifo do status: anel vazio (aberta), pena (respondida), visto (aplicada). */
const QuestionStatusMark = ({ status, inherit }: IProps) => {
  const handles = useCssHandles(QuestionStatusMarkHandles);
  const className = `${handles.questionStatusMark} ${applyModifiers(
    handles.questionStatusMark,
    status
  )}${inherit ? ` ${applyModifiers(handles.questionStatusMark, 'inherit')}` : ''}`;

  if (status === 'answered') return <PencilIcon className={className} />;
  if (status === 'applied') return <CheckIcon className={className} />;
  return <span className={className} aria-hidden="true" />;
};

export default QuestionStatusMark;
