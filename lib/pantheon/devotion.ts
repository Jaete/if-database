// The sheet's "Adoração" is the `deity` string: a pick from the Panteão stores
// the deity's name, and older free text is resolved on read, never rewritten.
import type { IDivineTrait } from '../../db/deities/deity';

export interface IDevotionDeity {
  slug: string;
  name: string;
  divineTrait?: IDivineTrait;
}

const fold = (text: string) =>
  text
    .normalize('NFD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');

/**
 * The deity a stored value refers to: the whole text, or the part before an
 * epithet or note ("Rhalgr, o Destruidor").
 */
export function findDevotionDeity<T extends { name: string }>(
  value: string | undefined,
  deities: readonly T[]
): T | undefined {
  if (!value) return undefined;
  const keys = [value, value.split(/[,;(]| [-–—] /)[0]].map(fold);
  return keys.reduce<T | undefined>(
    (found, key) => found ?? deities.find((d) => fold(d.name) === key),
    undefined
  );
}
