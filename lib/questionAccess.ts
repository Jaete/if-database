import { isStaffRole } from './sheetAccess';

// Quem usa a página e a API de dúvidas. A allowlist é por nome (comparação
// exata, com maiúsculas); como o nome acompanha renomeações do fórum, o papel
// de staff também é exigido.

export const QUESTIONS_DEFAULT_USERS: readonly string[] = ['jaete', 'Nocturne'];

/**
 * Sem a variável: o padrão. Variável existente e vazia: ninguém entra (nega
 * por padrão).
 */
export function allowedQuestionUsers(): string[] {
  const raw = process.env.QUESTIONS_ALLOWED_USERS;
  if (raw === undefined) return [...QUESTIONS_DEFAULT_USERS];
  return raw
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean);
}

/** Use sempre com `getAuthorizedSession()` (papel relido do banco). */
export function canUseQuestions(
  session: { username: string; role?: string | null } | null | undefined
): boolean {
  if (!session) return false;
  return (
    allowedQuestionUsers().includes(session.username) &&
    isStaffRole(session.role)
  );
}
