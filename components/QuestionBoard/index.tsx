'use client';

import Link from 'next/link';
import { useId } from 'react';
import {
  BAND_LABELS,
  KIND_LABELS,
  type IQuestionView,
} from '@/lib/questionView';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { useQuestionBoard, type BoardAccess } from './useQuestionBoard';
import { AlertIcon, CloseIcon, InfoIcon, LockIcon, SearchIcon } from '../Icons';
import QuestionCard from '../QuestionCard';
import QuestionBoardSkeleton from '../QuestionBoardSkeleton';
import StatusTally from './StatusTally';
import Summary from './Summary';
import SideNav from './SideNav';
import QuestionBoardHandles from './handles';
import '@/styles/components/questionBoard.scss';

interface IProps {
  /** Vem do servidor só para quem pode ver; `null` nos demais casos. */
  initialQuestions: IQuestionView[] | null;
  access: BoardAccess;
}

const QuestionBoard = ({ initialQuestions, access }: IProps) => {
  const handles = useCssHandles(QuestionBoardHandles);
  const searchId = useId();
  const board = useQuestionBoard({
    initialQuestions,
    access,
  });

  const action = (variant: 'secondary' | 'ghost', small = false) =>
    `${handles.questionBoardAction} ${applyModifiers(
      handles.questionBoardAction,
      variant
    )}${small ? ` ${applyModifiers(handles.questionBoardAction, 'sm')}` : ''}`;

  if (board.phase === 'loading') return <QuestionBoardSkeleton />;

  if (board.phase === 'error' || board.phase === 'denied') {
    const denied = board.phase === 'denied';
    return (
      <div className={handles.questionBoard}>
        <div
          className={handles.questionPageState}
          role={denied ? undefined : 'alert'}
        >
          <span
            className={`${handles.questionPageStateIcon}${
              denied
                ? ''
                : ` ${applyModifiers(handles.questionPageStateIcon, 'error')}`
            }`}
          >
            {denied ? <LockIcon /> : <AlertIcon />}
          </span>
          <h1 className={handles.questionPageStateTitle}>
            {denied
              ? 'Você não tem acesso a esta página'
              : 'Não foi possível carregar as dúvidas'}
          </h1>
          <p className={handles.questionPageStateText}>
            {denied
              ? 'Se acha que deveria ter, fale com a staff.'
              : 'Confira a conexão e tente de novo. Nenhuma resposta foi perdida.'}
          </p>
          {denied ? (
            <Link href="/" className={action('secondary')}>
              Voltar ao início
            </Link>
          ) : (
            <button
              type="button"
              className={action('secondary')}
              onClick={board.retry}
            >
              Tentar de novo
            </button>
          )}
        </div>
      </div>
    );
  }

  const { total, answered, applied } = board.totals;
  const tags = [
    board.filters.band && {
      label: BAND_LABELS[board.filters.band].name,
      clear: () => board.toggleBand(board.filters.band!),
    },
    board.filters.kind && {
      label: KIND_LABELS[board.filters.kind].name,
      clear: () => board.toggleKind(board.filters.kind!),
    },
  ].filter((tag): tag is { label: string; clear: () => void } => !!tag);

  return (
    <div className={handles.questionBoard}>
      <header className={handles.questionBoardHeader}>
        <h1 className={handles.questionBoardTitle}>Dúvidas do Bestiário</h1>
        <p className={handles.questionBoardLead}>
          O que ficou pendente nas classes e no app. Responda no próprio cartão;
          a equipe aplica as respostas nas classes depois.
        </p>
        <p className={handles.questionBoardSummary} aria-live="polite">
          <b className={handles.questionBoardNumber}>{answered}</b> de{' '}
          <b className={handles.questionBoardNumber}>{total}</b> respondidas
          <span className={handles.questionBoardSep} aria-hidden="true">
            ·
          </span>
          <b className={handles.questionBoardNumber}>{applied}</b> aplicadas
        </p>
      </header>

      {board.noticeOpen && (
        <div className={handles.questionBoardNotice} role="note">
          <InfoIcon />
          <p>
            <b>Todas as dúvidas começam como Abertas.</b> O status muda conforme
            as respostas são dadas e aplicadas.
          </p>
          <button
            type="button"
            className={handles.questionBoardNoticeClose}
            aria-label="Fechar aviso"
            onClick={board.dismissNotice}
          >
            <CloseIcon />
          </button>
        </div>
      )}

      <StatusTally
        selected={board.filters.status}
        counts={board.statusCounts}
        onToggle={board.toggleStatus}
      />

      <Summary
        band={board.filters.band}
        kind={board.filters.kind}
        bandCounts={board.bandCounts}
        kindCounts={board.kindCounts}
        bars={board.bars}
        onBand={board.toggleBand}
        onKind={board.toggleKind}
        onGoTo={board.goTo}
      />

      <div className={handles.questionTools}>
        <div className={handles.questionSearch}>
          <label className={handles.questionBoardSrOnly} htmlFor={searchId}>
            Buscar dúvida
          </label>
          <SearchIcon className={handles.questionSearchIcon} />
          <input
            id={searchId}
            type="search"
            className={handles.questionSearchInput}
            value={board.filters.query}
            placeholder="Buscar (ex.: Aevum, Reserva de Ki, nível 7)"
            onChange={(event) => board.changeQuery(event.target.value)}
          />
        </div>
        {board.hasActiveFilters && (
          <div className={handles.questionActiveFilters}>
            {tags.map((tag) => (
              <button
                key={tag.label}
                type="button"
                className={handles.questionFilterTag}
                aria-label={`Tirar filtro ${tag.label}`}
                onClick={tag.clear}
              >
                {tag.label}
                <CloseIcon />
              </button>
            ))}
            <button
              type="button"
              className={action('ghost', true)}
              onClick={board.clearFilters}
            >
              Limpar filtros
            </button>
          </div>
        )}
      </div>

      <div className={handles.questionLayout}>
        <SideNav
          groups={board.groups}
          currentAnchor={board.currentAnchor}
          onGoTo={board.goTo}
        />
        <div className={handles.questionMain}>
          {board.groups.length === 0 ? (
            <div className={handles.questionEmpty}>
              <b>Nenhuma dúvida com esses filtros</b>
              <span>
                {Object.values(board.filters.status).every((on) => !on)
                  ? 'Marque pelo menos um status acima.'
                  : 'Tente outra busca ou tire um filtro.'}
              </span>
              <button
                type="button"
                className={action('secondary', true)}
                onClick={board.clearFilters}
              >
                Limpar filtros
              </button>
            </div>
          ) : (
            <>
              <p className={handles.questionCount} aria-live="polite">
                {board.visible} {board.visible === 1 ? 'dúvida' : 'dúvidas'} no
                filtro atual
              </p>
              {board.groups.map((group) => {
                const project = group.band === 'project';
                const titleId = `${group.anchor}-title`;
                return (
                  <section
                    key={group.band}
                    className={handles.questionGroup}
                    aria-labelledby={titleId}
                  >
                    <header
                      id={group.anchor}
                      className={`${handles.questionGroupHead}${
                        project
                          ? ` ${applyModifiers(handles.questionGroupHead, 'project')}`
                          : ''
                      }`}
                    >
                      <span className={handles.questionGroupKicker}>
                        {project ? 'Grupo à parte' : 'Narrador'}
                      </span>
                      <h2 className={handles.questionGroupTitle} id={titleId}>
                        {BAND_LABELS[group.band].name}
                        <span className={handles.questionGroupCount}>
                          {group.count}
                        </span>
                      </h2>
                      <p className={handles.questionGroupSub}>
                        {BAND_LABELS[group.band].sub}
                      </p>
                    </header>
                    {group.sections.map((section) => (
                      <section
                        key={section.key}
                        id={section.anchor}
                        className={handles.questionSection}
                        aria-labelledby={`${section.anchor}-title`}
                      >
                        <div className={handles.questionSectionHead}>
                          <h3
                            className={handles.questionSectionTitle}
                            id={`${section.anchor}-title`}
                          >
                            {section.title}
                          </h3>
                          <span className={handles.questionSectionCount}>
                            {section.items.length}
                          </span>
                          {section.subtitle && (
                            <p className={handles.questionSectionSub}>
                              {section.subtitle}
                            </p>
                          )}
                        </div>
                        <div className={handles.questionList}>
                          {section.items.map((question) => (
                            <QuestionCard
                              key={question.key}
                              question={question}
                              onChange={board.replaceQuestion}
                              onDirtyChange={board.setDirty}
                            />
                          ))}
                        </div>
                      </section>
                    ))}
                  </section>
                );
              })}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default QuestionBoard;
