// The sheet's current location. Pure (no database), safe for client components.
// Today it is free text; this is the only file that knows which place has a shop.

export const LOCATION_MAX = 120;

/** What gets stored: trimmed, at most LOCATION_MAX. Non-text is empty. */
export function cleanLocation(value: unknown): string {
  return typeof value === 'string'
    ? value.trim().slice(0, LOCATION_MAX).trimEnd()
    : '';
}

const SHOP_LOCATION = 'torre amarela';

/** The whole text must be the place, whatever the case or the extra spaces. */
export function unlocksShop(location: unknown): boolean {
  return (
    cleanLocation(location).replace(/\s+/g, ' ').toLowerCase() === SHOP_LOCATION
  );
}
