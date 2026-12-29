import { stripUnsafeKeys } from '@/lib/sanitize';
import { readSummons, writeSummons } from '@/lib/summonHttp';
import {
  linkPlayerSummon,
  listPlayerSummons,
} from '@/services/playerSummon.service';

type Context = { params: Promise<{ slug: string }> };

export async function GET(_request: Request, { params }: Context) {
  const { slug } = await params;
  return readSummons((isStaff) => listPlayerSummons(slug, isStaff));
}

export async function POST(request: Request, { params }: Context) {
  const { slug } = await params;
  return writeSummons(
    slug,
    async (username) =>
      linkPlayerSummon(slug, stripUnsafeKeys(await request.json()), username),
    201
  );
}
