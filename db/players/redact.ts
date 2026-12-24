import type IPlayer from './player';
import { hideRefusal } from '../../lib/crossEvolution';

/** Locks of a class 2.0 repeat the raw picks: they never leave a public read. */
export const stripKitLocks = <T>(locks: T): T =>
  (Array.isArray(locks)
    ? locks.map((lock) => {
        if (!lock?.choices?.kit && !lock?.undo?.kit) return lock;
        const choices = { ...lock.choices };
        const undo = { ...lock.undo };
        delete choices.kit;
        delete undo.kit;
        return { ...lock, choices, undo };
      })
    : locks) as T;

/**
 * O que a leitura pública de uma ficha pode devolver.
 *
 * `creation` (método, rolagens) e `review` (observações da staff) nunca saem
 * por aqui. Uma ficha em branco ou em rascunho ainda não é de ninguém além da
 * dona e da staff: quem não é staff do app recebe só a identificação e o
 * estado, sem nome, raça ou classe.
 *
 * The raw class 2.0 picks and a reserved archetype id are staff only.
 */
export function redactPlayer<T extends object>(
  doc: T,
  isStaff: boolean,
  reservedArchetypes?: ReadonlySet<string>
): T {
  const copy = { ...(doc as Record<string, unknown>) };
  delete copy.creation;
  delete copy.review;
  const status = (copy as { status?: string }).status;
  if (!isStaff && (status === 'blank' || status === 'draft')) {
    return {
      _id: copy._id,
      slug: copy.slug,
      status,
      ownerUsername: copy.ownerUsername,
    } as unknown as T;
  }
  if (isStaff) return copy as T;
  delete copy.classPicks;
  if (copy.levelLocks) copy.levelLocks = stripKitLocks(copy.levelLocks);
  const slug = (copy.archetype as { slug?: string } | undefined)?.slug;
  if (slug && reservedArchetypes?.has(slug)) delete copy.archetype;
  return hideRefusal(copy) as T;
}

export type { IPlayer };
