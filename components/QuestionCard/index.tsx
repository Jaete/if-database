'use client';

import { type KeyboardEvent, useId } from 'react';
import type { QuestionKind } from '@/db/questions/question';
import { QUESTION_ANSWER_MAX } from '@/lib/questionState';
import {
  KIND_LABELS,
  STATUS_LABELS,
  formatAnswerCounter,
  formatQuestionDate,
  type IQuestionView,
} from '@/lib/questionView';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { useQuestionCard } from './useQuestionCard';
import {
  AlertIcon,
  BlankPageIcon,
  CheckIcon,
  ChevronUpIcon,
  EyeIcon,
  ForkIcon,
  InfoIcon,
  PencilIcon,
  SyncIcon,
} from '../Icons';
import QuestionBody from '../QuestionBody';
import QuestionStatusMark from '../QuestionStatusMark';
import QuestionStatusPicker from '../QuestionStatusPicker';
import QuestionCardHandles from './handles';
import '@/styles/components/questionCard.scss';

interface IProps {
  question: IQuestionView;
  onChange: (question: IQuestionView) => void;
  onDirtyChange?: (key: string, dirty: boolean) => void;
}

/** Garante o ponto final antes de emendar outra frase. */
const withPeriod = (text: string) => {
  const trimmed = text.trim();
  return /[.!?…]$/.test(trimmed) ? trimmed : `${trimmed}.`;
};

const KIND_ICONS: Record<QuestionKind, typeof EyeIcon> = {
  decide: ForkIcon,
  missingText: BlankPageIcon,
  verify: EyeIcon,
};

/** Quem mexeu por último na dúvida atual, para o aviso de conflito. */
const lastActor = (q: IQuestionView) =>
  q.status === 'applied'
    ? { by: q.appliedBy, at: q.appliedAt }
    : q.status === 'answered' && q.answeredBy
      ? { by: q.answeredBy, at: q.answeredAt }
      : { by: q.statusChangedBy, at: q.statusChangedAt };

const QuestionCard = ({ question, onChange, onDirtyChange }: IProps) => {
  const handles = useCssHandles(QuestionCardHandles);
  const id = useId();
  const card = useQuestionCard(question, onChange, onDirtyChange);
  const answer = question.answer ?? '';
  const KindIcon = KIND_ICONS[question.kind];
  const busy = card.saving || card.statusSaving;

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void card.save();
    } else if (event.key === 'Escape' && answer && !card.saving) {
      event.preventDefault();
      card.cancel();
    }
  };

  const button = (variant: 'primary' | 'secondary' | 'ghost', small = false) =>
    `${handles.questionBtn} ${applyModifiers(handles.questionBtn, variant)}${
      small ? ` ${applyModifiers(handles.questionBtn, 'sm')}` : ''
    }`;

  const renderMeta = () => {
    const lines: React.ReactNode[] = [];
    if (question.status === 'applied') {
      lines.push(
        <span key="applied">
          Aplicada por <b>{question.appliedBy}</b> em{' '}
          <time dateTime={question.appliedAt}>
            {formatQuestionDate(question.appliedAt)}
          </time>
        </span>
      );
    }
    if (question.status === 'open' && answer && question.statusChangedBy) {
      lines.push(
        <span key="reopened">
          Reaberta por <b>{question.statusChangedBy}</b> em{' '}
          <time dateTime={question.statusChangedAt}>
            {formatQuestionDate(question.statusChangedAt)}
          </time>
        </span>
      );
    }
    if (answer) {
      lines.push(
        <span key="answered">
          Respondida por <b>{question.answeredBy}</b> em{' '}
          <time dateTime={question.answeredAt}>
            {formatQuestionDate(question.answeredAt)}
          </time>
        </span>
      );
    }
    return lines.length ? (
      <div className={handles.questionAnswerMeta}>{lines}</div>
    ) : null;
  };

  const renderConflict = () => {
    if (!card.conflict) return null;
    const { current, source } = card.conflict;
    const fromStatus = source === 'status';
    const actor = lastActor(current);
    return (
      <div
        className={`${handles.questionAlert} ${applyModifiers(handles.questionAlert, 'conflict')}`}
        role="alert"
      >
        <SyncIcon />
        <div className={handles.questionAlertBody}>
          <p>
            <b>Outra pessoa alterou esta dúvida</b> enquanto você mexia.{' '}
            {fromStatus
              ? 'O status mudou antes de a sua escolha chegar.'
              : 'Nada do seu texto foi perdido.'}
          </p>
          <span className={handles.questionAlertQuoteMeta}>
            Versão atual: {STATUS_LABELS[current.status].name}
            {actor.by ? (
              <>
                {' '}
                por <b>{actor.by}</b>
                {actor.at ? ` em ${formatQuestionDate(actor.at)}` : ''}
              </>
            ) : null}
          </span>
          {current.answer ? (
            <pre className={handles.questionAlertQuote}>{current.answer}</pre>
          ) : null}
          <div className={handles.questionAlertActions}>
            <button
              ref={card.refs.conflictRef}
              type="button"
              className={button('secondary', true)}
              onClick={card.loadNewVersion}
            >
              <SyncIcon />
              Carregar a versão nova
            </button>
            {!fromStatus && (
              <button
                type="button"
                className={button('ghost', true)}
                onClick={card.discard}
              >
                Descartar meu texto
              </button>
            )}
          </div>
          {!fromStatus && (
            <p className={handles.questionHint}>
              Carregar mantém o seu texto no campo abaixo. Depois é só salvar de
              novo, se quiser substituir.
            </p>
          )}
        </div>
      </div>
    );
  };

  const renderView = () => (
    <>
      <p className={handles.questionAnswerText}>{answer}</p>
      <div className={handles.questionAnswerRow}>
        {renderMeta()}
        <div className={handles.questionAnswerActions}>
          {card.flash && (
            <span className={handles.questionFlash} role="status">
              <CheckIcon />
              Resposta salva
            </span>
          )}
          <button
            ref={card.refs.editRef}
            type="button"
            className={button('secondary', true)}
            onClick={card.startEdit}
          >
            <PencilIcon />
            Editar
          </button>
        </div>
      </div>
      <div className={handles.questionAnswerRow}>
        <QuestionStatusPicker
          status={question.status}
          hasAnswer={!!answer}
          busy={card.statusSaving}
          error={card.statusError}
          onSelect={(status) => void card.changeStatus(status)}
        />
        {card.statusSaving && (
          <span className={handles.questionHint} role="status">
            Salvando status…
          </span>
        )}
      </div>
    </>
  );

  const renderEdit = () => {
    const emptyDraft = !card.draft.trim();
    return (
      <>
        {card.loaded && answer && (
          <div
            className={`${handles.questionAlert} ${applyModifiers(handles.questionAlert, 'note')}`}
            role="status"
          >
            <InfoIcon />
            <div className={handles.questionAlertBody}>
              <p>
                Versão nova carregada. O seu texto continua no campo; salvar
                substitui a resposta de <b>{question.answeredBy}</b>.
              </p>
              <pre className={handles.questionAlertQuote}>{answer}</pre>
            </div>
          </div>
        )}
        {question.status === 'applied' && (
          <p className={handles.questionHint}>
            Esta resposta já foi aplicada. Salvar uma versão nova volta a dúvida
            para Respondida, para ser aplicada de novo.
          </p>
        )}
        <label className={handles.questionSrOnly} htmlFor={`${id}-field`}>
          Resposta para: {question.title}
        </label>
        <textarea
          ref={card.refs.fieldRef}
          id={`${id}-field`}
          className={`${handles.questionAnswerField}${
            card.over
              ? ` ${applyModifiers(handles.questionAnswerField, 'over')}`
              : ''
          }`}
          rows={4}
          maxLength={QUESTION_ANSWER_MAX + QUESTION_ANSWER_MAX / 10}
          placeholder="Escreva a resposta…"
          value={card.draft}
          readOnly={card.saving}
          aria-describedby={`${id}-count${card.error ? ` ${id}-error` : ''}`}
          onChange={(event) => card.setDraft(event.target.value)}
          onKeyDown={handleKeyDown}
        />
        {card.error && (
          <div
            id={`${id}-error`}
            className={`${handles.questionAlert} ${applyModifiers(handles.questionAlert, 'error')}`}
            role="alert"
          >
            <AlertIcon />
            <div className={handles.questionAlertBody}>
              <p>
                <b>Não foi possível salvar.</b> {withPeriod(card.error)} O seu
                texto continua no campo.
              </p>
              <div className={handles.questionAlertActions}>
                <button
                  type="button"
                  className={button('secondary', true)}
                  onClick={() => void card.save()}
                >
                  Tentar de novo
                </button>
              </div>
            </div>
          </div>
        )}
        {card.confirmingDiscard && (
          <div
            className={`${handles.questionAlert} ${applyModifiers(handles.questionAlert, 'note')}`}
            role="alert"
          >
            <AlertIcon />
            <div className={handles.questionAlertBody}>
              <p>
                <b>Descartar as alterações?</b> O texto que você escreveu será
                perdido.
              </p>
              <div className={handles.questionAlertActions}>
                <button
                  ref={card.refs.confirmRef}
                  type="button"
                  className={button('secondary', true)}
                  onClick={card.keepEditing}
                >
                  Continuar editando
                </button>
                <button
                  type="button"
                  className={button('ghost', true)}
                  onClick={card.confirmDiscard}
                >
                  Descartar
                </button>
              </div>
            </div>
          </div>
        )}
        <div className={handles.questionAnswerFoot}>
          <div className={handles.questionAnswerInfo}>
            <span
              id={`${id}-count`}
              className={`${handles.questionCounter}${
                card.over
                  ? ` ${applyModifiers(handles.questionCounter, 'over')}`
                  : card.near
                    ? ` ${applyModifiers(handles.questionCounter, 'near')}`
                    : ''
              }`}
            >
              {formatAnswerCounter(card.length, QUESTION_ANSWER_MAX)}
            </span>
            {card.dirty && !card.saving && (
              <span className={handles.questionDraftMark}>
                Rascunho não salvo
              </span>
            )}
            <span className={handles.questionKbdWrap}>
              <kbd className={handles.questionKbd}>Ctrl</kbd> +{' '}
              <kbd className={handles.questionKbd}>Enter</kbd> salva
            </span>
          </div>
          <div className={handles.questionAnswerActions}>
            {answer && !card.saving && (
              <button
                type="button"
                className={button('ghost')}
                onClick={card.cancel}
              >
                Cancelar
              </button>
            )}
            <button
              type="button"
              className={button('primary')}
              disabled={!card.canSave}
              aria-busy={card.saving || undefined}
              onClick={() => void card.save()}
            >
              {card.saving ? (
                <>
                  <span
                    className={handles.questionSpinner}
                    aria-hidden="true"
                  />
                  Salvando…
                </>
              ) : emptyDraft && answer ? (
                'Apagar resposta'
              ) : (
                'Salvar resposta'
              )}
            </button>
          </div>
        </div>
        {card.saving && (
          <span className={handles.questionSrOnly} role="status">
            Salvando resposta
          </span>
        )}
        <p className={handles.questionHint}>
          Salvar marca a dúvida como Respondida
          {answer
            ? '.'
            : '. Quebras de linha são mantidas; o status aparece depois da primeira resposta.'}
        </p>
      </>
    );
  };

  return (
    <article
      id={`question-${question.key}`}
      className={handles.questionCard}
      aria-labelledby={`${id}-title`}
    >
      <div className={handles.questionCardTop}>
        <span
          className={`${handles.questionKindTag} ${applyModifiers(handles.questionKindTag, question.kind)}`}
        >
          <KindIcon className={handles.questionKindIcon} />
          {KIND_LABELS[question.kind].name}
        </span>
        {question.alsoAbove10 && (
          <span
            className={handles.questionAboveTag}
            title="Parte da dúvida vale também acima do nível 10"
          >
            <ChevronUpIcon className={handles.questionKindIcon} />
            também acima do 10
          </span>
        )}
        <span className={handles.questionCardGrow} />
        <span
          className={`${handles.questionStatusTag} ${applyModifiers(handles.questionStatusTag, question.status)}`}
        >
          <QuestionStatusMark status={question.status} inherit />
          {STATUS_LABELS[question.status].name}
        </span>
      </div>
      <h4 className={handles.questionCardTitle} id={`${id}-title`}>
        {question.title}
      </h4>
      <QuestionBody body={question.body} table={question.table} />
      <div className={handles.questionAnswer} aria-busy={busy}>
        <div className={handles.questionAnswerRule} id={`${id}-rule`}>
          Resposta
        </div>
        {renderConflict()}
        {card.mode === 'view' && answer ? renderView() : renderEdit()}
      </div>
    </article>
  );
};

export default QuestionCard;
