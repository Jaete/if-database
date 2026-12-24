'use client';

import { useEffect, useRef } from 'react';
import type { IHistory } from '@/lib/diceGame/engine';
import { formatPoints } from '@/lib/diceGame/text';
import { useCssHandles } from '@/hooks/useCssHandles';
import { useEscapeLayer } from '@/hooks/useEscapeLayer';
import { DiceFaceIcon } from '../../Icons';
import { RULES_TABLE } from '../rulesTable';
import LedgerHandles from './handles';

interface IProps {
  history: IHistory[];
  onClose: () => void;
}

/** The rules and the match accounts, enlarged. */
const Ledger = ({ history, onClose }: IProps) => {
  const handles = useCssHandles(LedgerHandles);
  const shutRef = useRef<HTMLButtonElement>(null);
  useEscapeLayer(true, onClose);

  useEffect(() => {
    shutRef.current?.focus({ preventScroll: true });
  }, []);

  const totals = { you: 0, opp: 0 };
  const rows = history.map((entry, i) => {
    totals[entry.side] += entry.points;
    return { ...entry, turn: i + 1, total: totals[entry.side] };
  });

  return (
    <section
      className={handles.diceLedger}
      role="dialog"
      aria-label="Regras e contas da partida"
    >
      <div className={handles.diceLedgerPage}>
        <h2 className={handles.diceLedgerTitle}>O que vale ponto</h2>
        {RULES_TABLE.map((row) => (
          <div key={row.key} className={handles.diceLedgerRule}>
            <span className={handles.diceLedgerExample}>
              {row.dice.map((value, i) => (
                <DiceFaceIcon key={i} value={value} width={31} height={31} />
              ))}
            </span>
            <span>{row.label}</span>
            <b>{row.example ?? row.points}</b>
          </div>
        ))}
        <p className={handles.diceLedgerNote}>
          Trinca vale o número × 100, e cada dado igual a mais dobra. Só conta
          junto o que saiu na mesma rolagem.
        </p>
      </div>
      <div className={handles.diceLedgerPage}>
        <h2 className={handles.diceLedgerTitle}>Contas da partida</h2>
        <ol className={handles.diceLedgerList}>
          {rows.length ? (
            rows.map((row) => (
              <li key={row.turn}>
                <span>{row.turn}</span>
                <span>
                  {row.side === 'you' ? 'Você' : 'Encapuzado'}
                  {!row.points && (
                    <>
                      {' '}
                      <em>
                        estourou
                        {row.lost ? `, perdeu ${formatPoints(row.lost)}` : ''}
                      </em>
                    </>
                  )}
                </span>
                <span>{row.points ? `+${formatPoints(row.points)}` : '0'}</span>
                <b>{formatPoints(row.total)}</b>
              </li>
            ))
          ) : (
            <li>Ninguém guardou pontos ainda.</li>
          )}
        </ol>
        <p className={handles.diceLedgerNote}>
          Rolou e nada pontuou: perde o turno. Os seis separados pontuaram: o
          copo volta com os seis.
        </p>
      </div>
      <button
        ref={shutRef}
        type="button"
        className={handles.diceLedgerShut}
        onClick={onClose}
      >
        Fechar
      </button>
    </section>
  );
};

export default Ledger;
