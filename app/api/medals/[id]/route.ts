import { readMedalBody, withMedalActor } from '@/lib/medalHttp';
import { deleteMedal, updateMedal } from '@/services/medal.service';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export async function PUT(request: Request, { params }: Ctx) {
  const { id } = await params;
  return withMedalActor(request, 'app', async (actor) => ({
    medal: await updateMedal(actor, id, await readMedalBody(request)),
  }));
}

export async function DELETE(request: Request, { params }: Ctx) {
  const { id } = await params;
  return withMedalActor(request, 'app', (actor) => deleteMedal(actor, id));
}
