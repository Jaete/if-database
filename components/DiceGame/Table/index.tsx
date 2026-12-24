'use client';

import { useEffect, useRef } from 'react';
import type { ISnapshot } from '@/lib/diceGame/controller';
import { canRoll, feltDice, selection } from '@/lib/diceGame/engine';
import { formatPoints, hint } from '@/lib/diceGame/text';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { DiceBellIcon, DiceCupIcon } from '../../Icons';
import Die from '../Die';
import { railLayout } from '../layout';
import TableHandles from './handles';

interface IProps {
  snapshot: ISnapshot;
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
}

const animate = (el: Element | null, frames: Keyframe[], duration: number) => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  el?.animate(frames, {
    duration,
    easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
    composite: 'add',
  });
};

const Table = (props: IProps) => {
  const { snapshot, attachCup, attachDie, cupCount, held, refusals } = props;
  const { onToggle, onRoll, onBank, onHurry } = props;
  const handles = useCssHandles(TableHandles);
  const cupRef = useRef<HTMLButtonElement | null>(null);
  const slipRef = useRef<HTMLDivElement>(null);

  const { match, busy, screen, hurried, bill } = snapshot;
  const me = match.active === 'you';
  const over = match.phase === 'over';
  const bust = match.phase === 'bust';
  const current = selection(match);
  const bad = current.bad.length > 0;
  const felt = feltDice(match).length;
  const left = felt - match.selected.length;
  const total = match.turn + (bad ? 0 : current.points);
  const live = me && match.phase === 'choose' && !busy;
  const ready = me && match.phase === 'ready' && !busy;
  const mayRoll = ready || (live && canRoll(match));
  const mayBank = live && current.ok;

  const rollLabel = !me
    ? hurried
      ? 'Apressado'
      : 'Apressar a vez dele'
    : ready
      ? 'Rolar os 6 dados'
      : live && current.ok
        ? left
          ? left === 1
            ? 'Rolar o que resta'
            : `Rolar os ${left} que restam`
          : 'Rolar os 6 de novo'
        : match.phase === 'roll'
          ? 'Rolando…'
          : 'Rolar o resto';

  const bankLabel = mayBank
    ? match.score.you + total >= match.goal
      ? `Guardar ${formatPoints(total)} e vencer`
      : `Guardar ${formatPoints(total)} e passar`
    : 'Guardar e passar';

  const slip = over ? '' : (snapshot.note ?? hint(match, busy, held));
  const rail = railLayout(match.kept, match.active);

  const slateNote = bust
    ? 'pontos perdidos'
    : bad
      ? 'há dado que não pontua'
      : match.turn && current.points
        ? `${formatPoints(match.turn)} separados + ${formatPoints(current.points)} agora`
        : total
          ? me
            ? 'em jogo, ainda não guardados'
            : 'em jogo'
          : 'nada em jogo ainda';

  const playing = screen === 'play' && !bill;
  useEffect(() => {
    if (playing) cupRef.current?.focus({ preventScroll: true });
  }, [playing]);

  useEffect(() => {
    animate(
      slipRef.current,
      [{ translate: '0 16px', opacity: 0 }, { translate: '0 0' }],
      400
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

  return (
    <div className={handles.dicePlay} hidden={screen !== 'play'}>
      <div className={handles.diceBoard}>
        <div className={handles.diceFelt} />
        {(['opp', 'you'] as const).map((side) => (
          <div
            key={side}
            className={[
              handles.diceGroove,
              applyModifiers(handles.diceGroove, side),
              match.active === side && !over
                ? applyModifiers(handles.diceGroove, 'on')
                : '',
              match.active === side && match.kept.length
                ? applyModifiers(handles.diceGroove, 'filled')
                : '',
            ].join(' ')}
          >
            <span>
              {side === 'you'
                ? 'Dados que você separou'
                : 'Dados que o Encapuzado separou'}
            </span>
          </div>
        ))}
      </div>

      <div
        className={`${handles.diceSlate}${bust ? ` ${applyModifiers(handles.diceSlate, 'lost')}` : ''}`}
      >
        <div className={handles.diceSlateInner}>
          <h2 className={handles.diceSlateTitle}>
            {bust ? 'Estourou' : me ? 'Seu turno' : 'Turno do Encapuzado'}
          </h2>
          <output className={handles.diceSlateTotal}>
            {formatPoints(bust ? match.lost : total)}
          </output>
          <p className={handles.diceSlateNote}>{slateNote}</p>
        </div>
      </div>

      <div className={handles.diceCoaster} />

      {match.kept.map((group, i) => (
        <span
          key={group.ids.join('-')}
          className={handles.diceGroupLabel}
          style={{ left: rail.centers[i], top: me ? 632 : 218 }}
        >
          {group.ids.length > 2 ? `${group.name} · ` : ''}
          {formatPoints(group.points)}
        </span>
      ))}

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
        type="button"
        className={`${handles.diceBell}${mayBank ? '' : ` ${applyModifiers(handles.diceBell, 'no')}`}`}
        aria-disabled={!mayBank}
        onClick={onBank}
      >
        <span
          key={snapshot.bell}
          className={`${handles.diceBellArt}${snapshot.bell ? ` ${applyModifiers(handles.diceBellArt, 'ring')}` : ''}`}
        >
          <span className={handles.diceBellWave} />
          <DiceBellIcon />
        </span>
        <span className={handles.diceBellLabel}>{bankLabel}</span>
      </button>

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
        onKeyDown={(e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          if (!e.repeat) onRoll();
        }}
        // Clicks with no pointer behind them (assistive tech).
        onClick={(e) => e.detail === 0 && onRoll()}
      >
        <DiceCupIcon count={cupCount} />
      </button>

      {!over && !bust && (
        <button
          type="button"
          className={`${handles.diceCupLabel}${(me ? mayRoll : !hurried) ? '' : ` ${applyModifiers(handles.diceCupLabel, 'no')}`}`}
          onClick={() => (me ? onRoll() : onHurry())}
        >
          {rollLabel}
        </button>
      )}

      <div
        ref={slipRef}
        className={`${handles.diceSlip}${live && bad ? ` ${applyModifiers(handles.diceSlip, 'bad')}` : ''}`}
        role="status"
        hidden={!slip}
      >
        {slip}
      </div>
    </div>
  );
};

export default Table;
