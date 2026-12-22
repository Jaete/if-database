import { connectDB } from '@/lib/db';
import { discordAdapter } from '@/lib/alertChannels/discord';
import {
  alertErrorResponse,
  alertJson,
  publicChannel,
  requireProvenWriter,
  testLimit,
  tooMany,
} from '@/lib/alertHttp';
import { ownChannel } from '@/services/alertChannels.service';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const forumUserId = await requireProvenWriter(request);
    if (typeof forumUserId !== 'number') return forumUserId;
    const { id } = await params;
    await connectDB();
    const channel = await ownChannel(forumUserId, id);
    if (channel.type !== 'discord' || !channel.discord) {
      return alertJson(
        { error: 'Este canal não tem teste pelo servidor.' },
        409
      );
    }
    const discord = discordAdapter();
    if (!discord.available()) {
      return alertJson({ error: 'Discord indisponível no momento.' }, 503);
    }
    if (!testLimit.hit(String(forumUserId))) return tooMany();

    const result = await discord.sendTest(channel.discord.userId);
    if (result !== 'sent') {
      const code = result === 'deferred' ? 'unavailable' : result.code;
      console.warn(`[alerts] test ${String(channel._id)} discord ${code}`);
      return code === 'discord-config'
        ? alertJson(
            { error: 'O bot não consegue postar no canal. Avise a staff.' },
            503
          )
        : alertJson(
            { error: 'O Discord não respondeu. Tente mais tarde.' },
            502
          );
    }
    return alertJson({ result, channel: publicChannel(channel) });
  } catch (error) {
    return alertErrorResponse(error, 'test');
  }
}
