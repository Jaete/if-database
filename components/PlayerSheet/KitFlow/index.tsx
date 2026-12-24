'use client';

import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { sheetSounds } from '@/lib/sheetSounds';
import InlineNotice from '../../InlineNotice';
import LevelUpButton from '../../LevelUpButton';
import { CheckIcon, ClassSigilIcon } from '../../Icons';
import LevelUpViewHandles from '../LevelUpView/handles';
import { useDialogFocus } from '../LevelUpView/useDialogFocus';
import KitFlowHandles from './handles';
import '@/styles/components/levelUp.scss';
import '@/styles/components/kitFlow.scss';

export interface IKitStep {
  id: string;
  title: string;
  desc: string;
  done: boolean;
  /** What the review says while the step is open. */
  miss?: string;
  /** Not counted as a choice. */
  optional?: boolean;
  render: () => ReactNode;
}

interface IProps {
  kicker: string;
  title: ReactNode;
  label: string;
  /** Without the review, which the frame adds. */
  steps: IKitStep[];
  /** Rows of the review, over the pending ones. */
  review: (go: (id: string) => void) => ReactNode;
  seal: {
    label: string;
    warnings?: ReactNode;
    /** The way back from the dialog to a step worth another look. */
    back?: { label: string; step: string };
  };
  busy: boolean;
  error: string;
  conflict: boolean;
  /** The sheet no longer takes this level: only reloading it helps. */
  lost?: boolean;
  onRefresh: () => void;
  onSeal: () => Promise<boolean>;
  onExit: () => void;
  /** A dialog of a step is open: the frame stays still behind it. */
  blocked?: boolean;
  overlay?: ReactNode;
}

const SealConfirm = ({
  label,
  warnings,
  cancelLabel = 'Rever',
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  label: string;
  warnings?: ReactNode;
  cancelLabel?: string;
  busy: boolean;
  error: string;
  onCancel: () => void;
  onConfirm: () => void;
}) => {
  const handles = useCssHandles(LevelUpViewHandles);
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogFocus(panelRef as RefObject<HTMLElement | null>);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      onCancel();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [onCancel]);
  return (
    <div className={handles.luVeil}>
      <div
        ref={panelRef}
        tabIndex={-1}
        className={handles.luSealDlg}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="kf-seal-title"
      >
        <div className={handles.luWax}>
          <ClassSigilIcon />
        </div>
        <h3 id="kf-seal-title">{label}?</h3>
        <p>O que está na revisão passa a valer na ficha.</p>
        {warnings && <ul className={handles.luWarnList}>{warnings}</ul>}
        {error && (
          <p role="alert" className={handles.luError}>
            {error}
          </p>
        )}
        <div className={handles.luDialogActs}>
          <LevelUpButton onClick={onCancel}>{cancelLabel}</LevelUpButton>
          <LevelUpButton
            variant="primary"
            size="lg"
            busy={busy}
            onClick={onConfirm}
          >
            {label}
          </LevelUpButton>
        </div>
      </div>
    </div>
  );
};

/** The frame of a class 2.0 flow: one step at a time, then review and seal. */
const KitFlow = ({
  kicker,
  title,
  label,
  steps,
  review,
  seal,
  busy,
  error,
  conflict,
  lost,
  onRefresh,
  onSeal,
  onExit,
  blocked,
  overlay,
}: IProps) => {
  const handles = useCssHandles(LevelUpViewHandles);
  const own = useCssHandles(KitFlowHandles);
  const [currentId, setCurrentId] = useState(steps[0]?.id ?? 'rev');
  const [asking, setAsking] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const counted = steps.filter((s) => !s.optional);
  const doneCount = counted.filter((s) => s.done).length;
  const missing = steps.filter((s) => !s.done);
  const ids = [...steps.map((s) => s.id), 'rev'];
  const at = Math.max(0, ids.indexOf(currentId));
  const step = steps[at];
  // A conflict ends the question: the frame must answer again.
  if (asking && conflict) setAsking(false);
  const held = !!blocked || asking;

  const go = (id: string) => {
    setCurrentId(id);
    sheetSounds.play('pageTurn');
  };

  // Also on a conflict: the dialog that had the focus is gone.
  useEffect(() => {
    rootRef.current?.focus({ preventScroll: true });
  }, [conflict]);
  useEffect(() => {
    if (held) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      onExit();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onExit, held]);

  const items = [
    ...steps,
    {
      id: 'rev',
      title: 'Revisão',
      done: false,
      desc: missing.length
        ? `${missing.length} ${missing.length === 1 ? 'pendência' : 'pendências'}`
        : 'Tudo pronto',
    },
  ];
  const pips = counted.map((s) => (
    <i key={s.id} data-on={s.done || undefined} />
  ));

  return (
    <div
      ref={rootRef}
      tabIndex={-1}
      className={handles.luView}
      role="dialog"
      aria-label={label}
    >
      <div className={handles.luViewTop} inert={held || undefined}>
        <ClassSigilIcon className={handles.luViewEmblem} />
        <div className={handles.luViewHead}>
          <small>{kicker}</small>
          <h2 className={own.kfTitle}>{title}</h2>
        </div>
        <div className={handles.luViewTopRight}>
          <LevelUpButton variant="ghost" onClick={onExit}>
            Continuar depois
          </LevelUpButton>
        </div>
      </div>
      {conflict && (
        <div className={own.kfConflict} inert={held || undefined}>
          <InlineNotice tone="info">
            <b>A ficha mudou enquanto você escolhia.</b> Suas escolhas continuam
            aqui; atualize para conferir se todas ainda valem.
            {error && ` ${error}`}
          </InlineNotice>
          <LevelUpButton variant="primary" busy={busy} onClick={onRefresh}>
            Atualizar e conferir
          </LevelUpButton>
        </div>
      )}
      {lost && error && !conflict && (
        <div className={own.kfConflict} role="alert">
          <InlineNotice tone="info">
            <b>{error}</b> Recarregue a ficha para ver como ela está.
          </InlineNotice>
          <LevelUpButton
            variant="primary"
            onClick={() => window.location.reload()}
          >
            Recarregar a ficha
          </LevelUpButton>
        </div>
      )}
      <div className={handles.luMain} inert={held || undefined}>
        <ol className={handles.luSteps} aria-label={label}>
          {items.map((s, i) => (
            <li key={s.id}>
              <button
                type="button"
                className={`${handles.luStep}${s.done ? ` ${handles.luStep}--done` : ''}`}
                aria-current={i === at ? 'step' : undefined}
                onClick={() => go(s.id)}
              >
                <span className={handles.luStepNum}>
                  {s.done ? <CheckIcon width={11} height={11} /> : i + 1}
                </span>
                <span className={handles.luStepTitle}>{s.title}</span>
                <span className={handles.luStepDesc}>{s.desc}</span>
              </button>
            </li>
          ))}
        </ol>
        {step ? (
          <Fragment key={step.id}>{step.render()}</Fragment>
        ) : (
          <div className={`${handles.luContent} ${handles.luContent}--single`}>
            <div className={handles.luPane}>
              <div className={handles.luPaneHead}>
                <h3>Revisão</h3>
                <p>
                  {missing.length
                    ? 'Falta resolver o que está marcado.'
                    : 'Confira antes de confirmar.'}
                </p>
              </div>
              <div className={handles.luReview}>
                {missing.map((s) => (
                  <div
                    key={s.id}
                    className={`${handles.luReviewRow} ${handles.luReviewRow}--miss`}
                  >
                    <span data-k>{s.title}</span>
                    <span data-v>{s.miss}</span>
                    <button type="button" onClick={() => go(s.id)}>
                      Mudar
                    </button>
                  </div>
                ))}
                {review(go)}
              </div>
            </div>
          </div>
        )}
      </div>
      <div className={handles.luFoot} inert={held || undefined}>
        <div className={handles.luFootProg}>
          <span className={handles.luPips}>{pips}</span>
          <span>
            <b>
              {doneCount} de {counted.length}
            </b>{' '}
            <span data-long>etapas prontas</span>
          </span>
        </div>
        <div className={handles.luFootActs}>
          {at > 0 && (
            <LevelUpButton onClick={() => go(ids[at - 1])}>
              Voltar
            </LevelUpButton>
          )}
          {step ? (
            <LevelUpButton
              variant="primary"
              size="lg"
              onClick={() => go(ids[at + 1])}
            >
              Continuar
            </LevelUpButton>
          ) : (
            <LevelUpButton
              variant="primary"
              size="lg"
              className={handles.luSealBtn}
              disabled={missing.length > 0 || conflict || lost}
              onClick={() => {
                setAsking(true);
                sheetSounds.play('paperSlide');
              }}
            >
              {seal.label}
            </LevelUpButton>
          )}
        </div>
      </div>
      {asking && (
        <SealConfirm
          label={seal.label}
          warnings={seal.warnings}
          cancelLabel={seal.back?.label}
          busy={busy}
          error={error}
          onCancel={() => {
            setAsking(false);
            if (seal.back) go(seal.back.step);
          }}
          onConfirm={() => void onSeal()}
        />
      )}
      {overlay}
      {!asking && !held && error && !conflict && !lost && (
        <p role="alert" className={handles.luError}>
          {error}
        </p>
      )}
    </div>
  );
};

export default KitFlow;
