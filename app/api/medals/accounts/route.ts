import { withMedalActor } from '@/lib/medalHttp';
import { searchAccounts } from '@/services/medal.service';

export const dynamic = 'force-dynamic';

export const GET = (request: Request) =>
  withMedalActor(request, 'app', async (actor) => ({
    accounts: await searchAccounts(
      actor,
      new URL(request.url).searchParams.get('q') ?? ''
    ),
  }));
