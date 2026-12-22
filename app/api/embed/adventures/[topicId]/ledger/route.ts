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
  createLedgerEntry,
  listLedger,
} from '@/services/adventureLedger.service';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ topicId: string }> };

const BODY_MAX = 64 * 1024;

/** Public: the ledger is visible to anyone, even before the finish. */
export async function GET(_request: NextRequest, { params }: Ctx) {
  try {
    const topicId = parseTopicId((await params).topicId);
    if (!topicId) return badTopic();
    await connectDB();
    return NextResponse.json({ ledger: await listLedger(topicId) });
  } catch (error) {
    return adventureErrorResponse(error, 'Adventure ledger error');
  }
}

/** Body: { kind, recipients, reason?, forumPostId }. */
export async function POST(request: NextRequest, { params }: Ctx) {
  try {
    if (!isSameOrigin(request)) return badOrigin();
    const topicId = parseTopicId((await params).topicId);
    if (!topicId) return badTopic();
    const text = await request.text();
    if (text.length > BODY_MAX) {
      return NextResponse.json(
        { error: 'Corpo grande demais.' },
        { status: 413 }
      );
    }
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 });
    }
    await connectDB();
    const entry = await createLedgerEntry(
      topicId,
      await resolveAdventureActor(),
      body,
      {
        forumPostId:
          body && typeof body === 'object'
            ? (body as { forumPostId?: unknown }).forumPostId
            : undefined,
      }
    );
    return NextResponse.json({ entry }, { status: 201 });
  } catch (error) {
    return adventureErrorResponse(error, 'Adventure ledger error');
  }
}
