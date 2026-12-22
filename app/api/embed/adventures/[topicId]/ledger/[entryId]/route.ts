import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import {
  adventureErrorResponse,
  badOrigin,
  badTopic,
  isSameOrigin,
  parseTopicId,
} from '@/lib/adventureHttp';
import { resolveAdventureActor } from '@/services/adventure.service';
import {
  deleteLedgerEntry,
  parseEntryId,
  updateLedgerEntry,
} from '@/services/adventureLedger.service';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ topicId: string; entryId: string }> };

const BODY_MAX = 64 * 1024;

async function readBody(request: NextRequest) {
  const text = await request.text();
  if (text.length > BODY_MAX) {
    return NextResponse.json(
      { error: 'Corpo grande demais.' },
      { status: 413 }
    );
  }
  try {
    const body: unknown = JSON.parse(text);
    if (body && typeof body === 'object' && !Array.isArray(body)) {
      return body as Record<string, unknown>;
    }
  } catch {
    // falls through
  }
  return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 });
}

async function handle(request: NextRequest, { params }: Ctx, remove: boolean) {
  try {
    if (!isSameOrigin(request)) return badOrigin();
    const { topicId: rawTopic, entryId: rawEntry } = await params;
    const topicId = parseTopicId(rawTopic);
    if (!topicId) return badTopic();
    const entryId = parseEntryId(rawEntry);
    if (!entryId) {
      return NextResponse.json(
        { error: 'Lançamento inválido.' },
        { status: 400 }
      );
    }
    const body = await readBody(request);
    if (body instanceof NextResponse) return body;
    await connectDB();
    const actor = await resolveAdventureActor();
    if (remove) {
      return NextResponse.json(
        await deleteLedgerEntry(topicId, entryId, actor, body.rev)
      );
    }
    return NextResponse.json({
      entry: await updateLedgerEntry(topicId, entryId, actor, body, body.rev),
    });
  } catch (error) {
    return adventureErrorResponse(error, 'Adventure ledger error');
  }
}

/** Body: the entry as in POST (kind, recipients, reason?) plus `rev`. */
export const PATCH = (request: NextRequest, ctx: Ctx) =>
  handle(request, ctx, false);

/** Body: { rev }. */
export const DELETE = (request: NextRequest, ctx: Ctx) =>
  handle(request, ctx, true);
