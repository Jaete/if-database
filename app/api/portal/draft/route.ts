import { NextResponse, type NextRequest } from 'next/server';
import ImageModel from '@/db/images/images';
import { connectDB } from '@/lib/db';
import { collectPortalImageIds } from '@/lib/portalImages';
import { validatePortalContent } from '@/lib/portalValidate';
import { PORTAL_KEY, saveDraft } from '@/services/portal.service';
import {
  badRev,
  guard,
  portalFailure,
  readJsonObject,
  readRev,
  requireSameOrigin,
} from '../_shared';

export const dynamic = 'force-dynamic';

// PUT { content, rev } → { portal } | 400 { errors } | 409 { current }
export async function PUT(request: NextRequest) {
  try {
    const access = await guard();
    if (access instanceof NextResponse) return access;
    const refused = requireSameOrigin(request);
    if (refused) return refused;

    const body = await readJsonObject(request);
    if (body instanceof NextResponse) return body;
    const rev = readRev(body);
    if (rev === null) return badRev();

    const result = validatePortalContent(body.content);
    if (!result.ok) {
      return NextResponse.json(
        { error: 'Conteúdo inválido.', errors: result.errors },
        { status: 400 }
      );
    }

    // An uploaded image that does not exist would publish a broken picture.
    const cited = collectPortalImageIds(result.content);
    if (cited.size > 0) {
      await connectDB();
      const ids = [...cited.keys()];
      const existing = new Set(
        (
          await ImageModel.find({ _id: { $in: ids } })
            .select('_id')
            .lean<{ _id: unknown }[]>()
        ).map((doc) => String(doc._id).toLowerCase())
      );
      const errors = ids
        .filter((id) => !existing.has(id.toLowerCase()))
        .flatMap((id) =>
          (cited.get(id) ?? []).map((path) => ({
            path,
            message: 'Essa imagem não existe mais. Envie de novo.',
          }))
        );
      if (errors.length > 0) {
        return NextResponse.json(
          { error: 'Conteúdo inválido.', errors },
          { status: 400 }
        );
      }
    }

    const portal = await saveDraft(PORTAL_KEY, result.content, rev, {
      username: access.username,
    });
    return NextResponse.json({ portal });
  } catch (error) {
    return portalFailure(error);
  }
}
