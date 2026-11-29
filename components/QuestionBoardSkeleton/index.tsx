'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import Skeleton, { SkeletonStatus } from '../Skeleton';
import QuestionBoardHandles from '../QuestionBoard/handles';
import QuestionStatusTallyHandles from '../QuestionBoard/StatusTally/handles';
import QuestionCardHandles from '../QuestionCard/handles';
import QuestionBodyHandles from '../QuestionBody/handles';
import QuestionBoardSkeletonHandles from './handles';
import '@/styles/components/questionBoard.scss';
import '@/styles/components/questionCard.scss';
import '@/styles/components/questionBody.scss';
import '@/styles/components/questionBoardSkeleton.scss';

// Texto representativo: a caixa é a da fonte real, então a troca pelo
// conteúdo não desloca nada.
const GHOST_CARDS = [0, 1];
const GHOST_TALLIES = [0, 1, 2];

/** Esqueleto da página de dúvidas: título, contadores e dois cartões. */
const QuestionBoardSkeleton = () => {
  const board = useCssHandles(QuestionBoardHandles);
  const tally = useCssHandles(QuestionStatusTallyHandles);
  const card = useCssHandles(QuestionCardHandles);
  const body = useCssHandles(QuestionBodyHandles);
  const own = useCssHandles(QuestionBoardSkeletonHandles);

  return (
    <div className={board.questionBoard} aria-busy="true">
      <SkeletonStatus>Carregando dúvidas…</SkeletonStatus>
      <header className={board.questionBoardHeader}>
        <h1 className={board.questionBoardTitle}>
          <Skeleton>Dúvidas do Bestiário</Skeleton>
        </h1>
        <p className={board.questionBoardLead}>
          <Skeleton>O que ficou pendente nas classes e no app.</Skeleton>
        </p>
        <p className={board.questionBoardSummary}>
          <Skeleton>00 de 000 respondidas</Skeleton>
        </p>
      </header>
      <div className={tally.questionTally}>
        {GHOST_TALLIES.map((index) => (
          <div key={index} className={tally.questionTallyItem}>
            <span className={tally.questionTallyCount}>
              <Skeleton>00</Skeleton>
            </span>
            <span className={tally.questionTallyName}>
              <Skeleton>Respondidas</Skeleton>
            </span>
            <span className={tally.questionTallyHint}>
              <Skeleton>Falta aplicar</Skeleton>
            </span>
          </div>
        ))}
      </div>
      <div className={board.questionList}>
        {GHOST_CARDS.map((index) => (
          <div key={index} className={card.questionCard}>
            <div className={card.questionCardTop}>
              <span className={own.questionSkeletonTag}>
                <Skeleton>Falta texto</Skeleton>
              </span>
              <span className={card.questionCardGrow} />
              <span className={own.questionSkeletonTag}>
                <Skeleton>Aberta</Skeleton>
              </span>
            </div>
            <h2 className={card.questionCardTitle}>
              <Skeleton>Título de uma dúvida qualquer</Skeleton>
            </h2>
            <div className={body.questionBody}>
              <Skeleton>
                Uma linha de texto da dúvida que ainda não chegou, com tamanho
                parecido com o real e mais um pouco
              </Skeleton>
            </div>
            <div className={card.questionAnswer}>
              <span className={own.questionSkeletonField}>
                <Skeleton />
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default QuestionBoardSkeleton;
