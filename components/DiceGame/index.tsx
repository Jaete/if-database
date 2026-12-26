'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { primeDiceAudio } from '@/lib/diceGame/audio';
import { selection } from '@/lib/diceGame/engine';
import { HOODED, theFoe } from '@/lib/diceGame/opponents';
import type { IOpponent } from '@/lib/diceGame/opponents';
import type { TRuleKey } from '@/lib/diceGame/rules';
import { seatDiceVoice } from '@/lib/diceGame/voiceAudio';
import { DICE_LINES } from '@/lib/diceGame/voiceLines';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useTavern } from '@/hooks/useTavern';
import { useTavernMatch } from '@/hooks/useTavernMusic';
import { armSounds } from '@/lib/sheetSounds';
import { tavernMusic } from '@/lib/tavernMusic';
import { ArrowLeftIcon, BookBookmarkIcon } from '../Icons';
import MusicBox from '../MusicBox';
import VoiceSwitch from '../VoiceSwitch';
import AskLeave from './AskLeave';
import Balloon from './Balloon';
import Bill from './Bill';
import Goals from './Goals';
import { HANDHELD, TOUCH } from './handheld';
import HandTable from './HandTable';
import Ledger from './Ledger';
import PhysicsAsk from './PhysicsAsk';
import PhysicsSwitch from './PhysicsSwitch';
import PlayerPortrait from './PlayerPortrait';
import Race from './Race';
import RivalBust from './RivalBust';
import RivalCarousel from './RivalCarousel';
import Rivals from './Rivals';
import RulesBook from './RulesBook';
import RulesBooklet from './RulesBooklet';
import RulesSheet from './RulesSheet';
import type { TSheetTab } from './RulesSheet';
import Table from './Table';
import { useBackGuard } from './useBackGuard';
import Tutorial from './Tutorial';
import {
  getServerTutorialSeen,
  getTutorialSeen,
  setTutorialSeen,
  subscribeTutorialSeen,
} from './tutorialPref';
import { useDiceGame } from './useDiceGame';
import { useStageScale } from './useStageScale';
import { useWideRelayout } from './useWideRelayout';
import { GOALS } from './goals';
import DiceGameHandles from './handles';
import '@/styles/components/diceGame.scss';

interface IProps {
  player: { name: string; image?: string };
  /** The city's NPCs; the hooded one sits in every city. */
  rivals: IOpponent[];
}

interface IMatchProps extends IProps {
  onLearn: () => void;
}

/** The room and its real matches. */
const DiceMatch = ({ player, rivals, onLearn }: IMatchProps) => {
  const learnt = useSyncExternalStore(
    subscribeTutorialSeen,
    getTutorialSeen,
    getServerTutorialSeen
  );
  const handles = useCssHandles(DiceGameHandles);
  const router = useRouter();
  const { base, embed } = useTavern();
  const {
    stage,
    attachTable,
    attachCup,
    attachDie,
    controller,
    snapshot,
    cupCount,
    held,
    refusals,
    start,
    roll,
    bank,
    physics,
    setPhysics,
  } = useDiceGame();
  const { roomRef, scale } = useStageScale();
  const [ledger, setLedger] = useState(false);
  const [asking, setAsking] = useState(false);
  // The note shown before the simulated dice, and the latch that opened it.
  const [note, setNote] = useState(false);
  const latchRef = useRef<HTMLElement | null>(null);
  // The opponents' room covers the table; 'back' returns focus to the chair left.
  const [hall, setHall] = useState<'first' | 'back' | null>('first');
  const [booklet, setBooklet] = useState(false);
  // The handheld book, open on one of its pages.
  const [sheet, setSheet] = useState<TSheetTab | null>(null);
  const hand = useMediaQuery(HANDHELD);
  const touch = useMediaQuery(TOUCH);
  const bookRef = useRef<HTMLButtonElement>(null);
  const exitRef = useRef<HTMLButtonElement>(null);

  // The match waits while the rules are open; closing (any way) resumes it.
  // On a phone the leave question covers the table, so it waits there too.
  const waiting = booklet || (hand && (sheet !== null || asking || note));
  useEffect(() => {
    if (!waiting) return;
    controller.pause();
    return () => controller.resume();
  }, [waiting, controller]);

  useWideRelayout(hand, stage, controller, snapshot);

  const { match, screen, bill, foe } = snapshot;
  const playing = screen === 'play';
  useEffect(() => seatDiceVoice(foe.slug), [foe.slug]);
  const over = match.phase === 'over';
  // The painted rooms (rival, then goal) hide the table until the match.
  const covered = hall !== null || !playing;
  const bust = match.phase === 'bust';
  useTavernMatch('dados', playing);
  const drink = GOALS.find((g) => g.goal === match.goal) ?? GOALS[1];

  const hits = new Set<TRuleKey>(
    !playing
      ? []
      : selection(match).groups.flatMap((g) =>
          g.key === 'more'
            ? (['more', g.values[0] === 1 ? 't1' : 't'] as const)
            : [g.key]
        )
  );

  const seatState = (side: 'you' | 'opp') =>
    !playing || over ? 'idle' : match.active === side ? 'on' : 'off';

  const untouched = !match.history.length && match.phase === 'ready';
  const atStake = playing && !over && !untouched;
  const askPhysics = (latch: HTMLElement) => {
    latchRef.current = latch;
    setNote(true);
  };
  const closeNote = () => {
    setNote(false);
    latchRef.current?.focus({ preventScroll: true });
  };
  // Never inside the forum's iframe: the history there is the forum page's too,
  // and the guard's extra entries and `back()` would move it.
  const guarded = !embed && (hand || touch) && (note || (atStake && !hall));
  const leaveNow = useBackGuard(guarded, () => {
    // Back closes the note first, and only that.
    if (note) {
      closeNote();
      return;
    }
    setSheet(null);
    setLedger(false);
    setBooklet(false);
    setAsking((open) => !open);
  });
  const leave = () =>
    leaveNow(() => {
      if (embed) router.replace(base, { scroll: false });
      else router.push(base);
    });
  const exit = () => {
    if (!atStake) leave();
    else setAsking(true);
  };
  const closeLedger = () => {
    setLedger(false);
    bookRef.current?.focus({ preventScroll: true });
  };
  const stay = () => {
    setAsking(false);
    exitRef.current?.focus();
  };
  const ask = asking && playing && !over && (
    <AskLeave onStay={stay} onLeave={leave} />
  );
  // A new match never opens with the leave question still pending.
  const startMatch = (goal: number) => {
    setAsking(false);
    start(goal);
    tavernMusic.setMatch('dados');
  };
  const rematch = () => {
    setAsking(false);
    controller.rematch();
    tavernMusic.setMatch('dados');
  };
  const changeGoal = () => {
    setAsking(false);
    controller.toGoal();
    setHall('back');
  };
  const sit = (opponent: IOpponent) => {
    controller.sit(opponent);
    setHall(null);
  };

  return (
    <div
      ref={roomRef}
      className={`${handles.diceRoom}${hand ? ` ${applyModifiers(handles.diceRoom, 'hand')}` : ''}`}
      // A click anywhere else on the table shuts the ledger.
      onClick={(e) => {
        const target = e.target as Node;
        if (!ledger || bookRef.current?.contains(target)) return;
        if ((target as Element).closest('[role="dialog"]')) return;
        setLedger(false);
      }}
    >
      {hand ? (
        <HandTable
          snapshot={snapshot}
          stage={stage}
          playerImage={player.image}
          covered={covered}
          physics={physics}
          onPhysicsChange={setPhysics}
          onPhysicsAsk={askPhysics}
          attachCup={attachCup}
          attachDie={attachDie}
          cupCount={cupCount}
          held={held}
          refusals={refusals}
          onToggle={controller.toggle}
          onRoll={roll}
          onBank={bank}
          onHurry={controller.hurry}
          onExit={exit}
          onRules={() => setSheet('points')}
        >
          {ask}
          <Bill
            snapshot={snapshot}
            onRematch={rematch}
            onChangeGoal={changeGoal}
          />
        </HandTable>
      ) : (
        <div
          ref={attachTable}
          className={handles.diceStage}
          style={{
            transform: `scale(${scale})`,
            visibility: covered ? 'hidden' : undefined,
          }}
          inert={covered}
        >
          <RivalBust
            name={foe.name}
            art={foe.art}
            label={`Retrato d${theFoe(foe)}`}
            state={seatState('opp')}
            hurt={bust && match.active === 'opp'}
          />
          <PlayerPortrait
            name={player.name}
            image={player.image}
            state={seatState('you')}
          />
          <Image
            src={drink.art.src}
            alt=""
            width={drink.art.width}
            height={drink.art.height}
            unoptimized
            loading="eager"
            draggable={false}
            className={`${handles.diceTankard} ${applyModifiers(handles.diceTankard, String(drink.goal))}`}
          />
          {/* The bet leaves the table with whoever wins it. */}
          {playing && !(bill && match.winner === 'you') && (
            <Image
              src="/taverna/mesa/moedas.webp"
              alt=""
              width={418}
              height={480}
              unoptimized
              loading="eager"
              draggable={false}
              className={handles.diceStakes}
            />
          )}

          <button
            ref={exitRef}
            type="button"
            className={handles.diceExit}
            onClick={exit}
          >
            <ArrowLeftIcon width={20} height={20} />
            Voltar à Taverna
          </button>

          <PhysicsSwitch
            on={physics}
            onChange={setPhysics}
            onAsk={askPhysics}
          />

          <button
            type="button"
            className={handles.diceRules}
            onClick={() => setBooklet(true)}
          >
            <BookBookmarkIcon width={15} height={17} />
            Regras
          </button>

          <VoiceSwitch />
          <MusicBox />
          <RulesBook ref={bookRef} hits={hits} onOpen={() => setLedger(true)} />

          {playing && <Race snapshot={snapshot} />}
          <Table
            snapshot={snapshot}
            attachCup={attachCup}
            attachDie={attachDie}
            cupCount={cupCount}
            held={held}
            refusals={refusals}
            onToggle={controller.toggle}
            onRoll={roll}
            onBank={bank}
            onHurry={controller.hurry}
          />

          <div
            className={[
              handles.diceGloom,
              bust || bill ? applyModifiers(handles.diceGloom, 'on') : '',
              bill ? applyModifiers(handles.diceGloom, 'over') : '',
            ].join(' ')}
          />
          <div className={handles.diceRibbon} role="status">
            {snapshot.ribbon > 0 && (
              <b key={snapshot.ribbon}>Os seis pontuaram!</b>
            )}
          </div>

          {bill && DICE_LINES[foe.slug] && (
            <div className={handles.dicePeek} aria-hidden="true">
              <Image
                src={foe.art ?? HOODED.art!}
                alt=""
                width={1008}
                height={1536}
                unoptimized
                draggable={false}
              />
            </div>
          )}
          <Balloon name={foe.name} table="wide" ended={bill} />

          {ledger && (
            <Ledger
              history={match.history}
              foeName={foe.name}
              onClose={closeLedger}
            />
          )}
          {ask}
          <Bill
            snapshot={snapshot}
            onRematch={rematch}
            onChangeGoal={changeGoal}
          />
        </div>
      )}
      {!hall && !playing && (
        <Goals
          key={foe.slug}
          foe={foe}
          physics={physics}
          onPhysicsChange={setPhysics}
          onPhysicsAsk={askPhysics}
          onPick={startMatch}
          onSwap={() => setHall('back')}
          onRules={() => (hand ? setSheet('how') : setBooklet(true))}
          onLeave={leave}
        />
      )}
      {hall &&
        (hand ? (
          <RivalCarousel
            options={[...rivals, HOODED]}
            focusSlug={hall === 'back' ? foe.slug : undefined}
            onPick={sit}
            onLeave={leave}
          />
        ) : (
          <Rivals
            options={[...rivals, HOODED]}
            focusSlug={hall === 'back' ? foe.slug : undefined}
            onPick={sit}
            onLeave={leave}
          />
        ))}
      {hall && (
        <button
          type="button"
          className={`${handles.diceTutorEntry}${learnt ? '' : ` ${applyModifiers(handles.diceTutorEntry, 'first')}`}`}
          onClick={onLearn}
        >
          {learnt ? (
            'Rever o tutorial'
          ) : (
            <>
              {!hand && 'Primeira vez? '}
              Aprender a jogar
            </>
          )}
        </button>
      )}
      {note &&
        createPortal(
          <PhysicsAsk
            foe={foe}
            onStay={closeNote}
            onOn={() => {
              setPhysics(true);
              closeNote();
            }}
          />,
          document.body
        )}
      {booklet && <RulesBooklet onClose={() => setBooklet(false)} />}
      {hand && sheet && (
        <RulesSheet
          initial={sheet}
          hits={hits}
          history={playing ? match.history : []}
          foeName={foe.name}
          onClose={() => setSheet(null)}
        />
      )}
    </div>
  );
};

/** The tutorial takes the whole room; leaving it comes back to the chairs. */
const DiceGame = (props: IProps) => {
  const [learning, setLearning] = useState(false);

  if (learning) {
    return (
      <Tutorial player={props.player} onLeave={() => setLearning(false)} />
    );
  }
  return (
    <DiceMatch
      {...props}
      onLearn={() => {
        // Inside the click, so the first line can already be heard.
        armSounds();
        primeDiceAudio();
        setTutorialSeen();
        setLearning(true);
      }}
    />
  );
};

export default DiceGame;
