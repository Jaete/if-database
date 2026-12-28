import { readMedalBody, withMedalActor } from '@/lib/medalHttp';
import { grantMedal, listHolders, revokeMedal } from '@/services/medal.service';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Ctx) {
  const { id } = await params;
  return withMedalActor(request, 'app', async (actor) => ({
    holders: await listHolders(actor, id),
  }));
}

export async function POST(request: Request, { params }: Ctx) {
  const { id } = await params;
  return withMedalActor(request, 'app', async (actor) => {
    const { forumUserIds } = await readMedalBody(request);
    const { granted } = await grantMedal(actor, id, forumUserIds);
    return { granted, holders: await listHolders(actor, id) };
  });
}

export async function DELETE(request: Request, { params }: Ctx) {
  const { id } = await params;
  return withMedalActor(request, 'app', async (actor) => {
    const { forumUserId } = await readMedalBody(request);
    await revokeMedal(actor, id, forumUserId);
    return { holders: await listHolders(actor, id) };
  });
}
