import { alertHub } from '@/lib/alertHub';
import { connectDB } from '@/lib/db';
import { ALERT_KINDS } from '@/db/alertChannels/schema';
import {
  alertErrorResponse,
  alertJson,
  publicChannel,
  requireProvenWriter,
} from '@/lib/alertHttp';
import {
  ownChannel,
  pauseChannel,
  removeChannel,
  resumeChannel,
  updateChannelPreferences,
} from '@/services/alertChannels.service';

interface IPatch {
  kinds?: string[];
  mutedTopicIds?: number[];
  paused?: boolean;
}

/** Null when the body has anything other than well-formed known fields. */
function parsePatch(body: unknown): IPatch | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const { kinds, mutedTopicIds, paused, ...rest } = body as Record<
    string,
    unknown
  >;
  if (Object.keys(rest).length) return null;
  if (
    kinds !== undefined &&
    !(
      Array.isArray(kinds) &&
      kinds.every((k) => (ALERT_KINDS as readonly unknown[]).includes(k))
    )
  )
    return null;
  if (
    mutedTopicIds !== undefined &&
    !(
      Array.isArray(mutedTopicIds) &&
      mutedTopicIds.length <= 200 &&
      mutedTopicIds.every((id) => Number.isSafeInteger(id) && id > 0)
    )
  )
    return null;
  if (paused !== undefined && typeof paused !== 'boolean') return null;
  return { kinds, mutedTopicIds, paused } as IPatch;
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const forumUserId = await requireProvenWriter(request);
    if (typeof forumUserId !== 'number') return forumUserId;
    const patch = parsePatch(await request.json().catch(() => null));
    if (!patch) return alertJson({ error: 'Dados inválidos.' }, 400);

    const { id } = await params;
    await connectDB();
    await ownChannel(forumUserId, id);
    const { paused, ...prefs } = patch;
    if (prefs.kinds || prefs.mutedTopicIds) {
      await updateChannelPreferences(forumUserId, id, prefs);
    }
    if (paused === true) await pauseChannel(forumUserId, id);
    if (paused === false) await resumeChannel(forumUserId, id);
    return alertJson({
      channel: publicChannel(await ownChannel(forumUserId, id)),
    });
  } catch (error) {
    return alertErrorResponse(error, 'update');
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const forumUserId = await requireProvenWriter(request);
    if (typeof forumUserId !== 'number') return forumUserId;
    const { id } = await params;
    await connectDB();
    await removeChannel(forumUserId, id);
    // An Obsidian device still connected is told now, not at its next ping.
    alertHub().closeChannel(id);
    return alertJson({ ok: true });
  } catch (error) {
    return alertErrorResponse(error, 'remove');
  }
}
