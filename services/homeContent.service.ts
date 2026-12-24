import type { IHomeContent } from '../db/home/home';
import Portal from '../db/portal/portals';
import { connectDB } from '../lib/db';
import { HOME_DEFAULTS } from '../lib/homeContent';
import { readHomeContent, validateHomeContent } from '../lib/homeValidate';
import type { IPortalKind, IPortalState } from './portal.service';

// The home screen lives beside the portal (same collections, own key), so the
// draft/publish flow and the image cleanup already cover it.
export const HOME_KEY = 'home';

export const HOME_KIND: IPortalKind<IHomeContent> = {
  defaults: HOME_DEFAULTS,
  upgrade: readHomeContent,
  validate: validateHomeContent,
};

export type IHomeState = IPortalState<IHomeContent>;

/**
 * What `/` shows. A missing document or a database error serves the default:
 * the home screen must always open.
 */
export async function loadPublishedHome(key = HOME_KEY): Promise<IHomeContent> {
  try {
    await connectDB();
    // Projection: the draft never leaves the database on this path.
    const doc = await Portal.findOne({ key })
      .select('published')
      .lean<{ published?: unknown } | null>();
    return doc?.published ? readHomeContent(doc.published) : HOME_DEFAULTS;
  } catch (error) {
    console.error('Falha ao ler a tela inicial publicada', error);
    return HOME_DEFAULTS;
  }
}
