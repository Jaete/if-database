import type IPlayer from './player';
import type { ISheetProficiency } from '../../lib/classRules/proficiencies';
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
 * Removes what would give away an archetype the reader may not see: the choice,
 * the Mana that comes from it and, in the locks, the pool records (their dice
 * are the archetype's). No public screen reads those records.
 */
export function stripHiddenArchetype(sheet: object): void {
  const doc = sheet as Record<string, unknown>;
  delete doc.archetype;
  delete doc.mana;
  delete doc.reserveHeld;
  // Known spells come from the archetype too.
  delete doc.playerSpellcasting;
  // A resolved read also carries what the archetype grants.
  if (doc.classSheet) {
    const sheet = { ...(doc.classSheet as Record<string, unknown>) };
    delete sheet.archetype;
    // What the class itself gives stays: it says nothing about the archetype.
    const base = (
      sheet.proficiencies as ISheetProficiency[] | undefined
    )?.filter((grant) => grant.base);
    if (base?.length) sheet.proficiencies = base;
    else delete sheet.proficiencies;
    doc.classSheet = sheet;
  }
  if (Array.isArray(doc.levelLocks)) {
    doc.levelLocks = doc.levelLocks.map((lock) => {
      const copy = { ...lock };
      delete copy.energy;
      delete copy.mana;
      // Legacy debt fields: sheets saved by deployed code may still have them.
      delete copy.manaOwed;
      // The seal summary names what the archetype brought.
      if (copy.summary) copy.summary = '';
      if (copy.reopened) {
        copy.reopened = { ...copy.reopened };
        if (copy.reopened.summary) copy.reopened.summary = '';
        delete copy.reopened.chiDebt;
        delete copy.reopened.manaDebt;
      }
      return copy;
    });
  }
  if (Array.isArray(doc.novelties)) {
    // `arch:` and `tec:` are labelled with the piece's name.
    doc.novelties = doc.novelties.filter(
      (n) => n?.key !== 'mana' && !/^(arch|tec):/.test(String(n?.key))
    );
  }
}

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
  delete copy.reserveHeld;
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
  if (slug && reservedArchetypes?.has(slug)) stripHiddenArchetype(copy);
  return hideRefusal(copy) as T;
}

export type { IPlayer };
