import { stripUnsafeKeys } from '@/lib/sanitize';
import { writeSummons } from '@/lib/summonHttp';
import {
  unlinkPlayerSummon,
  updatePlayerSummon,
} from '@/services/playerSummon.service';

type Context = { params: Promise<{ slug: string; id: string }> };

export async function PATCH(request: Request, { params }: Context) {
  const { slug, id } = await params;
  return writeSummons(slug, async (username) =>
    updatePlayerSummon(
      slug,
      id,
      stripUnsafeKeys(await request.json()),
      username
    )
  );
}

export async function DELETE(_request: Request, { params }: Context) {
  const { slug, id } = await params;
  return writeSummons(slug, async () => {
    await unlinkPlayerSummon(slug, id);
    return { success: true };
  });
}
