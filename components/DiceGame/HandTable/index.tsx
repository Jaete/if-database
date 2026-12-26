'use client';

import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import Image from 'next/image';
import type { ISnapshot } from '@/lib/diceGame/controller';
import { theFoe } from '@/lib/diceGame/opponents';
import { DICE_LINES } from '@/lib/diceGame/voiceLines';
import { formatPoints } from '@/lib/diceGame/text';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { ArrowLeftIcon, BookBookmarkIcon, DiceCupIcon } from '../../Icons';
import MusicBox from '../../MusicBox';
import VoiceSwitch from '../../VoiceSwitch';
import { animate } from '../animate';
import Balloon from '../Balloon';
import Die from '../Die';
import { createHandGeometry, WIDE } from '../geometry';
import { TOUCH } from '../handheld';
import HandRace from '../HandRace';
import PhysicsSwitch from '../PhysicsSwitch';
import RivalBust from '../RivalBust';
import type { IStage } from '../stage';
import { tableView } from '../tableView';
import HandTableHandles from './handles';
import '@/styles/components/diceHand.scss';

interface IProps {
  snapshot: ISnapshot;
  stage: IStage;
  playerImage?: string;
  /** Behind the painted rooms: laid out, but not seen. */
  covered: boolean;
  physics: boolean;
  onPhysicsChange: (on: boolean) => void;
  onPhysicsAsk: (latch: HTMLElement) => void;
  attachCup: (el: HTMLElement | null) => void;
  attachDie: ((el: HTMLElement | null) => void)[];
  cupCount: number;
  held: boolean;
  /** Increases on each refused move: the slip shakes. */
  refusals: number;
  onToggle: (id: number) => void;
  onRoll: (pointer?: { x: number; y: number }) => void;
  onBank: () => void;
  onHurry: () => void;
  onExit: () => void;
  onRules: () => void;
  /** The tutorial's table: "Pular", no physics latch, the rival peeks. */
  tutor?: boolean;
  /** The bill and whatever else lies over the table. */
  children?: ReactNode;
}

/** The table of a phone, upright or lying down. */
const HandTable = (props: IProps) => {
  const { snapshot, stage, covered, cupCount, held, refusals } = props;
  const { attachCup, attachDie, playerImage, physics, children } = props;
  const { onToggle, onRoll, onBank, onHurry, onExit, onRules, tutor } = props;
  const handles = useCssHandles(HandTableHandles);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const cupRef = useRef<HTMLButtonElement | null>(null);
  const slipRef = useRef<HTMLParagraphElement>(null);
  const relayoutRef = useRef<() => void>(() => {});
  /** The screen changed while something moved: set it right afterwards. */
  const pending = useRef(false);
  const stateRef = useRef(snapshot);

  const { match, busy, screen, hurried, bill, foe } = snapshot;
  const touch = useMediaQuery(TOUCH);
  const view = tableView(snapshot, held, touch);
  const { me, over, bust, current, bad, total, live, slip } = view;
  const { mayRoll, mayBank, rollLabel, bankLabel, slateNote } = view;

  useLayoutEffect(() => {
    stateRef.current = snapshot;
  });

  const attachRoot = useCallback(
    (el: HTMLDivElement | null) => {
      rootRef.current = el;
      stage.attachTable(el);
    },
    [stage]
  );

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const geometry = createHandGeometry(root);
    geometry.measure();
    stage.setTable(geometry);
    const relayout = () => {
      if (!geometry.measure()) return;
      pending.current = stateRef.current.busy;
      stage.relayout(stateRef.current.match);
    };
    relayoutRef.current = relayout;
    relayout();
    const observer = new ResizeObserver(relayout);
    observer.observe(root);
    const felt = root.querySelector('[data-slot="felt"]');
    if (felt) observer.observe(felt);
    return () => {
      observer.disconnect();
      stage.setTable(WIDE);
    };
  }, [stage]);

  // The phase too: after a bust the dice rest while the match is still busy.
  useEffect(() => {
    if (pending.current) relayoutRef.current();
  }, [busy, match.phase]);

  const playing = screen === 'play' && !bill;
  useEffect(() => {
    if (playing) cupRef.current?.focus({ preventScroll: true });
  }, [playing]);

  useEffect(() => {
    animate(
      slipRef.current,
      [{ translate: '0 10px', opacity: 0 }, { translate: '0 0' }],
      350
    );
  }, [slip]);

  useEffect(() => {
    if (!refusals) return;
    animate(
      slipRef.current,
      [
        { translate: '0' },
        { translate: '-9px' },
        { translate: '8px' },
        { translate: '0' },
      ],
      350
    );
  }, [refusals]);

  const rail = stage.railCenters(match);

  return (
    <div
      ref={attachRoot}
      className={handles.diceHand}
      style={{ visibility: covered ? 'hidden' : undefined }}
      inert={covered}
    >
      <div
        className={`${handles.diceHandMesa}${bust ? ` ${applyModifiers(handles.diceHandMesa, 'bust')}` : ''}`}
        inert={bill}
        // A tap near a die on the felt takes the closest one.
        onClick={(e) => {
          const target = e.target as Element;
          if (!target.closest('[data-slot="felt"]')) return;
          const id = stage.nearest(e.clientX, e.clientY, match);
          if (id !== null) onToggle(id);
        }}
      >
        <div className={handles.diceHandRoom} data-slot="rival">
          <RivalBust
            name={foe.name}
            art={foe.art}
            label={`Retrato d${theFoe(foe)}`}
            state={!playing || over ? 'idle' : me ? 'off' : 'on'}
            hurt={bust && !me}
          />
        </div>
        <span
          className={handles.diceHandCupOpp}
          data-slot="cup-opp"
          aria-hidden="true"
        />

        <button
          type="button"
          className={handles.diceHandExit}
          data-slot="exit"
          onClick={onExit}
          aria-label={tutor ? 'Pular o tutorial' : undefined}
        >
          {tutor ? (
            'Pular'
          ) : (
            <>
              <ArrowLeftIcon width={20} height={20} />
              <span className={handles.diceHandHidden}>Voltar à Taverna</span>
            </>
          )}
        </button>
        <VoiceSwitch />
        <MusicBox />
        {!tutor && (
          <PhysicsSwitch
            on={physics}
            onChange={props.onPhysicsChange}
            onAsk={props.onPhysicsAsk}
            label="Física"
          />
        )}

        <HandRace snapshot={snapshot} playerImage={playerImage} />

        <div className={handles.diceHandFelt} data-slot="felt" />
        <div
          className={`${handles.diceHandRail}${!over && match.kept.length ? ` ${applyModifiers(handles.diceHandRail, 'filled')}` : ''}`}
          data-slot="rail"
        >
          {!match.kept.length && (
            <span>
              {me || over
                ? 'Dados que você separou'
                : `Dados que ${theFoe(foe)} separou`}
            </span>
          )}
        </div>
        {match.kept.map((group, i) => (
          <span
            key={group.ids.join('-')}
            className={handles.diceHandSum}
            style={{ left: rail.centers[i], top: rail.y + 16 }}
          >
            {group.ids.length > 2 ? `${group.name} · ` : ''}
            {formatPoints(group.points)}
          </span>
        ))}

        <div
          className={`${handles.diceHandSlate}${bust ? ` ${applyModifiers(handles.diceHandSlate, 'lost')}` : ''}`}
        >
          <div className={handles.diceHandTally}>
            <h2>
              {bust
                ? 'Estourou'
                : me
                  ? 'Seu turno'
                  : `Turno ${foe.feminine ? 'dela' : 'dele'}`}
            </h2>
            <output>{formatPoints(bust ? match.lost : total)}</output>
            <span className={handles.diceHandHidden}>{slateNote}</span>
          </div>
          <p
            ref={slipRef}
            className={`${handles.diceHandSlip}${live && bad ? ` ${applyModifiers(handles.diceHandSlip, 'bad')}` : ''}`}
            role="status"
            style={{ visibility: slip ? undefined : 'hidden' }}
          >
            {slip}
          </p>
        </div>

        <div className={handles.diceHandHand}>
          <div className={handles.diceHandPlace}>
            <button
              type="button"
              className={handles.diceHandBook}
              onClick={onRules}
            >
              <span className={handles.diceHandCover} aria-hidden="true">
                <BookBookmarkIcon width={22} height={25} />
              </span>
              <span className={handles.diceHandPlate}>Pontos e regras</span>
            </button>
          </div>
          <div className={handles.diceHandPlace}>
            <span
              className={handles.diceHandCupSpot}
              data-slot="cup-you"
              aria-hidden="true"
            />
            <button
              type="button"
              className={`${handles.diceHandPlate}${(me ? mayRoll : !hurried) ? ` ${applyModifiers(handles.diceHandPlate, 'go')}` : ` ${applyModifiers(handles.diceHandPlate, 'no')}`}`}
              style={{ visibility: over || bust ? 'hidden' : undefined }}
              onClick={() => (me ? onRoll() : onHurry())}
            >
              {rollLabel}
            </button>
          </div>
          <div className={handles.diceHandPlace}>
            <button
              type="button"
              className={`${handles.diceHandBell}${mayBank ? '' : ` ${applyModifiers(handles.diceHandBell, 'no')}`}`}
              aria-disabled={!mayBank}
              onClick={onBank}
            >
              <span
                key={snapshot.bell}
                className={`${handles.diceHandBellArt}${snapshot.bell ? ` ${applyModifiers(handles.diceHandBellArt, 'ring')}` : ''}`}
              >
                <Image
                  src="/taverna/mesa/sino.webp"
                  alt=""
                  width={703}
                  height={944}
                  unoptimized
                  loading="eager"
                  draggable={false}
                />
              </span>
              <span
                className={`${handles.diceHandPlate} ${applyModifiers(handles.diceHandPlate, mayBank ? 'go' : 'no')}`}
              >
                {bankLabel}
              </span>
            </button>
          </div>
        </div>

        {match.dice.map((die) => {
          const selected = match.selected.includes(die.id);
          const onFelt = die.where === 'felt';
          return (
            <Die
              key={die.id}
              attach={attachDie[die.id]}
              label={`Dado ${die.value}${selected ? ', selecionado' : ''}${die.where === 'rail' ? ', já separado' : ''}`}
              live={live && onFelt}
              selected={selected}
              bad={me && current.bad.includes(die.id)}
              dead={bust && onFelt}
              onClick={() => onToggle(die.id)}
            />
          );
        })}

        <button
          ref={(el) => {
            cupRef.current = el;
            attachCup(el);
          }}
          type="button"
          className={`${handles.diceCup}${mayRoll ? '' : ` ${applyModifiers(handles.diceCup, 'off')}`}`}
          aria-disabled={!mayRoll}
          aria-label={rollLabel}
          tabIndex={me ? 0 : -1}
          onPointerDown={(e) => {
            if (e.button) return;
            e.preventDefault();
            onRoll({ x: e.clientX, y: e.clientY });
          }}
          onContextMenu={(e) => e.preventDefault()}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            if (!e.repeat) onRoll();
          }}
          // Clicks with no pointer behind them (assistive tech).
          onClick={(e) => e.detail === 0 && onRoll()}
        >
          <Image
            src="/taverna/mesa/copo.webp"
            alt=""
            width={929}
            height={1004}
            unoptimized
            loading="eager"
            draggable={false}
            className={handles.diceCupArt}
          />
          <DiceCupIcon count={cupCount} className={handles.diceCupMouth} />
        </button>
      </div>

      <div
        className={[
          handles.diceGloom,
          bust || bill ? applyModifiers(handles.diceGloom, 'on') : '',
          bill ? applyModifiers(handles.diceGloom, 'over') : '',
        ].join(' ')}
      />
      <div className={handles.diceRibbon} role="status">
        {snapshot.ribbon > 0 && <b key={snapshot.ribbon}>Os seis pontuaram!</b>}
      </div>
      {/* The bill covers them: they light up above it to have the last word. */}
      {bill && (tutor || DICE_LINES[foe.slug]) && (
        <div
          className={`${handles.diceHandRoom} ${handles.diceHandPeek}`}
          data-slot="peek"
          aria-hidden="true"
        >
          <RivalBust name={foe.name} art={foe.art} label="" state="on" />
        </div>
      )}
      <Balloon name={foe.name} table="hand" ended={bill} />
      {children}
    </div>
  );
};

export default HandTable;
