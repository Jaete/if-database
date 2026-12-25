/** What either table says and allows, read from the match. */
import type { ISnapshot } from '@/lib/diceGame/controller';
import { canRoll, feltDice, selection } from '@/lib/diceGame/engine';
import { formatPoints, hint } from '@/lib/diceGame/text';

export const tableView = (
  snapshot: ISnapshot,
  held: boolean,
  touch: boolean
) => {
  const { match, busy, hurried, foe } = snapshot;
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
      : `Apressar a vez ${foe.feminine ? 'dela' : 'dele'}`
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

  const slip = over
    ? ''
    : (snapshot.note ?? hint(match, busy, held, foe, touch));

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

  return {
    me,
    over,
    bust,
    current,
    bad,
    total,
    live,
    mayRoll,
    mayBank,
    rollLabel,
    bankLabel,
    slip,
    slateNote,
  };
};
