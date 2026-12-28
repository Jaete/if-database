import { readMedalBody, withMedalActor } from '@/lib/medalHttp';
import { createMedal, listMedals } from '@/services/medal.service';

export const dynamic = 'force-dynamic';

export const GET = (request: Request) =>
  withMedalActor(request, 'app', async (actor) => ({
    medals: await listMedals(actor),
  }));

export const POST = (request: Request) =>
  withMedalActor(
    request,
    'app',
    async (actor) => ({
      medal: await createMedal(actor, await readMedalBody(request)),
    }),
    201
  );
