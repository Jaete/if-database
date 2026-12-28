// Single source of truth for role-based decisions. Pure (no database), safe to
// import from client components. Never compare `role` against a literal
// elsewhere: add a capability here instead.

export const ROLES = ['admin', 'editor', 'narrator', 'viewer'] as const;

export type Role = (typeof ROLES)[number];

type MaybeRole = string | null | undefined;

const has = (role: MaybeRole, allowed: readonly Role[]): boolean =>
  !!role && (allowed as readonly string[]).includes(role);

/** Known role, or null. Unknown roles have no power. */
export const parseRole = (role: MaybeRole): Role | null =>
  has(role, ROLES) ? (role as Role) : null;

/** Staff: admin and editor. A narrator is NOT staff. */
export const isStaff = (role: MaybeRole): boolean =>
  has(role, ['admin', 'editor']);

/** Creates/edits/deletes catalog entries (items, creatures, imports...). */
export const canEditCatalog = (role: MaybeRole): boolean => isStaff(role);

/** Moderates other people's character sheets. */
export const canModerateSheets = (role: MaybeRole): boolean => isStaff(role);

/** Runs adventures. */
export const canNarrate = (role: MaybeRole): boolean =>
  has(role, ['admin', 'narrator']);

/** Manages every adventure from the app (list, create, edit, delete): admin only. */
export const canManageAdventures = (role: MaybeRole): boolean =>
  has(role, ['admin']);

/** Sees which forum accounts are linked to each other: admin only. */
export const canSeeLinkedAccounts = (role: MaybeRole): boolean =>
  has(role, ['admin']);

/** Creates, grants and removes medals. An editor does NOT. */
export const canManageMedals = (role: MaybeRole): boolean =>
  has(role, ['admin', 'narrator']);

/** Roles the forum group sync may switch between (never admin/editor). */
export const isSyncableRole = (
  role: MaybeRole
): role is 'viewer' | 'narrator' => has(role, ['viewer', 'narrator']);

const ROLE_LABELS: Record<Role, string> = {
  admin: 'Administrador',
  editor: 'Editor',
  narrator: 'Narrador',
  viewer: 'Membro',
};

/** pt-BR label for display; unknown roles are shown as-is. */
export const roleLabel = (role: MaybeRole): string =>
  parseRole(role) ? ROLE_LABELS[role as Role] : (role ?? '');
