import type { QuestionStatus } from '../db/questions/question';

export const QUESTION_ANSWER_MAX = 4000;
export const QUESTION_STATUSES: readonly QuestionStatus[] = [
  'open',
  'answered',
  'applied',
];

export interface IQuestionCurrent {
  answer: string;
  status: QuestionStatus;
}

export interface IQuestionPatch {
  answer?: string;
  status?: QuestionStatus;
}

export type QuestionStateResult =
  | {
      ok: true;
      answer: string;
      status: QuestionStatus;
      answerChanged: boolean;
      statusChanged: boolean;
    }
  | { ok: false; code: 'too-long' | 'transition'; message: string };

const deny = (
  code: 'too-long' | 'transition',
  message: string
): QuestionStateResult => ({ ok: false, code, message });

/**
 * Regras de transição da dúvida (pura).
 * - A resposta é aparada e tem no máximo 4000 caracteres.
 * - Salvar uma resposta numa dúvida aberta a torna respondida; editar a
 *   resposta de uma aplicada a devolve a respondida (precisa reaplicar).
 * - Apagar a resposta reabre a dúvida.
 * - "Respondida" exige resposta; "aplicada" só vem de "respondida".
 * - Reabrir é sempre permitido.
 */
export function nextQuestionState(
  current: IQuestionCurrent,
  patch: IQuestionPatch
): QuestionStateResult {
  const answer =
    patch.answer === undefined ? current.answer : patch.answer.trim();
  if (answer.length > QUESTION_ANSWER_MAX) {
    return deny(
      'too-long',
      `A resposta passa de ${QUESTION_ANSWER_MAX} caracteres.`
    );
  }
  const answerChanged = answer !== current.answer;
  const wanted = patch.status;

  let status: QuestionStatus;
  if (answerChanged) {
    if (!answer) {
      if (wanted && wanted !== 'open') {
        return deny('transition', 'Não dá para responder sem escrever nada.');
      }
      status = 'open';
    } else if (wanted === 'applied') {
      return deny(
        'transition',
        'Salve a resposta antes de marcar a dúvida como aplicada.'
      );
    } else {
      status = wanted ?? 'answered';
    }
  } else if (wanted === undefined) {
    status = current.status;
  } else if (wanted === 'answered' && !answer) {
    return deny('transition', 'Escreva a resposta antes de marcar respondida.');
  } else if (
    wanted === 'applied' &&
    current.status !== 'answered' &&
    current.status !== 'applied'
  ) {
    return deny(
      'transition',
      'Só uma dúvida respondida pode ser marcada como aplicada.'
    );
  } else {
    status = wanted;
  }

  return {
    ok: true,
    answer,
    status,
    answerChanged,
    statusChanged: status !== current.status,
  };
}
