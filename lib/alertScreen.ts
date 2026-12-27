/** Shapes and pure rules of the `/avisos` screen (client side). */

export type AlertKindKey =
  | 'lastPlayer'
  | 'allPosted'
  | 'playerPosted'
  | 'narratorPosted';

export type ChannelType = 'discord' | 'obsidian';

export interface IScreenChannel {
  id: string;
  type: ChannelType;
  status: 'active' | 'paused';
  kinds: AlertKindKey[];
  mutedTopicIds: number[];
  discord?: { username: string };
  obsidian?: { deviceName: string; lastSeenAt: string | null };
}

export interface IScreenAdventure {
  topicId: number;
  title: string;
  narrator: boolean;
}

/** What `GET /api/alerts/channels` answers. */
export interface IAlertOverview {
  channels: IScreenChannel[];
  discord: {
    available: boolean;
    channelUrl: string | null;
    inviteUrl: string | null;
    member: boolean | null;
  };
  adventures: IScreenAdventure[];
}

export type DiscordState = 'soon' | 'off' | 'on' | 'paused' | 'away';
export type ObsidianState = 'off' | 'on' | 'paused';

export interface IScreenNote {
  tone: 'success' | 'error' | 'info';
  text: string;
}

export const ALERT_ROWS: { kind: AlertKindKey; title: string; hint: string }[] =
  [
    {
      kind: 'lastPlayer',
      title: 'Só falta você!',
      hint: 'Os outros jogadores já postaram na rodada.',
    },
    {
      kind: 'allPosted',
      title: 'Todos os jogadores já postaram',
      hint: 'Só para quem narra a aventura.',
    },
    {
      kind: 'playerPosted',
      title: 'Um jogador postou',
      hint: 'Vem com o nome: “Lyssara postou”.',
    },
    {
      kind: 'narratorPosted',
      title: 'O narrador postou',
      hint: 'Vem com o nome e abre uma nova rodada.',
    },
  ];

export const DEVICE_LIMIT = 3;

export const ofType = (channels: IScreenChannel[], type: ChannelType) =>
  channels.filter((c) => c.type === type);

export function discordState(data: IAlertOverview): DiscordState {
  const [channel] = ofType(data.channels, 'discord');
  if (!channel) return data.discord.available ? 'off' : 'soon';
  if (channel.status === 'paused') return 'paused';
  return data.discord.member === false ? 'away' : 'on';
}

export function obsidianState(data: IAlertOverview): ObsidianState {
  const devices = ofType(data.channels, 'obsidian');
  if (!devices.length) return 'off';
  return devices.every((d) => d.status === 'paused') ? 'paused' : 'on';
}

/** On when any channel of the type receives it. */
export const hasKind = (
  channels: IScreenChannel[],
  type: ChannelType,
  kind: AlertKindKey
) => ofType(channels, type).some((c) => c.kinds.includes(kind));

/** Silenced only when no channel would tell about the adventure. */
export const isMuted = (channels: IScreenChannel[], topicId: number) =>
  channels.length > 0 &&
  channels.every((c) => c.mutedTopicIds.includes(topicId));

/**
 * What a channel just connected should take from the older ones, so one choice
 * on screen keeps meaning the same everywhere. Null when nothing differs.
 */
export function inheritedPrefs(
  channels: IScreenChannel[],
  id: string
): { kinds?: AlertKindKey[]; mutedTopicIds?: number[] } | null {
  const fresh = channels.find((c) => c.id === id);
  const others = channels.filter((c) => c.id !== id);
  if (!fresh || !others.length) return null;
  const muted = others
    .flatMap((c) => c.mutedTopicIds)
    .filter((topic) => isMuted(others, topic));
  const siblings = ofType(others, fresh.type);
  const patch = {
    ...(muted.length && !fresh.mutedTopicIds.length
      ? { mutedTopicIds: [...new Set(muted)] }
      : {}),
    ...(siblings.length
      ? {
          kinds: ALERT_ROWS.map((r) => r.kind).filter((k) =>
            siblings.some((c) => c.kinds.includes(k))
          ),
        }
      : {}),
  };
  return Object.keys(patch).length ? patch : null;
}

const TIME_ZONE = 'America/Sao_Paulo';

export function lastSeenText(iso: string | null, now = new Date()): string {
  if (!iso) return 'Ainda sem contato';
  const seen = new Date(iso);
  const minutes = Math.floor((now.getTime() - seen.getTime()) / 60_000);
  if (minutes < 1) return 'Último contato agora há pouco';
  if (minutes < 60) {
    return `Último contato há ${minutes} ${minutes === 1 ? 'minuto' : 'minutos'}`;
  }
  // Calendar day in the fixed zone ("en-CA" prints YYYY-MM-DD, parsed as UTC).
  const day = (d: Date) =>
    Date.parse(d.toLocaleDateString('en-CA', { timeZone: TIME_ZONE }));
  const days = Math.round((day(now) - day(seen)) / 86_400_000);
  const time = seen.toLocaleTimeString('pt-BR', {
    timeZone: TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
  });
  if (days === 0) return `Último contato hoje, ${time}`;
  if (days === 1) return `Último contato ontem, ${time}`;
  return `Último contato há ${days} dias`;
}

export const countdown = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
