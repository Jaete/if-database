import { canEditCatalog } from '../lib/roles';

/**
 * Is whoever is making this request staff? Decided here, on the server, so no
 * caller has to pass it in. Outside a request (scripts, tests) nobody is.
 */
export async function isClassStaff(): Promise<boolean> {
  try {
    const { getAuthorizedSession } = await import('./auth.service');
    return canEditCatalog((await getAuthorizedSession())?.role);
  } catch (error) {
    // Next signals dynamic rendering by throwing: it must go through.
    if (error instanceof Error && 'digest' in error) throw error;
    return false;
  }
}
