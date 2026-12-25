'use client';

import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import type { IHistory } from '@/lib/diceGame/engine';
import type { TRuleKey } from '@/lib/diceGame/rules';
import { formatPoints } from '@/lib/diceGame/text';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { useEscapeLayer } from '@/hooks/useEscapeLayer';
import { DiceFaceIcon } from '../../Icons';
import { historyRows } from '../history';
import HowSteps from '../HowSteps';
import { RULES_TABLE } from '../rulesTable';
import RulesSheetHandles from './handles';
import '@/styles/components/diceSheet.scss';

export type TSheetTab = 'points' | 'accounts' | 'how';

interface IProps {
  initial: TSheetTab;
  /** Lines matching the current selection. */
  hits: Set<TRuleKey>;
  history: IHistory[];
  foeName: string;
  onClose: () => void;
}

const TABS: [TSheetTab, string][] = [
  ['points', 'O que vale'],
  ['accounts', 'Contas'],
  ['how', 'Como se joga'],
];

/** How far down the handle is pulled before the sheet shuts. */
const PULL = 60;

/** The handheld book: rules and accounts in a sheet from the bottom. */
const RulesSheet = (props: IProps) => {
  const { initial, hits, history, foeName, onClose } = props;
  const handles = useCssHandles(RulesSheetHandles);
  const [tab, setTab] = useState(initial);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const paperRef = useRef<HTMLDivElement>(null);
  const shutRef = useRef<HTMLButtonElement>(null);
  const tabRefs = useRef<Partial<Record<TSheetTab, HTMLButtonElement>>>({});
  const pulled = useRef<number | null>(null);
  useEscapeLayer(true, onClose);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const opener = document.activeElement as HTMLElement | null;
    dialog.showModal();
    shutRef.current?.focus({ preventScroll: true });
    return () => {
      dialog.close();
      opener?.focus({ preventScroll: true });
    };
  }, []);

  const step = (e: KeyboardEvent) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    const at = TABS.findIndex(([key]) => key === tab);
    const [next] = TABS[(at + by + TABS.length) % TABS.length];
    setTab(next);
    tabRefs.current[next]?.focus();
  };

  const drag = (e: PointerEvent) => {
    if (pulled.current === null || !paperRef.current) return;
    paperRef.current.style.translate = `0 ${Math.max(0, e.clientY - pulled.current)}px`;
  };

  const drop = (e: PointerEvent) => {
    const from = pulled.current;
    pulled.current = null;
    if (from === null || !paperRef.current) return;
    paperRef.current.style.translate = '';
    if (e.type === 'pointerup' && e.clientY - from > PULL) onClose();
  };

  const rows = historyRows(history);

  return (
    <dialog
      ref={dialogRef}
      className={handles.diceSheet}
      aria-label="Pontos e regras"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div ref={paperRef} className={handles.diceSheetPaper}>
        <div
          className={handles.diceSheetPull}
          aria-hidden="true"
          onPointerDown={(e) => {
            pulled.current = e.clientY;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={drag}
          onPointerUp={drop}
          onPointerCancel={drop}
        />
        <div className={handles.diceSheetTabs} role="tablist">
          {TABS.map(([key, label]) => (
            <button
              key={key}
              ref={(el) => {
                tabRefs.current[key] = el ?? undefined;
              }}
              type="button"
              role="tab"
              id={`dice-tab-${key}`}
              aria-selected={key === tab}
              aria-controls="dice-tab-panel"
              tabIndex={key === tab ? 0 : -1}
              className={handles.diceSheetTab}
              onClick={() => setTab(key)}
              onKeyDown={step}
            >
              {label}
            </button>
          ))}
        </div>

        <div
          className={handles.diceSheetText}
          role="tabpanel"
          id="dice-tab-panel"
          aria-labelledby={`dice-tab-${tab}`}
        >
          {tab === 'points' && (
            <>
              <ul className={handles.diceSheetTable}>
                {RULES_TABLE.map((row) => (
                  <li
                    key={row.key}
                    className={
                      hits.has(row.key)
                        ? applyModifiers(handles.diceSheetTable, 'hit')
                        : undefined
                    }
                  >
                    <span className={handles.diceSheetExample}>
                      {row.dice.map((value, i) => (
                        <DiceFaceIcon
                          key={i}
                          value={value}
                          width={19}
                          height={19}
                        />
                      ))}
                    </span>
                    <span>
                      {row.label}
                      {row.example && <small>{row.points}</small>}
                    </span>
                    <b>{row.example ?? row.points}</b>
                  </li>
                ))}
              </ul>
              <p className={handles.diceSheetNote}>
                Trinca vale o número × 100, e cada dado igual a mais dobra. Só
                conta junto o que saiu na mesma rolagem.
              </p>
            </>
          )}
          {tab === 'accounts' && (
            <>
              <ol className={handles.diceSheetAccounts}>
                {rows.length ? (
                  rows.map((row) => (
                    <li key={row.turn}>
                      <span>{row.turn}</span>
                      <span>
                        {row.side === 'you' ? 'Você' : foeName}
                        {!row.points && (
                          <>
                            {' '}
                            <em>
                              estourou
                              {row.lost
                                ? `, perdeu ${formatPoints(row.lost)}`
                                : ''}
                            </em>
                          </>
                        )}
                      </span>
                      <span>
                        {row.points ? `+${formatPoints(row.points)}` : '0'}
                      </span>
                      <b>{formatPoints(row.total)}</b>
                    </li>
                  ))
                ) : (
                  <li className={handles.diceSheetEmpty}>
                    Ninguém guardou pontos ainda.
                  </li>
                )}
              </ol>
              <p className={handles.diceSheetNote}>
                Rolou e nada pontuou: perde o turno. Os seis separados
                pontuaram: o copo volta com os seis.
              </p>
            </>
          )}
          {tab === 'how' && (
            <>
              <HowSteps />
              <p className={handles.diceSheetNote}>
                Quem guardar a meta primeiro leva a mesa. Trincas e sequências
                precisam sair na mesma jogada.
              </p>
            </>
          )}
        </div>

        <button
          ref={shutRef}
          type="button"
          className={handles.diceSheetShut}
          onClick={onClose}
        >
          Fechar o livro
        </button>
      </div>
    </dialog>
  );
};

export default RulesSheet;
