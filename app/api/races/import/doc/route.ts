import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { guardedJsonBody, routeError } from '@/lib/raceDocRoute';
import {
  applyRaceDoc,
  previewRaceDoc,
  RaceDocError,
} from '@/services/raceDoc.service';

export const runtime = 'nodejs';

// The parser enforces its own, smaller limit on the document itself.
const MAX_BODY_BYTES = 1024 * 1024;

/**
 * Imports a race from a markdown document.
 *
 * Body: `{ markdown, dryRun?: true }` previews (never writes). Without
 * `dryRun`: `{ markdown, mode: 'create'|'replace', expectedSlug,
 * expectedUpdatedAt?, confirmForumConversion? }` (`expectedUpdatedAt` is required
 * for `replace`; replacing a non-managed forum race also needs
 * `confirmForumConversion: true`).
 */
export async function POST(request: Request) {
  try {
    const guarded = await guardedJsonBody(
      request,
      MAX_BODY_BYTES,
      'O documento passa de 1 MB.'
    );
    if ('response' in guarded) return guarded.response;
    const { body, username } = guarded;

    if (typeof body.markdown !== 'string' || !body.markdown.trim()) {
      return routeError(400, 'bad-input', 'Envie o texto do documento.');
    }
    await connectDB();

    if (body.dryRun === true) {
      return NextResponse.json(await previewRaceDoc(body.markdown));
    }

    if (body.mode !== 'create' && body.mode !== 'replace') {
      return routeError(400, 'bad-input', 'Informe o modo: create ou replace.');
    }
    if (typeof body.expectedSlug !== 'string' || !body.expectedSlug) {
      return routeError(400, 'bad-input', 'Informe expectedSlug.');
    }
    const result = await applyRaceDoc(body.markdown, {
      mode: body.mode,
      expectedSlug: body.expectedSlug,
      expectedUpdatedAt:
        typeof body.expectedUpdatedAt === 'string'
          ? body.expectedUpdatedAt
          : undefined,
      confirmForumConversion: body.confirmForumConversion === true,
      user: username,
    });
    return NextResponse.json(result, { status: result.created ? 201 : 200 });
  } catch (e) {
    if (e instanceof RaceDocError) {
      return routeError(e.status, e.reason, e.message, e.details);
    }
    console.error('Race doc import error:', e);
    return routeError(500, 'internal', 'Erro interno');
  }
}
