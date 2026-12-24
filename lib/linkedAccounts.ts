// What the admin screen of linked forum accounts receives. Client safe: it
// lists every field that may leave the server.

export interface ILinkedAccount {
  forumUserId: number;
  username: string;
  profileUrl: string;
  avatarUrl: string | null;
  /** App role, when this forum account has an app user. */
  role: string | null;
  hasPassword: boolean;
  lastUsedAt: string | null;
}

/** The group id stays on the server: it is what binds the saved secrets. */
export interface ILinkedGroup {
  accounts: ILinkedAccount[];
}

const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

/** Whole groups that have an account whose name contains `query`. */
export function filterGroups(groups: ILinkedGroup[], query: string) {
  const wanted = fold(query);
  if (!wanted) return groups;
  return groups.filter((group) =>
    group.accounts.some((account) => fold(account.username).includes(wanted))
  );
}
