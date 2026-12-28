import { readMedalBody, withMedalActor } from '@/lib/medalHttp';
import { MEDAL_IMPORT_MAX_BYTES } from '@/lib/medalImport';
import {
  importMedals,
  listMedals,
  requireMedalManager,
} from '@/services/medal.service';

export const dynamic = 'force-dynamic';

export const POST = (request: Request) =>
  withMedalActor(request, 'app', async (actor) => {
    // Refused before the body is read.
    requireMedalManager(actor);
    const body = await readMedalBody(request, MEDAL_IMPORT_MAX_BYTES);
    const result = await importMedals(actor, body);
    return { ...result, medals: await listMedals(actor) };
  });
