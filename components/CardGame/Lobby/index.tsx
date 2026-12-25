'use client';

import { useEffect, useRef } from 'react';
import { RULES } from '@/lib/cardGame/rules';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { TDeckStatus } from '@/hooks/useDeck';
import { BlotIcon, DeckBoxIcon } from '../../Icons';
import Foe from '../Foe';
import LobbyHandles from './handles';

interface IProps {
  canPlay: boolean;
  /** Why the account's deck cannot be played. */
  problem: string | null;
  onPlay: () => void;
  /** Offered when the account's deck cannot be used. */
  onPlayHouse?: () => void;
  onLeave: () => void;
  deckStatus: TDeckStatus;
  /** Cards in the stored deck. */
  savedSize: number;
  /** Back from the builder: the box takes the focus again. */
  returning: boolean;
  /** Opens the builder, or retries a deck that did not load. */
  onBuild: () => void;
}

const boxNote = (status: TDeckStatus, size: number) => {
  if (status === 'loading') return 'Abrindo a caixa...';
  if (status === 'error') return 'Não abriu. Tentar de novo';
  if (status === 'guest') return 'Sem conta. Identificar de novo';
  const missing = RULES.deckSize - size;
  if (!missing) return `Selado, ${size} cartas`;
  const count = Math.abs(missing);
  const cards = count === 1 ? 'carta' : 'cartas';
  if (missing > 0) {
    return `Rascunho: ${count === 1 ? 'falta' : 'faltam'} ${count} ${cards}`;
  }
  return `Rascunho: ${count === 1 ? 'sobra' : 'sobram'} ${count} ${cards}`;
};

const Lobby = ({
  canPlay,
  problem,
  onPlay,
  onPlayHouse,
  onLeave,
  deckStatus,
  savedSize,
  returning,
  onBuild,
}: IProps) => {
  const handles = useCssHandles(LobbyHandles);
  const boxRef = useRef<HTMLButtonElement>(null);
  const bad =
    deckStatus === 'error' ||
    deckStatus === 'guest' ||
    (deckStatus === 'ready' && savedSize !== RULES.deckSize);

  useEffect(() => {
    if (returning) boxRef.current?.focus({ preventScroll: true });
  }, [returning]);

  return (
    <>
      <Foe />
      <section className={handles.cardGameLobby}>
        <h1 className={handles.cardGameLobbyTitle}>Cartas da Taverna</h1>
        <p className={handles.cardGameLobbyLead}>
          O Encapuzado embaralha devagar e aponta a cadeira vazia.
        </p>
        <ul className={handles.cardGameLobbyRules}>
          <li>Cada vela começa com {RULES.startingLife} de vida.</li>
          <li>Um Veio de Mana por turno paga as suas cartas.</li>
          <li>Ataque com a adaga, passe o turno no sino.</li>
          <li>Quem apagar a vela do outro leva a mesa.</li>
        </ul>
        <button
          type="button"
          className={handles.cardGameLobbyPlay}
          disabled={!canPlay}
          onClick={onPlay}
        >
          <BlotIcon />
          Jogar
        </button>
        {problem && (
          <p className={handles.cardGameLobbyProblem} role="status">
            {problem}
          </p>
        )}
        {onPlayHouse && (
          <button
            type="button"
            className={handles.cardGameLobbyHouse}
            onClick={onPlayHouse}
          >
            Jogar com o baralho da casa
          </button>
        )}
        <button
          type="button"
          className={handles.cardGameLobbyLeave}
          onClick={onLeave}
        >
          Levantar da mesa
        </button>
      </section>
      <button
        ref={boxRef}
        type="button"
        className={handles.cardGameLobbyBox}
        disabled={deckStatus === 'loading'}
        onClick={onBuild}
      >
        <DeckBoxIcon className={handles.cardGameLobbyBoxArt} />
        <span className={handles.cardGameLobbyBoxLabel}>Montar o baralho</span>
        <span
          className={`${handles.cardGameLobbyBoxNote}${
            bad ? ` ${handles.cardGameLobbyBoxNote}--bad` : ''
          }`}
        >
          {boxNote(deckStatus, savedSize)}
        </span>
      </button>
    </>
  );
};

export default Lobby;
