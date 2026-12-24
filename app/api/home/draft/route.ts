import { NextResponse, type NextRequest } from 'next/server';
import { saveDraft } from '@/services/portal.service';
import { HOME_KEY, HOME_KIND } from '@/services/homeContent.service';
import { validateHomeContent } from '@/lib/homeValidate';
import {
  badRev,
  guard,
  missingImageErrors,
  portalFailure,
  readJsonObject,
  readRev,
  requireSameOrigin,
} from '@/app/api/portal/_shared';

export const dynamic = 'force-dynamic';

const invalid = (errors: unknown) =>
  NextResponse.json({ error: 'Conteúdo inválido.', errors }, { status: 400 });

// PUT { content, rev } → { home } | 400 { errors } | 409 { current }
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

    const result = validateHomeContent(body.content);
    if (!result.ok) return invalid(result.errors);
    const missing = await missingImageErrors(result.content);
    if (missing.length > 0) return invalid(missing);

    const home = await saveDraft(
      HOME_KEY,
      result.content,
      rev,
      { username: access.username },
      HOME_KIND
    );
    return NextResponse.json({ home });
  } catch (error) {
    return portalFailure(error);
  }
}
