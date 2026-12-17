// Forum user groups (Forumeiros). Pure: HTML parsing and the role decision for
// the narrator sync. The network read lives in services/forumAuth.service.ts.

import { isSyncableRole } from './roles';

/** Group ids on `/u{id}groups` look like `id="group-g5"`. */
export function parseForumGroupIds(html: string): number[] {
  const ids = new Set<number>();
  for (const match of html.matchAll(/\bid="group-g(\d+)"/g)) {
    ids.add(Number(match[1]));
  }
  return [...ids];
}

export function narratorGroupId(): number {
  const parsed = Number(process.env.FORUM_NARRATOR_GROUP_ID);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 3;
}

/**
 * Role after syncing with the forum groups. Only toggles viewer <-> narrator;
 * never touches admin/editor, local accounts (with password), unknown roles,
 * and keeps the current role when the groups could not be read (`null`).
 */
export function syncedRole(
  current: string,
  hasPassword: boolean,
  groups: number[] | null,
  narratorGroup: number = narratorGroupId()
): string {
  if (hasPassword || !isSyncableRole(current) || groups === null) {
    return current;
  }
  return groups.includes(narratorGroup) ? 'narrator' : 'viewer';
}

/** The page listed no group at all: error page or format change, not data. */
export function recognizedGroupIds(html: string): number[] | null {
  const ids = parseForumGroupIds(html);
  return ids.length > 0 ? ids : null;
}

export interface SyncAccount {
  _id: unknown;
  role: string;
  password?: string | null;
  forumUserId?: number | null;
}

export interface SyncDeps {
  readGroups: (forumUserId: number) => Promise<number[] | null>;
  /** Must filter by `_id` AND `role: expectedRole`; returns modified count. */
  updateRole: (
    id: unknown,
    expectedRole: string,
    next: string
  ) => Promise<number>;
}

/**
 * `verified`: the forum id was proven by nonce, so both directions are allowed.
 * `unverified`: the id came from a forgeable payload; it may only DEMOTE a
 * narrator, and only reading the id already stored on the account.
 */
export async function syncNarratorRoleWith(
  account: SyncAccount,
  mode: 'verified' | 'unverified',
  deps: SyncDeps
): Promise<string> {
  if (
    account.password ||
    !isSyncableRole(account.role) ||
    typeof account.forumUserId !== 'number'
  ) {
    return account.role;
  }
  if (mode === 'unverified' && account.role !== 'narrator') {
    return account.role;
  }
  const groups = await deps.readGroups(account.forumUserId);
  const next = syncedRole(account.role, false, groups);
  if (next === account.role) return account.role;
  if (mode === 'unverified' && next === 'narrator') return account.role;
  const modified = await deps.updateRole(account._id, account.role, next);
  // Someone else changed the role meanwhile (admin promotion, other request).
  return modified > 0 ? next : account.role;
}

/** Unverified forum identities may not take over these accounts. */
export function isLocalAccount(account: {
  role: string;
  password?: string | null;
}): boolean {
  return !!account.password || !isSyncableRole(account.role);
}
