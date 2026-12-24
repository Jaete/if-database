'use client';

import { useState, type CSSProperties, type PointerEvent } from 'react';
import type { TCardArtMap } from '@/lib/cardArt';
import type { TSfxName } from '@/lib/cardGame/audio';
import { CARDS } from '@/lib/cardGame/cards/placeholder';
import type { IController, ISnapshot } from '@/lib/cardGame/controller';
import { findCreature, getStats, hasKeyword } from '@/lib/cardGame/stats';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import ConfirmModal from '../../ConfirmModal';
import CardLayer from '../CardLayer';
import CardPeek from '../CardPeek';
import Effects from '../Effects';
import Foe from '../Foe';
import MatchEnd from '../MatchEnd';
import MatchLog from '../MatchLog';
import Mulligan from '../Mulligan';
import MusicBox from '../MusicBox';
import Seat from '../Seat';
import Thread, { type ICord } from '../Thread';
import TurnControls from '../TurnControls';
import {
  CANDLE_POINT,
  HUMAN,
  pointOf,
  RIVAL,
  tablePlaces,
  type IPlace,
  type TPoint,
} from '../layout';
import { cardState } from './cardState';
import { useTable } from './useTable';
import { useTableFx } from './useTableFx';
import TableHandles from './handles';

interface IProps {
  art: TCardArtMap;
  controller: IController;
  snapshot: ISnapshot;
  toStage: (clientX: number, clientY: number) => TPoint;
  onRematch: () => void;
  onLeave: () => void;
  playSfx: (name: TSfxName) => void;
  /** Absent when there is no music file. */
  music?: { playing: boolean; onToggle: () => void };
}

/** Peg hole for what is happening. */
const phaseOf = ({ view, event }: ISnapshot, attackMode: boolean): number => {
  if (view.turn === 0) return -1;
  if (event?.type === 'turnStarted') return 0;
  if (view.attackers.length) return 3;
  if (
    view.awaiting.kind === 'discard' ||
    event?.type === 'turnEnded' ||
    event?.type === 'cardDiscarded'
  ) {
    return 4;
  }
  return attackMode ? 2 : 1;
};

const Table = ({
  art,
  controller,
  snapshot,
  toStage,
  onRematch,
  onLeave,
  playSfx,
  music,
}: IProps) => {
  const handles = useCssHandles(TableHandles);
  const [conceding, setConceding] = useState(false);
  const { view, legal, event } = snapshot;
  const over = view.winner !== null;
  const confirming = conceding && !over;
  const table = useTable(controller, snapshot, toStage, confirming);
  const { effects, pulses } = useTableFx(controller, playSfx);
  const { selection, decision, spread } = table;

  const blocks = decision === 'blockers' ? selection.blocks : view.blocks;

  const places = tablePlaces(view, {
    raised: new Set(
      Object.entries(legal?.hand ?? {})
        .filter(([, option]) => option.reason === null)
        .map(([iid]) => iid)
    ),
    pickedIid: selection.pick?.iid,
    attackers: selection.attackers.length ? selection.attackers : undefined,
    blockers: Object.values(blocks).flat(),
    spread,
    cast: event?.type === 'cardCast' ? event : null,
  });

  // The attacker lunges at whatever its damage lands on.
  const strike =
    event?.type === 'damageDealt' && view.attackers.includes(event.source.iid)
      ? {
          iid: event.source.iid,
          at:
            event.target.type === 'creature'
              ? pointOf(places, event.target.iid)
              : CANDLE_POINT[event.target.player],
        }
      : null;

  const stateOf = (place: IPlace) => ({
    ...cardState(place, snapshot, table, art),
    strikeAt: strike?.iid === place.key ? strike.at : null,
    ...(place.card && {
      onClick: () => table.clickCard(place),
      onPointerDown: (e: PointerEvent) => table.grab(e, place),
      onPointerEnter: () => table.setHovered(place.key),
      onPointerLeave: () => table.setHovered(null),
      onFocus: () => table.setHovered(place.key),
      onBlur: () => table.setHovered(null),
    }),
  });

  const cords: ICord[] =
    // A match that ends mid-combat keeps its blocks: no thread over the bill.
    over || event?.type === 'damageDealt' || event?.type === 'creatureDied'
      ? []
      : Object.entries(blocks).flatMap(([attacker, blockers]) =>
          blockers.flatMap((blocker) => {
            const from = pointOf(places, blocker);
            const to = pointOf(places, attacker);
            if (!from || !to) return [];
            const up = from[1] > to[1] ? 1 : -1;
            return [
              {
                key: `${attacker}-${blocker}`,
                from: [from[0], from[1] - 66 * up] as TPoint,
                to: [to[0], to[1] + 74 * up] as TPoint,
                sag: 0,
              },
            ];
          })
        );

  const pickedPoint = selection.pick && pointOf(places, selection.pick.iid);
  const aimFrom: TPoint | null = pickedPoint
    ? [
        pickedPoint[0],
        pickedPoint[1] - (selection.pick?.kind === 'spell' ? 100 : 60),
      ]
    : null;

  const peek = places.find(
    (place) =>
      place.key === table.hovered &&
      (place.zone === 'board' ||
        place.zone === 'resource' ||
        place.zone === 'grave')
  );
  const peeked = peek && findCreature(view, peek.key);
  const peekStats = peeked ? getStats(CARDS, peeked.creature) : undefined;
  const peekNote = (() => {
    if (!peeked) return undefined;
    const { creature, controller: owner } = peeked;
    if (
      creature.sick &&
      owner === view.active &&
      !hasKeyword(CARDS, creature, 'haste')
    ) {
      return 'Chegou agora: só ataca no próximo turno.';
    }
    if (creature.tapped) return 'Virada: já atacou e não bloqueia.';
    if (creature.damage) {
      return `Ferida: ${creature.damage} de dano até o fim do turno.`;
    }
  })();

  // A candle burns lower light as life goes; gloom closes in on the loser.
  const light = (life: number) =>
    0.35 + 0.65 * Math.min(1, Math.max(0, life) / 20);
  const gloom = (life: number) =>
    life <= 0 ? 0.95 : Math.max(0, 0.4 * (1 - life / 14));

  return (
    <>
      <div
        className={handles.cardGameTable}
        onClick={(e) => {
          const target = e.target as HTMLElement;
          if (!target.closest('button, [data-card], [role="dialog"]')) {
            table.clickTable();
          }
        }}
      >
        {([HUMAN, RIVAL] as const).map((player) => (
          <span
            key={player}
            className={`${handles.cardGameLight} ${handles.cardGameLight}--${player === HUMAN ? 'you' : 'rival'}`}
            style={
              { '--light': light(view.players[player].life) } as CSSProperties
            }
          />
        ))}
        <Foe
          lean={
            over
              ? view.winner !== HUMAN
              : view.turn > 0 && view.active === RIVAL
          }
          hurt={!!pulses['hit-p2']}
        />
        <div
          className={`${handles.cardGameMat}${
            table.drag ? ` ${applyModifiers(handles.cardGameMat, 'drop')}` : ''
          }`}
        />

        {music && <MusicBox {...music} />}

        <TurnControls
          phase={phaseOf(snapshot, selection.attackMode)}
          row={
            view.awaiting.kind === 'blockers'
              ? view.awaiting.player === HUMAN
                ? 'you'
                : 'rival'
              : view.active === HUMAN
                ? 'you'
                : 'rival'
          }
          dagger={{ ...table.dagger, stabbing: !!pulses.dagger }}
          bell={{ ...table.bell, ringing: !!pulses.bell }}
          hint={table.hint}
        />

        {([HUMAN, RIVAL] as const).map((player) => (
          <Seat
            key={player}
            side={player === HUMAN ? 'you' : 'rival'}
            player={view.players[player]}
            hitId={pulses[`hit-${player}`]}
            targetable={table.targetPlayers.has(player)}
            onTarget={() => table.clickCandle(player)}
            onOpenGrave={() => table.openGrave(player)}
          />
        ))}

        <MatchLog
          entries={snapshot.log}
          open={table.bookOpen}
          onToggle={table.toggleBook}
        />
        {peek?.card && !table.bookOpen && !table.drag && (
          <CardPeek
            card={CARDS[peek.card.defId]}
            artMap={art}
            stats={peekStats}
            note={peekNote}
          />
        )}

        <CardLayer places={places} stateOf={stateOf} />
        <Thread
          cords={cords}
          aimFrom={aimFrom}
          aimAt={[800, 300]}
          toStage={toStage}
        />
        <Effects effects={effects} />

        {decision === 'mulligan' && legal && (
          <Mulligan
            youStart={view.starter === HUMAN}
            canMulligan={legal.canMulligan}
            onKeep={table.keepHand}
            onMulligan={table.mulligan}
          />
        )}

        {!over && (
          <button
            type="button"
            className={handles.cardGameConcede}
            onClick={() => setConceding(true)}
          >
            Desistir
          </button>
        )}

        {([HUMAN, RIVAL] as const).map((player) => (
          <span
            key={player}
            className={`${handles.cardGameGloom} ${handles.cardGameGloom}--${player === HUMAN ? 'you' : 'rival'}`}
            style={{ opacity: gloom(view.players[player].life) }}
          />
        ))}

        {over && (
          <MatchEnd view={view} onRematch={onRematch} onLeave={onLeave} />
        )}
      </div>

      <ConfirmModal
        isOpen={confirming}
        onClose={() => setConceding(false)}
        onConfirm={table.concede}
        title="Desistir da partida"
        message="Empurrar as cartas e entregar a mesa ao Encapuzado?"
        confirmLabel="Desistir"
        cancelLabel="Continuar jogando"
      />
    </>
  );
};

export default Table;
