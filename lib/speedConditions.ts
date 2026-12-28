/**
 * The speed of a finished sheet under the armor the character wears.
 * The conditions come from the text of the racial traits it has, so a mixed
 * character that inherits one follows it too. Display only: `combat.speed`
 * keeps the full number, and taking the armor off brings it back. Overload is
 * left to the table: there are no weight rules yet. Pure.
 */

import { speedGrants, type ISpeedSpec } from './raceRules';
import { readSlot, type Equipment } from './sheetItems';

export type ArmorWeight = 'light' | 'medium' | 'heavy';

const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** Weight class of the armor worn on the torso; clothing and none are null. */
export function wornArmorWeight(slots: Equipment): ArmorWeight | null {
  const torso = readSlot(slots.torso);
  if (torso.kind !== 'copy') return null;
  const category = fold(torso.copy.snapshot.categoryKey);
  if (/pesada/.test(category)) return 'heavy';
  if (/media/.test(category)) return 'medium';
  return /leve/.test(category) ? 'light' : null;
}

export interface ISpeedTraitText {
  name: string;
  description?: string;
}

const NO_FLIGHT =
  /(?:indisponivel|nao pode(?: ser)? utiliza)[^.]*armadura media ou pesada/;
const REDUCED_WALK =
  /sobrecarregad[ao] ou utilizando armadura pesada, seu deslocamento base passa a ser de (\d+(?:[.,]\d+)?) ?m/;

const ARMOR_NAMES = { light: 'leve', medium: 'média', heavy: 'pesada' };

/**
 * The speed that holds right now, with the reason of each change. A mode only
 * changes while it still holds the number the trait gives: one the staff or a
 * hand edit set stays.
 */
export function speedInArmor(
  speed: ISpeedSpec,
  traits: ISpeedTraitText[],
  armor: ArmorWeight | null
): { speed: ISpeedSpec; reasons: string[] } {
  const out: ISpeedSpec = { ...speed };
  const reasons: string[] = [];
  const texts = traits.map((t) => fold(t.description ?? ''));

  if (armor === 'medium' || armor === 'heavy') {
    const flights = (bound: boolean) =>
      texts
        .filter((text) => NO_FLIGHT.test(text) === bound)
        .flatMap((text) => speedGrants(text))
        .flatMap(([mode, meters]) => (mode === 'fly' ? [meters] : []));
    if (out.fly && flights(true).includes(out.fly)) {
      // Wings from another trait keep flying.
      const free = Math.max(0, ...flights(false));
      if (free < out.fly) {
        if (free) out.fly = free;
        else delete out.fly;
        reasons.push(
          `${free ? 'voo reduzido' : 'sem voo'}: armadura ${ARMOR_NAMES[armor]}`
        );
      }
    }
  }

  if (armor === 'heavy') {
    for (const text of texts) {
      const m = REDUCED_WALK.exec(text);
      if (!m) continue;
      const base = Number(m[1].replace(',', '.'));
      const full = speedGrants(text).find(([mode]) => mode === 'walk')?.[1];
      if (out.walk === undefined || out.walk !== full || base >= out.walk) {
        continue;
      }
      out.walk = base;
      reasons.push('reduzida: armadura pesada');
    }
  }
  return { speed: out, reasons };
}
