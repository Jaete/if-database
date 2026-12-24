'use client';

import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { CARDS } from '@/lib/cardGame/cards/placeholder';
import type {
  IController,
  ISnapshot,
  TPlayerAction,
} from '@/lib/cardGame/controller';
import { attackerReason, blockReason } from '@/lib/cardGame/legal';
import { REASON_TEXT } from '@/lib/cardGame/logText';
import { RULES } from '@/lib/cardGame/rules';
import type { TPlayerId, TReason, TTargetRef } from '@/lib/cardGame/types';
import { useEscapeLayer } from '@/hooks/useEscapeLayer';
import { HUMAN, RIVAL, type IPlace, type TPoint } from '../layout';

export type TPick = { kind: 'spell' | 'block'; iid: string };

interface ISelection {
  /** The decision the choices belong to; a new one drops them. */
  key: string;
  pick: TPick | null;
  attackMode: boolean;
  attackers: string[];
  blocks: Record<string, string[]>;
  discard: string[];
}

const emptySelection = (key: string): ISelection => ({
  key,
  pick: null,
  attackMode: false,
  attackers: [],
  blocks: {},
  discard: [],
});

const CTX = { cards: CARDS, rules: RULES };
const NOTE_MS = 2200;
const DRAG_THRESHOLD = 8;
/** Releasing a hand card above this line plays it. */
const DROP_LINE = 670;

/** Everything the player picks before an action is sent to the match. */
export const useTable = (
  controller: IController,
  snapshot: ISnapshot,
  toStage: (clientX: number, clientY: number) => TPoint,
  modalOpen: boolean
) => {
  const { view, legal } = snapshot;
  const key = `${snapshot.matchId}:${view.turn}:${view.step}:${view.awaiting.kind}:${view.awaiting.player}`;
  const [stored, setStored] = useState(() => emptySelection(key));
  const selection = stored.key === key ? stored : emptySelection(key);
  const select = (patch: Partial<ISelection>) =>
    setStored({ ...selection, ...patch });

  const [spread, setSpread] = useState<TPlayerId | null>(null);
  const [bookOpen, setBookOpen] = useState(false);
  const [hovered, setHovered] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; iid?: string } | null>(null);
  const [drag, setDrag] = useState<{ iid: string; at: TPoint } | null>(null);
  const noteTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const dragged = useRef(false);
  const stopDrag = useRef<() => void>(undefined);

  useEffect(
    () => () => {
      clearTimeout(noteTimer.current);
      stopDrag.current?.();
    },
    []
  );

  const decision = legal?.decision ?? null;
  const me = view.players[HUMAN];

  const say = (text: string, iid?: string) => {
    clearTimeout(noteTimer.current);
    setNote({ text, iid });
    noteTimer.current = setTimeout(() => setNote(null), NOTE_MS);
  };

  const refuse = (reason: TReason, iid?: string) =>
    say(REASON_TEXT[reason], iid);

  const send = (action: TPlayerAction) => {
    const result = controller.dispatch(action);
    if (result.ok) {
      setNote(null);
      select({ pick: null, attackMode: false, attackers: [] });
    } else if (result.reason !== 'busy') {
      refuse(result.reason);
    }
  };

  const cancel = () => {
    setSpread(null);
    setBookOpen(false);
    select({ pick: null, attackMode: false, attackers: [] });
  };

  useEscapeLayer(
    !modalOpen &&
      !!(spread || bookOpen || selection.pick || selection.attackMode),
    cancel
  );

  /** Where the picked card may land. */
  const pickTargets = (): TTargetRef[] => {
    const { pick } = selection;
    if (!legal || !pick) return [];
    if (pick.kind === 'spell') return legal.hand[pick.iid]?.targets ?? [];
    return Object.entries(legal.blocks)
      .filter(([, blockers]) => blockers.includes(pick.iid))
      .map(([iid]) => ({ type: 'creature', iid }));
  };

  const targets = pickTargets();
  const targetIids = new Set(
    targets.flatMap((target) =>
      target.type === 'creature' ? [target.iid] : []
    )
  );
  const targetPlayers = new Set(
    targets.flatMap((target) =>
      target.type === 'player' ? [target.player] : []
    )
  );

  const applyPick = (pick: TPick, target: TTargetRef) => {
    if (pick.kind === 'spell') {
      send({ type: 'castCard', iid: pick.iid, target });
    } else if (target.type === 'creature') {
      select({
        pick: null,
        blocks: { ...selection.blocks, [target.iid]: [pick.iid] },
      });
    }
  };

  const playFromHand = (iid: string) => {
    const option = legal?.hand[iid];
    if (!option) return;
    if (option.reason) return refuse(option.reason, iid);
    if (option.as === 'resource') return send({ type: 'playResource', iid });
    if (option.needsTarget) {
      return select({
        pick: { kind: 'spell', iid },
        attackMode: false,
        attackers: [],
      });
    }
    send({ type: 'castCard', iid });
  };

  const clickOwnCreature = (iid: string) => {
    if (!legal) return;
    if (decision === 'blockers') {
      const assigned = Object.keys(selection.blocks).find((attacker) =>
        selection.blocks[attacker].includes(iid)
      );
      if (assigned) {
        const blocks = { ...selection.blocks };
        delete blocks[assigned];
        return select({ blocks, pick: null });
      }
      if (Object.values(legal.blocks).some((list) => list.includes(iid))) {
        return select({ pick: { kind: 'block', iid } });
      }
      const reason = view.attackers
        .map((attacker) => blockReason(CTX, view, attacker, iid))
        .find(Boolean);
      return reason ? refuse(reason, iid) : undefined;
    }
    if (decision !== 'main') return;
    if (selection.attackers.includes(iid)) {
      return select({
        attackers: selection.attackers.filter((item) => item !== iid),
      });
    }
    if (legal.attackers.includes(iid)) {
      return select({
        attackMode: true,
        attackers: [...selection.attackers, iid],
      });
    }
    const reason =
      view.step === 'main2'
        ? 'alreadyAttacked'
        : attackerReason(CTX, view, HUMAN, iid);
    if (reason) refuse(reason, iid);
  };

  const clickCard = (place: IPlace) => {
    // The click that ends a drag was already handled.
    if (dragged.current) return;
    if (spread) return setSpread(null);
    const iid = place.key;
    const { pick } = selection;
    if (pick && targetIids.has(iid)) {
      return applyPick(pick, { type: 'creature', iid });
    }
    if (place.zone === 'grave') {
      setHovered(null);
      return setSpread(place.owner);
    }
    if (pick) return select({ pick: null });
    if (!legal) return;
    if (place.zone === 'hand') {
      if (decision === 'discard') {
        const chosen = selection.discard.includes(iid)
          ? selection.discard.filter((item) => item !== iid)
          : [...selection.discard, iid];
        return select({ discard: chosen });
      }
      return playFromHand(iid);
    }
    if (place.zone === 'board' && place.owner === HUMAN) clickOwnCreature(iid);
  };

  const clickCandle = (player: TPlayerId) => {
    const { pick } = selection;
    if (pick && targetPlayers.has(player)) {
      applyPick(pick, { type: 'player', player });
    }
  };

  const openGrave = (player: TPlayerId) => {
    if (!view.players[player].graveyard.length) return;
    setSpread(spread ? null : player);
  };

  const clickTable = () => {
    if (spread || bookOpen || selection.pick) return cancel();
    if (snapshot.busy) controller.skip();
  };

  const grab = (event: ReactPointerEvent, place: IPlace) => {
    if (event.button || place.zone !== 'hand') return;
    if (legal?.hand[place.key]?.reason !== null) return;
    const origin = toStage(event.clientX, event.clientY);
    let moved = false;
    const move = (next: PointerEvent) => {
      const at = toStage(next.clientX, next.clientY);
      if (!moved) {
        if (Math.hypot(at[0] - origin[0], at[1] - origin[1]) <= DRAG_THRESHOLD)
          return;
        moved = true;
        dragged.current = true;
      }
      setDrag({ iid: place.key, at });
    };
    const end = (last: PointerEvent) => {
      stopDrag.current?.();
      if (!moved) return;
      setDrag(null);
      // Cleared after the click the browser fires for this same release.
      setTimeout(() => (dragged.current = false), 0);
      const [, y] = toStage(last.clientX, last.clientY);
      if (last.type === 'pointerup' && y < DROP_LINE) playFromHand(place.key);
    };
    stopDrag.current = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };

  // ── Dagger and bell speak for the current step ──────────
  const myTurn = view.active === HUMAN;
  const picking = !!selection.pick;

  const dagger = (() => {
    const off = { enabled: false, raised: false, onPress: () => {} };
    if (decision === 'blockers') {
      return {
        label: Object.keys(selection.blocks).length
          ? 'Defender assim'
          : 'Não bloquear',
        enabled: !picking,
        raised: true,
        onPress: () =>
          send({ type: 'declareBlockers', blocks: selection.blocks }),
      };
    }
    if (!myTurn) return { ...off, label: 'Aguarde' };
    if (selection.attackMode) {
      const count = selection.attackers.length;
      return {
        label: count ? `Golpear com ${count}` : 'Desistir do ataque',
        enabled: !picking,
        raised: true,
        onPress: () =>
          count
            ? send({ type: 'declareAttackers', iids: selection.attackers })
            : select({ attackMode: false }),
      };
    }
    if (view.step === 'main2') return { ...off, label: 'Já atacou' };
    if (decision !== 'main' || view.turn === 0) {
      return { ...off, label: 'Atacar' };
    }
    if (!legal?.attackers.length) return { ...off, label: 'Ninguém pronto' };
    return {
      label: 'Atacar',
      enabled: !picking,
      raised: false,
      onPress: () => select({ attackMode: true }),
    };
  })();

  const discardCount = legal?.discardCount ?? 0;
  const bell =
    decision === 'discard'
      ? {
          label: `Descartar (${selection.discard.length}/${discardCount})`,
          enabled: selection.discard.length === discardCount,
          onPress: () => send({ type: 'discard', iids: selection.discard }),
        }
      : {
          label: 'Passar o turno',
          enabled: !!legal?.canEndTurn && !picking && !selection.attackMode,
          onPress: () => send({ type: 'endTurn' }),
        };

  const hint = (() => {
    if (view.winner) return '';
    if (note) return note.text;
    if (spread) {
      const whose =
        spread === HUMAN ? 'Seu descarte' : 'Descarte do Encapuzado';
      return `${whose}. Clique na mesa para juntar as cartas.`;
    }
    if (selection.pick?.kind === 'spell') {
      return 'Escolha o alvo aceso. Esc desiste.';
    }
    if (selection.pick) return 'Agora escolha qual atacante ela segura.';
    if (view.turn === 0) {
      return decision === 'mulligan' ? '' : 'O Encapuzado dá as cartas…';
    }
    if (decision === 'blockers') {
      return 'Ele está atacando. Escolha uma criatura sua para bloquear.';
    }
    if (decision === 'discard') {
      return `Mão cheia: escolha ${discardCount} para descartar e toque o sino.`;
    }
    if (snapshot.busy) {
      if (view.awaiting.player === RIVAL || view.active === RIVAL) {
        return 'Vez do Encapuzado. Clique na mesa para apressar.';
      }
      return view.attackers.length ? 'As criaturas avançam.' : 'Sua vez.';
    }
    if (selection.attackMode) {
      return selection.attackers.length
        ? 'Escolha outra criatura ou use a adaga para golpear.'
        : 'Escolha quem vai atacar.';
    }
    if (me.hand.some((card) => legal?.hand[card.iid]?.reason === null)) {
      return 'Arraste uma carta para a mesa, ou use a adaga para atacar.';
    }
    return 'Nada mais a jogar? Ataque com a adaga ou toque o sino.';
  })();

  return {
    selection,
    spread,
    bookOpen,
    toggleBook: () => setBookOpen((open) => !open),
    hovered,
    setHovered,
    refusedIid: note?.iid ?? null,
    drag,
    decision,
    targetIids,
    targetPlayers,
    clickCard,
    clickCandle,
    openGrave,
    clickTable,
    grab,
    dagger,
    bell,
    hint,
    mulligan: () => send({ type: 'mulligan' }),
    keepHand: () => send({ type: 'keepHand' }),
    concede: () => send({ type: 'concede' }),
  };
};

export type ITable = ReturnType<typeof useTable>;
