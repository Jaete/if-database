'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { selection } from '@/lib/diceGame/engine';
import type { TRuleKey } from '@/lib/diceGame/rules';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import {
  ArrowLeftIcon,
  DiceLampIcon,
  DiceMugIcon,
  DiceStakesIcon,
} from '../Icons';
import AskLeave from './AskLeave';
import Bill from './Bill';
import Goals from './Goals';
import Ledger from './Ledger';
import PhysicsSwitch from './PhysicsSwitch';
import PlayerPortrait from './PlayerPortrait';
import Race from './Race';
import RulesBook from './RulesBook';
import Table from './Table';
import { useDiceGame } from './useDiceGame';
import { useStageScale } from './useStageScale';
import DiceGameHandles from './handles';
import '@/styles/components/diceGame.scss';

interface IProps {
  player: { name: string; image?: string };
}

const DiceGame = ({ player }: IProps) => {
  const handles = useCssHandles(DiceGameHandles);
  const router = useRouter();
  const {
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
  const bookRef = useRef<HTMLButtonElement>(null);
  const exitRef = useRef<HTMLButtonElement>(null);

  const { match, screen, bill } = snapshot;
  const playing = screen === 'play';
  const over = match.phase === 'over';
  const bust = match.phase === 'bust';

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
  const light = (side: 'you' | 'opp') => ({
    opacity: `calc(${!playing || match.active === side ? 1 : 0.45} * var(--glow-k))`,
  });

  const leave = () => router.push('/taverna');
  const exit = () => {
    const untouched = !match.history.length && match.phase === 'ready';
    if (!playing || over || untouched) leave();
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
  // A new match never opens with the leave question still pending.
  const startMatch = (goal: number) => {
    setAsking(false);
    start(goal);
  };
  const rematch = () => {
    setAsking(false);
    controller.rematch();
  };
  const changeGoal = () => {
    setAsking(false);
    controller.toGoal();
  };

  return (
    <div
      ref={roomRef}
      className={handles.diceRoom}
      // A click anywhere else on the table shuts the ledger.
      onClick={(e) => {
        const target = e.target as Node;
        if (!ledger || bookRef.current?.contains(target)) return;
        if ((target as Element).closest('[role="dialog"]')) return;
        setLedger(false);
      }}
    >
      <div className={handles.diceShade} aria-hidden="true" />
      <div
        ref={attachTable}
        className={handles.diceStage}
        style={{ transform: `scale(${scale})` }}
      >
        <div
          className={`${handles.diceLight} ${applyModifiers(handles.diceLight, 'you')}`}
          style={light('you')}
        />
        <div
          className={`${handles.diceLight} ${applyModifiers(handles.diceLight, 'opp')}`}
          style={light('opp')}
        />
        <PlayerPortrait
          seat="opp"
          name="Encapuzado"
          state={seatState('opp')}
          leaning={playing && match.active === 'opp'}
          hurt={bust && match.active === 'opp'}
        />
        <PlayerPortrait
          seat="you"
          name={player.name}
          image={player.image}
          state={seatState('you')}
        />
        <div className={handles.diceLamp} aria-hidden="true">
          <DiceLampIcon />
        </div>
        <div className={handles.diceMug} aria-hidden="true">
          <DiceMugIcon />
        </div>
        {playing && (
          <div className={handles.diceStakes} aria-hidden="true">
            <DiceStakesIcon />
          </div>
        )}

        <button
          ref={exitRef}
          type="button"
          className={handles.diceExit}
          onClick={exit}
        >
          <ArrowLeftIcon width={30} height={30} />
          <span>
            Voltar
            <br />à Taverna
          </span>
        </button>

        <PhysicsSwitch on={physics} onChange={setPhysics} />

        {!playing && <Goals onPick={startMatch} />}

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
          className={`${handles.diceGloom}${bust || bill ? ` ${applyModifiers(handles.diceGloom, 'on')}` : ''}`}
        />
        <div className={handles.diceRibbon} role="status">
          {snapshot.ribbon > 0 && (
            <b key={snapshot.ribbon}>Os seis pontuaram!</b>
          )}
        </div>

        {ledger && <Ledger history={match.history} onClose={closeLedger} />}
        {asking && playing && !over && (
          <AskLeave onStay={stay} onLeave={leave} />
        )}
        <Bill
          snapshot={snapshot}
          onRematch={rematch}
          onChangeGoal={changeGoal}
        />
      </div>
    </div>
  );
};

export default DiceGame;
