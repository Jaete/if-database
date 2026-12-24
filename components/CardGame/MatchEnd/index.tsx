'use client';

import { CARDS } from '@/lib/cardGame/cards/placeholder';
import type { IMatchView } from '@/lib/cardGame/types';
import { useCssHandles } from '@/hooks/useCssHandles';
import { BlotIcon, CoinPurseIcon } from '../../Icons';
import { HUMAN, RIVAL } from '../layout';
import MatchEndHandles from './handles';

interface IProps {
  view: IMatchView;
  onRematch: () => void;
  onLeave: () => void;
}

const subtitle = ({ winner, endReason }: IMatchView): string => {
  if (winner === 'draw') return 'As duas velas apagaram juntas.';
  if (winner === HUMAN) {
    if (endReason === 'deckOut') return 'O baralho dele acabou antes do seu.';
    return 'A vela dele apagou. O Encapuzado empurra a bolsa para o seu lado.';
  }
  if (endReason === 'concede') return 'Você empurrou as cartas e desistiu.';
  if (endReason === 'deckOut') return 'Seu baralho acabou antes do dele.';
  return 'Sua vela apagou. A próxima rodada é por sua conta.';
};

/** The tavern bill: how the match went, and whether to play again. */
const MatchEnd = ({ view, onRematch, onLeave }: IProps) => {
  const handles = useCssHandles(MatchEndHandles);
  const title =
    view.winner === 'draw'
      ? 'Empate'
      : view.winner === HUMAN
        ? 'Vitória'
        : 'Derrota';
  const rival = view.players[RIVAL];
  const rows: [string, number][] = [
    ['Turnos jogados', view.turn],
    ['Dano na vela dele', rival.damageTaken],
    [
      'Criaturas dele no descarte',
      rival.graveyard.filter((card) => CARDS[card.defId].type === 'creature')
        .length,
    ],
    ['Vida que sobrou', Math.max(0, view.players[HUMAN].life)],
  ];

  return (
    <>
      {view.winner === HUMAN && (
        <CoinPurseIcon className={handles.cardGamePurse} />
      )}
      <section
        className={handles.cardGameBill}
        role="dialog"
        aria-labelledby="cardGameBillTitle"
      >
        <span className={handles.cardGameBillSheet} />
        <h2 id="cardGameBillTitle" className={handles.cardGameBillTitle}>
          {title}
        </h2>
        <p className={handles.cardGameBillLead}>{subtitle(view)}</p>
        <dl className={handles.cardGameBillList}>
          {rows.map(([label, value]) => (
            <div key={label} className={handles.cardGameBillRow}>
              <dt>{label}</dt>
              <dd className={handles.cardGameBillValue}>{value}</dd>
            </div>
          ))}
        </dl>
        <button
          type="button"
          className={handles.cardGameBillSeal}
          onClick={onRematch}
        >
          <BlotIcon className={handles.cardGameBillSealWax} />
          Revanche
        </button>
        <button
          type="button"
          className={handles.cardGameBillLeave}
          onClick={onLeave}
        >
          Levantar da mesa
        </button>
      </section>
    </>
  );
};

export default MatchEnd;
