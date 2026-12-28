import { publicOrigin, readMedalBody, withMedalActor } from '@/lib/medalHttp';
import { readForumProfile } from '@/services/forumAuth.service';
import {
  getMedalsByForumUsers,
  getPickerData,
  grantFromPicker,
  revokeMedal,
} from '@/services/medal.service';

// The picker inside the forum's iframe: embed session, narrator or admin.
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ forumUserId: string }> };

export async function GET(request: Request, { params }: Ctx) {
  const id = Number((await params).forumUserId);
  return withMedalActor(request, 'embed', (actor) =>
    getPickerData(
      actor,
      id,
      publicOrigin(request),
      async (userId) => (await readForumProfile(userId))?.username
    )
  );
}

export async function POST(request: Request, { params }: Ctx) {
  const id = Number((await params).forumUserId);
  return withMedalActor(request, 'embed', async (actor) => {
    const { medalId } = await readMedalBody(request);
    return grantFromPicker(actor, id, medalId, publicOrigin(request));
  });
}

export async function DELETE(request: Request, { params }: Ctx) {
  const id = Number((await params).forumUserId);
  return withMedalActor(request, 'embed', async (actor) => {
    const { medalId, grantId } = await readMedalBody(request);
    // The picker only undoes its own grant, so the grant id is required.
    await revokeMedal(actor, medalId, id, grantId ?? '');
    const medals = await getMedalsByForumUsers([id], publicOrigin(request));
    return { medals: medals[id] ?? [] };
  });
}
