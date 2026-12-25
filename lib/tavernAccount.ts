/**
 * Header by which the embedded tavern names the forum account it identified.
 * The server only honours the embed cookie when it belongs to that account, and
 * a custom header cannot be sent cross-origin without a preflight nobody
 * answers, which keeps the SameSite=None cookie from being ridden.
 * Pure: safe anywhere.
 */
export const TAVERN_ACCOUNT_HEADER = 'x-tavern-account';

export const tavernAccountHeaders = (
  forumUserId: number | null
): Record<string, string> =>
  forumUserId ? { [TAVERN_ACCOUNT_HEADER]: String(forumUserId) } : {};
