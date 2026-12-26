'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { selection } from '@/lib/diceGame/engine';
import { theFoe } from '@/lib/diceGame/opponents';
import type { TRuleKey } from '@/lib/diceGame/rules';
import {
  LESSONS,
  TUTOR,
  TUTOR_GOAL,
  TUTOR_WORDS,
} from '@/lib/diceGame/tutorial';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useTavernMatch } from '@/hooks/useTavernMusic';
import MusicBox from '../../MusicBox';
import VoiceSwitch from '../../VoiceSwitch';
import Balloon from '../Balloon';
import { GOALS } from '../goals';
import { HANDHELD, TOUCH } from '../handheld';
import HandTable from '../HandTable';
import Ledger from '../Ledger';
import PlayerPortrait from '../PlayerPortrait';
import Race from '../Race';
import RivalBust from '../RivalBust';
import RulesBook from '../RulesBook';
import RulesSheet from '../RulesSheet';
import Table from '../Table';
import { useStageScale } from '../useStageScale';
import { useWideRelayout } from '../useWideRelayout';
import End from './End';
import { litParts } from './lit';
import Spot from './Spot';
import { useTutorial } from './useTutorial';
import DiceGameHandles from '../handles';
import TutorialHandles from './handles';
import '@/styles/components/diceTutorial.scss';

interface IProps {
  player: { name: string; image?: string };
  /** "Pular" or "Jogar": back to the chairs. */
  onLeave: () => void;
}

/** How long the name of a lesson crosses the table. */
const TITLE_MS = 1950;

const noop = () => {};

/** The guided match: the real table, with Osric dealing what he explains. */
const Tutorial = ({ player, onLeave }: IProps) => {
  const room = useCssHandles(DiceGameHandles);
  const handles = useCssHandles(TutorialHandles);
  const touch = useMediaQuery(TOUCH);
  const {
    stage,
    controller,
    snapshot,
    attachTable,
    attachCup,
    attachDie,
    cupCount,
    held,
    refusals,
    at,
    step,
    armed,
    round,
    slip,
    ledger,
    setLedger,
    sheet,
    setSheet,
    toggle,
    roll,
    bank,
    advance,
    restart,
  } = useTutorial(touch);
  const { roomRef, scale } = useStageScale();
  const hand = useMediaQuery(HANDHELD);
  const bookRef = useRef<HTMLButtonElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  useWideRelayout(hand, stage, controller, snapshot);
  useTavernMatch('dados', true);

  const { match, busy, bill, foe } = snapshot;
  const lesson = step.lesson;
  const asking = armed && step.do === 'next';

  const titleKey = `${lesson}-${round}`;
  const [expired, setExpired] = useState('');
  useEffect(() => {
    const timer = window.setTimeout(() => setExpired(titleKey), TITLE_MS);
    return () => window.clearTimeout(timer);
  }, [titleKey]);

  useEffect(() => {
    if (asking) nextRef.current?.focus({ preventScroll: true });
  }, [asking, at]);

  // On a phone "Continuar" takes the place of the plate under the cup.
  useLayoutEffect(() => {
    const button = nextRef.current;
    const root = button?.parentElement;
    const plate = root?.querySelector(
      '.diceHandPlace:nth-child(2) .diceHandPlate'
    );
    if (!asking || !hand || !button || !root || !plate) return;
    const fit = () => {
      const base = root.getBoundingClientRect();
      const box = plate.getBoundingClientRect();
      Object.assign(button.style, {
        left: `${box.left - base.left}px`,
        top: `${box.top - base.top}px`,
        width: `${box.width}px`,
        height: `${box.height}px`,
      });
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(root);
    return () => observer.disconnect();
  }, [asking, hand]);

  const view = slip === null ? snapshot : { ...snapshot, note: slip };
  const tableProps = {
    snapshot: view,
    attachCup,
    attachDie,
    cupCount,
    held,
    refusals,
    onToggle: toggle,
    onRoll: roll,
    onBank: bank,
    onHurry: controller.hurry,
  };

  const hits = new Set<TRuleKey>(
    selection(match).groups.flatMap((g) =>
      g.key === 'more'
        ? (['more', g.values[0] === 1 ? 't1' : 't'] as const)
        : [g.key]
    )
  );
  const seat = (side: 'you' | 'opp') =>
    match.phase === 'over' ? 'idle' : match.active === side ? 'on' : 'off';
  const drink = GOALS.find((g) => g.goal === TUTOR_GOAL) ?? GOALS[0];

  const layer = (
    <>
      <Spot
        lit={litParts(step, snapshot, armed, hand)}
        on={armed && step.do !== 'auto' && step.do !== 'end' && !ledger}
        tick={`${at}-${busy}-${match.selected.join()}-${scale}-${hand}`}
      />
      <div
        className={`${room.diceRibbon} ${handles.diceTutorTitle}`}
        role="status"
      >
        {!bill && expired !== titleKey && (
          <b key={titleKey}>{TUTOR_WORDS.lessons[lesson]}</b>
        )}
      </div>
      <button
        type="button"
        className={handles.diceTutorAgain}
        onClick={() => restart(lesson)}
      >
        {hand ? 'Repetir' : 'Repetir a lição'}
      </button>
      <p className={handles.diceTutorCount}>
        Lição {lesson + 1} de {LESSONS.length}
        {!hand && <span>{TUTOR_WORDS.lessons[lesson]}</span>}
      </p>
      {asking && (
        <button
          ref={nextRef}
          type="button"
          className={handles.diceTutorNext}
          onClick={advance}
        >
          Continuar
        </button>
      )}
      <End shown={bill} onPlay={onLeave} onAgain={() => restart(0)} />
    </>
  );

  return (
    <div
      ref={roomRef}
      className={[
        room.diceRoom,
        applyModifiers(room.diceRoom, 'tutor'),
        hand ? applyModifiers(room.diceRoom, 'hand') : '',
        asking ? applyModifiers(room.diceRoom, 'asking') : '',
        bill ? applyModifiers(room.diceRoom, 'done') : '',
      ].join(' ')}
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
          {...tableProps}
          tutor
          stage={stage}
          playerImage={player.image}
          covered={false}
          physics={false}
          onPhysicsChange={noop}
          onPhysicsAsk={noop}
          onExit={onLeave}
          onRules={() => setSheet(true)}
        >
          {layer}
        </HandTable>
      ) : (
        <div
          ref={attachTable}
          className={room.diceStage}
          style={{ transform: `scale(${scale})` }}
        >
          <RivalBust
            name={foe.name}
            art={foe.art}
            label={`Retrato d${theFoe(foe)}`}
            state={seat('opp')}
            hurt={match.phase === 'bust' && match.active === 'opp'}
          />
          <PlayerPortrait
            name={player.name}
            image={player.image}
            state={seat('you')}
          />
          <Image
            src={drink.art.src}
            alt=""
            width={drink.art.width}
            height={drink.art.height}
            unoptimized
            loading="eager"
            draggable={false}
            className={`${room.diceTankard} ${applyModifiers(room.diceTankard, String(drink.goal))}`}
          />
          <button type="button" className={room.diceExit} onClick={onLeave}>
            Pular o tutorial
          </button>
          <VoiceSwitch />
          <MusicBox />
          <RulesBook ref={bookRef} hits={hits} onOpen={() => setLedger(true)} />
          {snapshot.screen === 'play' && <Race snapshot={view} />}
          <Table {...tableProps} />
          <div
            className={[
              room.diceGloom,
              match.phase === 'bust' || bill
                ? applyModifiers(room.diceGloom, 'on')
                : '',
              bill ? applyModifiers(room.diceGloom, 'over') : '',
            ].join(' ')}
          />
          <div className={room.diceRibbon} role="status">
            {snapshot.ribbon > 0 && (
              <b key={snapshot.ribbon}>Os seis pontuaram!</b>
            )}
          </div>
          {bill && TUTOR.art && (
            <div className={room.dicePeek} aria-hidden="true">
              <Image
                src={TUTOR.art}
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
              onClose={() => {
                setLedger(false);
                bookRef.current?.focus({ preventScroll: true });
              }}
            />
          )}
          {layer}
        </div>
      )}
      {hand && sheet && (
        <RulesSheet
          initial="points"
          hits={hits}
          history={match.history}
          foeName={foe.name}
          onClose={() => setSheet(false)}
        />
      )}
    </div>
  );
};

export default Tutorial;
