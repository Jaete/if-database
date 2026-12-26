// Client side helpers of the multi-account screens (pure but for `fetch`).

export interface IScreenAccount {
  forumUserId: number;
  username: string;
  avatarUrl: string | null;
  /** This browser must type its password before switching to it. */
  locked: boolean;
}

export const PASSWORD_NOTICE =
  'Sua senha do fórum fica guardada cifrada, mas o servidor consegue decifrá-la para fazer a troca. Se o servidor for invadido, ela pode vazar. Use uma senha que não seja usada em nenhum outro lugar. Você pode apagá-la quando quiser. Os administradores do fórum podem ver quais contas são suas.';

const MESSAGES: Record<string, string> = {
  sem_prova: 'Confirme sua conta do fórum de novo.',
  sem_sessao: 'Não foi possível identificar sua conta. Abra o menu de novo.',
  dispositivo_nao_autorizado: 'Este navegador ainda não está autorizado.',
  conta_ja_vinculada: 'Esta conta já está em um grupo.',
  ja_no_grupo: 'Esta conta já está na sua lista.',
  limite_de_contas: 'Você chegou ao limite de 5 contas.',
  senha_incorreta: 'Senha incorreta.',
  muitas_tentativas: 'Muitas tentativas. Espere um pouco e tente de novo.',
  sem_grupo: 'Esta conta não tem contas salvas.',
  sem_pendencia: 'O pedido expirou. Comece de novo em Contas.',
  nome_diferente: 'A conta confirmada não é a que você digitou.',
  em_outro_grupo: 'Esta conta está em outro grupo.',
  conta_nao_encontrada: 'Essa conta não está mais na lista.',
  conta_bloqueada: 'Desbloqueie esta conta em Gerenciar contas.',
  conta_sem_acesso:
    'Esta conta ainda não entrou no app. Entre uma vez pelo fórum.',
  conta_nao_confirmada:
    'A senha desta conta foi trocada por outra conta. Entre nela pelo fórum e atualize a senha.',
  dados_invalidos: 'Confira o que foi digitado.',
  forum_indisponivel: 'O fórum não respondeu. Tente de novo.',
  chave_indisponivel:
    'O servidor não consegue ler uma senha salva. Avise a staff.',
  desativado: 'A troca de contas está desativada no momento.',
  email_pendente: 'Confirme um e-mail em Contas antes de continuar.',
  email_indisponivel:
    'O envio de e-mails não está configurado no servidor. Avise a staff.',
  email_falhou: 'Não foi possível enviar o e-mail. Tente de novo.',
  codigo_incorreto: 'Código incorreto.',
  codigo_expirado: 'O código não vale mais. Peça outro.',
  aguarde_reenvio: 'Espere um minuto antes de pedir outro código.',
  mesmo_email: 'Este já é o e-mail das suas contas.',
};

/** A code was e-mailed: what the screen needs to ask for it. */
export interface ICodeSent {
  challenge: string;
  /** Masked. */
  email: string;
  /** Masked old address of an e-mail change, which got a code too. */
  current?: string | null;
}

export const vaultMessage = (code: string) =>
  MESSAGES[code] ?? 'Não foi possível concluir. Tente de novo.';

export interface IVaultResult<T> {
  ok: boolean;
  status: number;
  /** Error code of the server, or `rede` when nothing was answered. */
  error: string;
  data: T | null;
}

export async function vaultFetch<T = unknown>(
  url: string,
  method = 'GET',
  body?: Record<string, string>
): Promise<IVaultResult<T>> {
  try {
    const response = await fetch(url, {
      method,
      credentials: 'include',
      cache: 'no-store',
      ...(body
        ? {
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          }
        : {}),
    });
    const data = await response.json().catch(() => null);
    return {
      ok: response.ok,
      status: response.status,
      error: response.ok ? '' : String(data?.error ?? 'erro_interno'),
      data: response.ok ? (data as T) : null,
    };
  } catch {
    return { ok: false, status: 0, error: 'rede', data: null };
  }
}

/** The forum page that proves who is logged in and comes back to `path`. */
export const forumProofUrl = (forumOrigin: string, path: string) =>
  `${forumOrigin}/h4-sso?ifdb_sso=1&path=${encodeURIComponent(path)}`;

const PROOF_KEY = 'ifdb_contas_prova';
/** A second automatic attempt inside this window would be a redirect loop. */
const PROOF_RETRY_MS = 2 * 60_000;

/**
 * Sends the tab to the forum proof on its own, once. False when it was just
 * tried (or storage is off): the screen then explains and offers a button.
 */
export function startForumProof(forumOrigin: string, path: string): boolean {
  if (new URLSearchParams(window.location.search).has('sso_error')) {
    return false;
  }
  try {
    const key = `${PROOF_KEY}:${path}`;
    const last = Number(window.sessionStorage.getItem(key));
    if (Date.now() - last < PROOF_RETRY_MS) return false;
    window.sessionStorage.setItem(key, String(Date.now()));
  } catch {
    return false;
  }
  window.location.assign(forumProofUrl(forumOrigin, path));
  return true;
}

export function endForumProof(path: string) {
  try {
    window.sessionStorage.removeItem(`${PROOF_KEY}:${path}`);
  } catch {
    // Nothing was recorded either.
  }
}
