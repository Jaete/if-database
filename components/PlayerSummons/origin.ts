import type IPlayer from '@/db/players/player';
import type { ISummonOrigin } from '@/db/summons/summon';

const plain = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();

/**
 * Where the sheet does not match the species' origin. Only what both sides
 * say is compared; this never blocks a link.
 */
export function originMismatch(
  player: Pick<IPlayer, 'name' | 'class' | 'level'>,
  summon: { name: string; origin?: ISummonOrigin }
): string {
  const { origin } = summon;
  const who = player.name || 'esta ficha';
  const out: string[] = [];
  if (
    origin?.className &&
    player.class &&
    plain(origin.className) !== plain(player.class)
  ) {
    out.push(
      `${summon.name} é de ${origin.className}; ${who} é ${player.class}.`
    );
  }
  if (
    origin?.unlockLevel &&
    player.level &&
    player.level < origin.unlockLevel
  ) {
    out.push(
      `Desbloqueia no nível ${origin.unlockLevel}; ${who} está no ${player.level}.`
    );
  }
  return out.join(' ');
}
