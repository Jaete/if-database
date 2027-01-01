/** Melee or ranged, by what the catalog says of a weapon. Pure. */

const RANGED_CATEGORIES = new Set([
  'arcos',
  'bestas',
  'rifles',
  'fuzil',
  'pistolas',
  'armas-de-fogo-antigas-e-modernas',
  'armas-de-fogo',
  'boomerang',
]);

/**
 * Thrown by nature (range "6/18 m", no reach). Not in `RANGED_CATEGORIES`,
 * which would change the combat maths of every class.
 */
const THROWN_CATEGORY = 'armas-de-arremesso';

interface IRangeTraits {
  categoryKey: string;
  properties?: readonly string[];
}

/** Arma à distância: categoria de disparo ou propriedade "Distância: …". */
export const isRangedWeapon = ({
  categoryKey,
  properties = [],
}: IRangeTraits): boolean =>
  RANGED_CATEGORIES.has(categoryKey.split(':').pop() ?? '') ||
  properties.some((p) => /^dist[aâ]ncia\b/i.test(p));

/** An exotic weapon always takes an express grant, whatever its hands. */
export const isOneHandedMelee = (
  weapon: IRangeTraits & { twoHanded?: boolean; training?: string | null }
): boolean =>
  !weapon.twoHanded &&
  !isRangedWeapon(weapon) &&
  weapon.categoryKey.split(':').pop() !== THROWN_CATEGORY &&
  !/^ex[oó]tica$/i.test(weapon.training ?? '');
