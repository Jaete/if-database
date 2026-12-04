import { isStaffRole } from './sheetAccess';

// Quem edita o portal. Os "donos" (jaete e Nocturne por padrão) editam e são
// os únicos que gerenciam a lista de editores adicionais, que vive no banco.
// A comparação é exata (com maiúsculas) e o papel de staff é exigido dos donos
// (o nome acompanha renomeações do fórum).

export const PORTAL_DEFAULT_OWNERS: readonly string[] = ['jaete', 'Nocturne'];

type Session = { username: string; role?: string | null };

/**
 * Sem a variável: o padrão. Variável existente e vazia: ninguém é dono (nega
 * por padrão).
 */
export function portalOwnerNames(): string[] {
  const raw = process.env.PORTAL_OWNERS;
  if (raw === undefined) return [...PORTAL_DEFAULT_OWNERS];
  return raw
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean);
}

/** Use sempre com `getAuthorizedSession()` (papel relido do banco). */
export function isPortalOwner(session: Session | null | undefined): boolean {
  if (!session) return false;
  return (
    portalOwnerNames().includes(session.username) && isStaffRole(session.role)
  );
}

/** Dono, ou editor adicional já presente na lista do banco (`editorNames`). */
export function canEditPortalWith(
  session: Session | null | undefined,
  editorNames: readonly string[]
): boolean {
  if (!session) return false;
  return isPortalOwner(session) || editorNames.includes(session.username);
}

/** Lê a lista de editores do banco só se o usuário não for dono. */
export async function canEditPortal(
  session: Session | null | undefined
): Promise<boolean> {
  if (!session) return false;
  if (isPortalOwner(session)) return true;
  const { isPortalEditorName } = await import('../services/portal.service');
  return isPortalEditorName(session.username);
}
