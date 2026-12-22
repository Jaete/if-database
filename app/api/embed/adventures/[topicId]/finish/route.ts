import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import {
  adventureErrorResponse,
  badOrigin,
  badTopic,
  isSameOrigin,
  parseTopicId,
} from '@/lib/adventureHttp';
import { parseOverrides } from '@/lib/adventure';
import {
  finishAdventure,
  resolveAdventureActor,
} from '@/services/adventure.service';

export const dynamic = 'force-dynamic';

const BODY_MAX = 64 * 1024;
const SEAL_MAX = 12_000;

/**
 * Body: { xpAll, xpSources?: [{ label, value }] (their sum is xpAll; xpAll
 * may be omitted then), overrides?, bonus?: { [playerId]: { xp, reason } },
 * gilAll?, gilOverrides?: { [playerId]: number }, ledgerSeal: string,
 * receiptLabel?, finishPostId? }. Finishing settles the open ledger entries and delivers
 * everything once; a second call answers 409.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ topicId: string }> }
) {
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
    let body: Record<string, unknown> = {};
    try {
      const parsed: unknown = JSON.parse(text);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        body = parsed as Record<string, unknown>;
      }
    } catch {
      return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 });
    }
    if (
      typeof body.ledgerSeal !== 'string' ||
      body.ledgerSeal.length > SEAL_MAX
    ) {
      return NextResponse.json(
        { error: 'Selo dos lançamentos inválido.' },
        { status: 400 }
      );
    }
    if (
      body.receiptLabel !== undefined &&
      typeof body.receiptLabel !== 'string'
    ) {
      return NextResponse.json({ error: 'Título inválido.' }, { status: 400 });
    }
    if (
      body.finishPostId !== undefined &&
      !(
        typeof body.finishPostId === 'number' &&
        Number.isInteger(body.finishPostId) &&
        body.finishPostId >= 1
      )
    ) {
      return NextResponse.json(
        { error: 'Mensagem do fórum inválida.' },
        { status: 400 }
      );
    }
    if (body.gilAll !== undefined && typeof body.gilAll !== 'number') {
      return NextResponse.json({ error: 'Gil inválido.' }, { status: 400 });
    }
    // JSON.parse makes `__proto__` an own key: refuse any non-id key.
    const overrides = parseOverrides(body.overrides);
    if (!overrides) {
      return NextResponse.json(
        { error: 'Ajuste de XP inválido.' },
        { status: 400 }
      );
    }
    await connectDB();
    const summary = await finishAdventure(
      topicId,
      await resolveAdventureActor(),
      {
        xpAll: typeof body.xpAll === 'number' ? body.xpAll : Number.NaN,
        overrides,
        ...(body.xpSources !== undefined ? { xpSources: body.xpSources } : {}),
        bonus: body.bonus,
        gilOverrides: body.gilOverrides,
        ...(typeof body.gilAll === 'number' ? { gilAll: body.gilAll } : {}),
        ledgerSeal: body.ledgerSeal,
        ...(typeof body.finishPostId === 'number'
          ? { finishPostId: body.finishPostId }
          : {}),
        ...(typeof body.receiptLabel === 'string'
          ? { receiptLabel: body.receiptLabel }
          : {}),
      }
    );
    return NextResponse.json(summary);
  } catch (error) {
    return adventureErrorResponse(error, 'Adventure finish error');
  }
}
