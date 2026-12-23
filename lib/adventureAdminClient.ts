// Browser-side client of the admin adventure API (/api/adventures/**). Shared by
// the list, the create modal and the detail screen. Types come from the service
// (`import type` is erased, so no server code reaches the bundle).

import type {
  IAdventureAdminView,
  IAdventureList,
  INarratorOption,
  ITopicPreview,
} from '@/services/adventureAdmin.service';
import type { ICandidate } from '@/services/adventure.service';
import type { IPlayerSearchResult } from '@/services/adventureWatchers.service';

export type {
  IAdventureAdminLog,
  IAdventureAdminParticipant,
  IAdventureAdminView,
  AdventureSheetState,
  IAdventureList,
  IAdventureSummary,
  IAdventureListCounts,
  IAdventurePortrait,
  INarratorOption,
  ITopicPreview,
} from '@/services/adventureAdmin.service';

export type { ICandidate, CandidateState } from '@/services/adventure.service';

export const ADVENTURES_PAGE_SIZE = 8;
export const FORUM_ORIGIN = 'https://isekaifantasy.forumbrasil.net';

export type AdventureStatusFilter = 'all' | 'active' | 'finished';

export type AdventureXpFilter = 'all' | 'pending' | 'failed';

export const ADVENTURE_SORTS = [
  { value: 'attention', label: 'Precisa de atenção' },
  { value: '-created', label: 'Início: mais recentes' },
  { value: 'created', label: 'Início: mais antigas' },
  { value: '-finished', label: 'Finalização: mais recentes' },
  { value: 'title', label: 'Título de A a Z' },
  { value: '-topic', label: 'Nº do tópico' },
] as const;

export type AdventureSort = (typeof ADVENTURE_SORTS)[number]['value'];

export interface IAdventureListParams {
  q: string;
  status: AdventureStatusFilter;
  xp: AdventureXpFilter;
  sort: AdventureSort;
  page: number;
}

export const DEFAULT_ADVENTURE_PARAMS: IAdventureListParams = {
  q: '',
  status: 'all',
  xp: 'all',
  sort: 'attention',
  page: 1,
};

/** Error of the API, with the server's pt-BR message and extra data (409). */
export class AdventureApiError extends Error {
  status: number;
  data: Record<string, unknown>;
  constructor(message: string, status: number, data: Record<string, unknown>) {
    super(message);
    this.name = 'AdventureApiError';
    this.status = status;
    this.data = data;
  }
}

// The auth layer answers with these bare words; mid-session they read as
// jargon, so they become something a person can act on. Specific messages from
// the server (unlinked account, bad origin...) pass through untouched.
function friendlyMessage(status: number, message: string | null): string {
  if (status === 401 && (!message || message === 'Não autenticado')) {
    return 'Sua sessão expirou. Entre de novo.';
  }
  if (status === 403 && message === 'Sem acesso') {
    return 'Você não tem mais acesso para alterar aventuras.';
  }
  return message ?? 'Não foi possível concluir a operação.';
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    credentials: 'same-origin',
    ...init,
  });
  const body: unknown = await response.json().catch(() => null);
  const record =
    body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  if (!response.ok) {
    const message = friendlyMessage(
      response.status,
      typeof record.error === 'string' ? record.error : null
    );
    throw new AdventureApiError(message, response.status, record);
  }
  return record as T;
}

export function fetchAdventureList(
  params: IAdventureListParams,
  signal?: AbortSignal
): Promise<IAdventureList> {
  const search = new URLSearchParams({
    limit: String(ADVENTURES_PAGE_SIZE),
    page: String(params.page),
    sort: params.sort,
  });
  if (params.status !== 'all') search.set('status', params.status);
  if (params.xp !== 'all') search.set('xp', params.xp);
  if (params.q.trim()) search.set('q', params.q.trim());
  return request<IAdventureList>(`/api/adventures?${search}`, { signal });
}

export async function fetchNarrators(
  signal?: AbortSignal
): Promise<INarratorOption[]> {
  const { narrators } = await request<{ narrators: INarratorOption[] }>(
    '/api/adventures/narrators',
    { signal }
  );
  return narrators;
}

export function fetchTopicPreview(
  topic: number,
  signal?: AbortSignal
): Promise<ITopicPreview> {
  return request<ITopicPreview>(`/api/adventures/preview?topic=${topic}`, {
    signal,
  });
}

export interface ICreateAdventureBody {
  topic: number;
  title?: string;
  narratorForumUserId: number;
}

/** Creates an adventure; resolves with its topic id. */
export async function createAdventure(
  body: ICreateAdventureBody
): Promise<number> {
  const { adventure } = await request<{ adventure: { forumTopicId: number } }>(
    '/api/adventures',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }
  );
  return adventure.forumTopicId;
}

const JSON_HEADERS = { 'Content-Type': 'application/json' };
const detailUrl = (topicId: number) => `/api/adventures/${topicId}`;

export async function fetchAdventure(
  topicId: number,
  signal?: AbortSignal
): Promise<IAdventureAdminView> {
  const { adventure } = await request<{ adventure: IAdventureAdminView }>(
    detailUrl(topicId),
    { signal }
  );
  return adventure;
}

export interface IUpdateAdventureBody {
  /** Empty or null removes the title. */
  title?: string | null;
  narratorForumUserId?: number;
  /** `updatedAt` the screen read: a different one is a conflict (409). */
  expectedUpdatedAt: string;
}

async function send(
  url: string,
  method: 'POST' | 'PATCH' | 'DELETE',
  body?: unknown
): Promise<IAdventureAdminView> {
  const { adventure } = await request<{ adventure: IAdventureAdminView }>(url, {
    method,
    ...(body === undefined
      ? {}
      : { headers: JSON_HEADERS, body: JSON.stringify(body) }),
  });
  return adventure;
}

export const updateAdventure = (topicId: number, body: IUpdateAdventureBody) =>
  send(detailUrl(topicId), 'PATCH', body);

export const reopenAdventure = (topicId: number) =>
  send(`${detailUrl(topicId)}/reopen`, 'POST');

export const retryAdventureXp = (topicId: number) =>
  send(`${detailUrl(topicId)}/retry`, 'POST');

export const addAdventureParticipant = (topicId: number, playerId: string) =>
  send(`${detailUrl(topicId)}/participants`, 'POST', { playerId });

export const removeAdventureParticipant = (topicId: number, playerId: string) =>
  send(`${detailUrl(topicId)}/participants`, 'DELETE', { playerId });

export async function searchAdventurePlayers(
  topicId: number,
  query: string,
  signal?: AbortSignal
): Promise<IPlayerSearchResult[]> {
  const search = new URLSearchParams({ q: query });
  const { players } = await request<{ players: IPlayerSearchResult[] }>(
    `${detailUrl(topicId)}/watchers?${search}`,
    { signal }
  );
  return players;
}

export const addAdventureWatchers = (topicId: number, forumUserIds: number[]) =>
  send(`${detailUrl(topicId)}/watchers`, 'POST', { forumUserIds });

export const removeAdventureWatcher = (topicId: number, forumUserId: number) =>
  send(`${detailUrl(topicId)}/watchers`, 'DELETE', { forumUserId });

/**
 * `confirm` is the topic number typed by the admin; omitted only for an active
 * adventure with no participants (the server enforces this).
 */
export async function deleteAdventure(
  topicId: number,
  confirm?: string
): Promise<void> {
  await request(detailUrl(topicId), {
    method: 'DELETE',
    headers: JSON_HEADERS,
    body: JSON.stringify({ confirm }),
  });
}

export async function fetchCandidates(
  topicId: number,
  query: string,
  signal?: AbortSignal
): Promise<ICandidate[]> {
  const search = new URLSearchParams();
  if (query.trim()) search.set('q', query.trim());
  const { candidates } = await request<{ candidates: ICandidate[] }>(
    `${detailUrl(topicId)}/candidates?${search}`,
    { signal }
  );
  return candidates;
}

export const adventureHref = (forumTopicId: number) =>
  `/aventuras/${forumTopicId}`;

/** What the topic field holds: nothing, a valid id, or a pt-BR reason it is not one. */
export type TopicInput =
  | { kind: 'empty' }
  | { kind: 'id'; id: number }
  | { kind: 'error'; message: string };

export function parseTopicInput(raw: string): TopicInput {
  const text = raw.trim();
  if (!text) return { kind: 'empty' };
  const plain = /^#?([1-9]\d{0,8})$/.exec(text);
  if (plain) return { kind: 'id', id: Number(plain[1]) };
  const url =
    /^(?:https?:\/\/)?([^/\s]+)\/t([1-9]\d{0,8})(?:p\d+)?(?:[-/?#].*)?$/i.exec(
      text
    );
  if (url) {
    if (url[1].toLowerCase() !== new URL(FORUM_ORIGIN).host) {
      return {
        kind: 'error',
        message: 'Esse link não é do fórum Isekai Fantasy.',
      };
    }
    return { kind: 'id', id: Number(url[2]) };
  }
  return {
    kind: 'error',
    message:
      'Não reconheci um tópico. Cole o link (…forumbrasil.net/t1242-…) ou só o número.',
  };
}

// Fixed zone: the server renders the first page and the browser hydrates it, so
// both must format the same instant the same way.
const ZONE = 'America/Sao_Paulo';
const dateFormat = new Intl.DateTimeFormat('pt-BR', {
  timeZone: ZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});
const dateTimeFormat = new Intl.DateTimeFormat('pt-BR', {
  timeZone: ZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

/** dd/mm/aaaa */
export const formatAdventureDate = (iso: string) =>
  dateFormat.format(new Date(iso));

/** dd/mm/aaaa hh:mm */
export const formatAdventureDateTime = (iso: string) =>
  dateTimeFormat.format(new Date(iso)).replace(',', '');

export const adventureLabel = (summary: {
  forumTopicId: number;
  topicTitle?: string;
}) => summary.topicTitle || `Tópico #${summary.forumTopicId}`;
