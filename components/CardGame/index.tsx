'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { TCardArtMap } from '@/lib/cardArt';
import type { IAudioManifest } from '@/lib/cardGame/audio';
import { useCssHandles } from '@/hooks/useCssHandles';
import { useDeck } from '@/hooks/useDeck';
import { useTavern } from '@/hooks/useTavern';
import { useTavernMatch } from '@/hooks/useTavernMusic';
import { DECK } from '@/lib/cardGame/cards/placeholder';
import { deckSizeOf } from '@/lib/cardGame/deck/validate';
import type { IDeckEntry } from '@/lib/cardGame/types';
import { tavernMusic } from '@/lib/tavernMusic';
import { newSeed, useCardGame } from './useCardGame';
import { useStageScale } from './useStageScale';
import { useTavernAudio } from './useTavernAudio';
import MusicBox from '../MusicBox';
import DeckBuilder from './DeckBuilder';
import Lobby from './Lobby';
import Table from './Table';
import CardGameHandles from './handles';
import '@/styles/components/cardGame.scss';

interface IProps {
  art: TCardArtMap;
  /** cardId -> monster family. */
  families: Record<string, string>;
  audio: IAudioManifest;
}

const CardGame = ({ art, families, audio }: IProps) => {
  const handles = useCssHandles(CardGameHandles);
  const router = useRouter();
  const { base, embed, identify } = useTavern();
  const { controller, snapshot, start } = useCardGame();
  const { roomRef, stageRef, scale, toStage } = useStageScale();
  const sound = useTavernAudio(audio);
  const deck = useDeck();
  // null until the player has been to the builder once.
  const [building, setBuilding] = useState<boolean | null>(null);
  const draft = deck.status === 'ready' && !deck.savedValidation.playable;
  useTavernMatch('cartas', !!snapshot);
  const play = (humanDeck: IDeckEntry[]) => {
    start(humanDeck);
    sound.start();
    // Inside the click: some browsers only start a track from the gesture.
    tavernMusic.setMatch('cartas');
  };
  const leave = () => {
    sound.stop();
    // The embed adds no history entries: they would be the forum page's too.
    if (embed) router.replace(base, { scroll: false });
    else router.push(base);
  };

  return (
    <div ref={roomRef} className={handles.cardGame}>
      <div className={handles.cardGameShade} aria-hidden="true" />
      <div
        ref={stageRef}
        className={handles.cardGameStage}
        style={{ transform: `scale(${scale})` }}
      >
        {controller && snapshot ? (
          <Table
            key={snapshot.matchId}
            art={art}
            controller={controller}
            snapshot={snapshot}
            toStage={toStage}
            onRematch={() => {
              controller.rematch(newSeed());
              tavernMusic.setMatch('cartas');
            }}
            onLeave={leave}
            playSfx={sound.playSfx}
          />
        ) : building ? (
          <DeckBuilder
            deck={deck}
            art={art}
            families={families}
            toStage={toStage}
            onBack={() => setBuilding(false)}
          />
        ) : (
          <>
            <MusicBox />
            <Lobby
              deckStatus={deck.status}
              savedSize={deckSizeOf(deck.saved)}
              returning={building === false}
              onBuild={() => {
                if (deck.status === 'guest') identify?.();
                else if (deck.status === 'error') deck.reload();
                else setBuilding(true);
              }}
              canPlay={deck.status === 'ready' && !draft}
              problem={
                draft
                  ? `Seu baralho é um rascunho. ${deck.savedValidation.issues[0].message}`
                  : deck.loadError
              }
              onPlay={() => play(deck.saved)}
              onPlayHouse={
                draft || deck.status === 'error' || deck.status === 'guest'
                  ? () => play(DECK)
                  : undefined
              }
              onLeave={leave}
            />
          </>
        )}
      </div>
    </div>
  );
};

export default CardGame;
