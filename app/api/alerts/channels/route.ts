import { connectDB } from '@/lib/db';
import User from '@/db/users/users';
import {
  discordAdapter,
  discordChannelUrl,
  discordInviteUrl,
} from '@/lib/alertChannels/discord';
import {
  alertErrorResponse,
  alertJson,
  publicChannel,
  readLimit,
  requireProvenUser,
  tooMany,
} from '@/lib/alertHttp';
import { findActiveAdventuresFor } from '@/services/adventureAlerts.service';
import { listChannels } from '@/services/alertChannels.service';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const forumUserId = await requireProvenUser();
    if (typeof forumUserId !== 'number') return forumUserId;
    if (!readLimit.hit(String(forumUserId))) return tooMany();

    await connectDB();
    const [user, channels, adventures] = await Promise.all([
      User.findOne({ forumUserId })
        .select('username')
        .lean<{ username: string } | null>(),
      listChannels(forumUserId),
      findActiveAdventuresFor(forumUserId),
    ]);
    const discord = discordAdapter();
    const linked = channels.find((c) => c.type === 'discord')?.discord;
    return alertJson({
      account: { name: user?.username ?? null },
      channels: channels.map(publicChannel),
      discord: {
        available: discord.available(),
        channelUrl: discordChannelUrl(),
        inviteUrl: discordInviteUrl(),
        /** Null: not linked, or Discord could not tell. */
        member: linked ? await discord.isMember(linked.userId) : null,
      },
      adventures: adventures.map((a) => ({
        topicId: a.forumTopicId,
        title: a.topicTitle ?? '',
        narrator: a.narratorForumUserId === forumUserId,
      })),
    });
  } catch (error) {
    return alertErrorResponse(error, 'list');
  }
}
