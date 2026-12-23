import { REVOKE_PATH } from './accountVault';

// E-mails of the multi-account vault, sent through Brevo's HTTP API (the host
// blocks SMTP). Server only. Nothing here logs an address or, in production, a
// code or a link.

const ENDPOINT = 'https://api.brevo.com/v3/smtp/email';
const TIMEOUT_MS = 10_000;

type Env = Record<string, string | undefined>;

export class MailError extends Error {
  constructor(public reason: 'unconfigured' | 'failed') {
    super(reason);
    this.name = 'MailError';
  }
}

function mailConfig(env: Env) {
  const apiKey = env.BREVO_API_KEY?.trim();
  const email = env.MAIL_FROM?.trim();
  const name = env.MAIL_FROM_NAME?.trim() || 'IF Database';
  return apiKey && email ? { apiKey, sender: { email, name } } : null;
}

/** False only where a message could not go anywhere. */
export const canSendMail = (env: Env = process.env) =>
  !!mailConfig(env) || env.NODE_ENV !== 'production';

export async function sendMail(message: {
  to: string;
  subject: string;
  text: string;
}) {
  const config = mailConfig(process.env);
  if (!config) {
    if (process.env.NODE_ENV === 'production') {
      throw new MailError('unconfigured');
    }
    // Development without a key: the console stands in for the mailbox.
    console.info(`[mail dev] ${message.subject}\n${message.text}`);
    return;
  }
  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      'api-key': config.apiKey,
    },
    body: JSON.stringify({
      sender: config.sender,
      to: [{ email: message.to }],
      subject: message.subject,
      textContent: message.text,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch(() => null);
  if (!response?.ok) {
    // Status only: the body may echo the address.
    console.error('Mail send failed:', response?.status ?? 'network');
    throw new MailError('failed');
  }
}

export type TCodeUse = 'signup' | 'email' | 'current' | 'authorise';

const CODE_USES: Record<TCodeUse, string> = {
  signup: 'confirmar este e-mail nas suas contas do fórum',
  email: 'confirmar este como o novo e-mail das suas contas do fórum',
  current: 'trocar o e-mail das suas contas do fórum',
  authorise: 'autorizar um novo navegador nas suas contas do fórum',
};

export const codeMail = (to: string, use: TCodeUse, code: string) => ({
  to,
  subject: 'Seu código de confirmação',
  text: `Código para ${CODE_USES[use]}: ${code}

Vale por 10 minutos e só pode ser usado uma vez. Não passe a ninguém.
Se não foi você que pediu, ignore este e-mail.`,
});

export type TNotice =
  | 'browser'
  | 'passwordSaved'
  | 'passwordChanged'
  | 'accountAdded'
  | 'accountRemoved'
  | 'allDeleted'
  | 'emailChanged';

const NOTICES: Record<TNotice, string> = {
  browser: 'Um novo navegador foi autorizado.',
  passwordSaved: 'Uma senha do fórum foi salva.',
  passwordChanged: 'Uma senha salva foi alterada.',
  accountAdded: 'Uma conta foi adicionada.',
  accountRemoved: 'Uma conta foi removida.',
  allDeleted: 'Todas as senhas salvas foram apagadas.',
  emailChanged:
    'O e-mail das suas contas foi trocado. Este endereço deixa de receber avisos.',
};

/** The app's public origin, from configuration only (never from a request). */
export function publicAppUrl(env: Env = process.env): string | null {
  const fallback = env.NODE_ENV === 'production' ? '' : 'http://localhost:3000';
  try {
    const url = new URL(env.APP_PUBLIC_URL?.trim() || fallback);
    const local = ['localhost', '127.0.0.1'].includes(url.hostname);
    return url.protocol === 'https:' || local ? url.origin : null;
  } catch {
    return null;
  }
}

export function noticeMail(input: {
  to: string;
  what: TNotice;
  when: Date;
  device: string;
  token: string;
}) {
  const when = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(input.when);
  const base = publicAppUrl();
  const action = base
    ? `Não fui eu — desconectar todos os navegadores (vale por 7 dias):
${base}${REVOKE_PATH}?t=${input.token}`
    : 'Se não foi você, abra Contas no IF Database e troque sua senha do fórum.';
  return {
    to: input.to,
    subject: 'Atividade nas suas contas do fórum',
    text: `${NOTICES[input.what]}

Quando: ${when} (horário de Brasília)
Onde: ${input.device}

Se foi você, não precisa fazer nada.

${action}`,
  };
}
