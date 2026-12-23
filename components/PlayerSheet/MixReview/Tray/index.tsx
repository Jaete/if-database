'use client';

import { useState } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import HeritageTag from '@/components/HeritageTag';
import Spinner from '@/components/Spinner';
import TrayHandles from '../../Tray/handles';
import type { IReviewLine, TReviewDiff } from '../diff';
import MixReviewHandles from '../handles';

interface IProps {
  before: string;
  after: string;
  changed: boolean;
  /** Null until both sides can be compared. */
  diff: TReviewDiff | null;
  pending: string[];
  /** An origin is being fetched. */
  busy: boolean;
  /** Both origins, their sub-races and the strong blood are chosen. */
  ready: boolean;
  /** A typed speed is not a number: nothing is applied. */
  invalidSpeed: boolean;
  /** The stored side could not be read. */
  failed: boolean;
  onRetry: () => void;
  leaving: boolean;
  onUndo: () => void;
  onApply: () => void;
  onStay: () => void;
  onDiscard: () => void;
}

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/** Before and after of the review, and the only way into the sheet's draft. */
const Tray = ({
  before,
  after,
  changed,
  diff,
  pending,
  busy,
  ready,
  invalidSpeed,
  failed,
  onRetry,
  leaving,
  onUndo,
  onApply,
  onStay,
  onDiscard,
}: IProps) => {
  const handles = useCssHandles(MixReviewHandles);
  const tray = useCssHandles(TrayHandles);
  // Open on a wide screen; on the phone it would cover the builder.
  const [more, setMore] = useState(
    () => !window.matchMedia('(max-width: 749px)').matches
  );

  const button = (
    label: string,
    onClick: () => void,
    variant: 'primary' | 'ghost' | 'danger',
    disabled?: boolean
  ) => (
    <button
      type="button"
      className={`${tray.sheetCodexTrayBtn} ${applyModifiers(tray.sheetCodexTrayBtn, variant)}`}
      disabled={disabled}
      onClick={onClick}
    >
      {label}
    </button>
  );

  const counts = diff && (
    <span className={handles.mixRevCounts}>
      {diff.gains.length > 0 && (
        <HeritageTag tone="accent">
          {plural(diff.gains.length, 'entra ou muda', 'entram ou mudam')}
        </HeritageTag>
      )}
      {diff.removes.length > 0 && (
        <HeritageTag tone="warning">
          {plural(diff.removes.length, 'sai', 'saem')}
        </HeritageTag>
      )}
      {diff.hand.length > 0 && (
        <HeritageTag tone="warning">
          {plural(diff.hand.length, 'ajuste à mão', 'ajustes à mão')}
        </HeritageTag>
      )}
      {pending.length > 0 && (
        <HeritageTag>
          {plural(pending.length, 'pendência', 'pendências')}
        </HeritageTag>
      )}
    </span>
  );

  const column = (title: string, lines: IReviewLine[], tone?: string) =>
    lines.length > 0 && (
      <div>
        <h5>{title}</h5>
        <ul className={handles.mixRevList}>
          {lines.map((line) => (
            <li key={`${line.label}${line.text}`}>
              <span className={tone}>{line.label}</span>{' '}
              <small>{line.text}</small>
            </li>
          ))}
        </ul>
      </div>
    );

  if (leaving) {
    return (
      <section
        className={handles.mixRevTray}
        role="alertdialog"
        aria-label="Sair sem aplicar"
      >
        <div className={handles.mixRevTrayTop}>
          <div className={handles.mixRevTrayMain}>
            <p>
              <b>Há mudanças que não foram aplicadas.</b> Voltar agora descarta
              tudo.
            </p>
            {counts}
          </div>
          <div className={tray.sheetCodexTrayActs}>
            {button('Continuar revisando', onStay, 'ghost')}
            {button('Descartar e voltar', onDiscard, 'danger')}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className={handles.mixRevTray} aria-label="Mudanças">
      <div className={handles.mixRevTrayTop}>
        <div className={handles.mixRevTrayMain}>
          {busy ? (
            <p>
              <Spinner>Refazendo a mistura…</Spinner>
            </p>
          ) : !changed ? (
            <p>
              Nada mudou ainda. Hoje: <b>{before}</b>.
            </p>
          ) : (
            <>
              <p>
                {before === after ? (
                  <>
                    <b>Mesmas origens</b>, escolhas diferentes
                  </>
                ) : (
                  <>
                    {before} <span aria-hidden="true">→</span> <b>{after}</b>
                  </>
                )}
              </p>
              {diff ? (
                <span className={handles.mixRevCounts}>
                  {counts}
                  <button
                    type="button"
                    aria-expanded={more}
                    onClick={() => setMore(!more)}
                  >
                    {more ? 'Recolher mudanças' : 'Ver mudanças'}
                  </button>
                </span>
              ) : (
                !failed && <Spinner>Comparando com a ficha…</Spinner>
              )}
            </>
          )}
          {failed && (
            <p role="alert">
              Não deu para ler a mistura de hoje.{' '}
              {button('Tentar de novo', onRetry, 'ghost')}
            </p>
          )}
          {invalidSpeed && (
            <p role="alert">
              Corrija o deslocamento inválido em Concessões para aplicar.
            </p>
          )}
          {changed && !ready && !busy && (
            <p>
              Para aplicar, faltam as duas origens com sub-raça e o Sangue
              Forte.
            </p>
          )}
        </div>
        <div className={tray.sheetCodexTrayActs}>
          {button('Desfazer', onUndo, 'ghost', !changed || busy)}
          {button(
            'Aplicar à ficha',
            onApply,
            'primary',
            !changed || !ready || busy || !diff || invalidSpeed
          )}
        </div>
      </div>
      {changed && more && diff && !busy && (
        <div className={handles.mixRevColumns}>
          {column('Entra ou muda', diff.gains, handles.mixRevIn)}
          {column('Sai da ficha', diff.removes, handles.mixRevOut)}
          {column('Ajustar à mão', diff.hand)}
          {pending.length > 0 && (
            <div>
              <h5>Fica pendente</h5>
              <ul className={handles.mixRevList}>
                {pending.map((text) => (
                  <li key={text}>{text}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
};

export default Tray;
