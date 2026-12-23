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
  html: string;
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
      htmlContent: message.html,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch(() => null);
  if (!response?.ok) {
    // Status only: the body may echo the address.
    console.error('Mail send failed:', response?.status ?? 'network');
    throw new MailError('failed');
  }
}

// Mail clients ignore stylesheets and theme tokens: tables and inline styles,
// with the light "pergaminho" palette of the forum SSO page.
const SERIF = "Cinzel, Georgia, 'Times New Roman', serif";
const SANS = "'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const paragraph = (content: string, extra = '') =>
  `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#292a25;${extra}">${content}</p>`;

const muted = (content: string) =>
  paragraph(content, 'font-size:13px;color:#514d42;margin:0;');

/** `body` is trusted markup: escape every variable before putting it there. */
const layout = (title: string, preview: string, body: string) =>
  `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
</head>
<body style="margin:0;padding:0;background-color:#efe3cd;">
<div style="display:none;max-height:0;overflow:hidden;">${preview}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#efe3cd;">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background-color:#f8efde;border:1px solid #cfc1a8;border-radius:12px;font-family:${SANS};">
<tr><td style="padding:24px 32px;text-align:center;border-bottom:1px solid #cfc1a8;font-family:${SERIF};font-size:13px;letter-spacing:3px;text-transform:uppercase;color:#794333;">Isekai Fantasy</td></tr>
<tr><td style="padding:32px;">
<h1 style="margin:0 0 20px;font-family:${SERIF};font-size:22px;line-height:1.3;color:#794333;">${title}</h1>
${body}
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;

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
  html: layout(
    'Seu código',
    'Vale por 10 minutos.',
    paragraph(`Use este código para ${CODE_USES[use]}:`) +
      `<div style="margin:0 0 20px;padding:18px;text-align:center;background-color:#efe3cd;border:1px solid #cfc1a8;border-radius:8px;font-family:Consolas,'Courier New',monospace;font-size:34px;font-weight:bold;letter-spacing:10px;color:#292a25;">${escapeHtml(code)}</div>` +
      paragraph(
        'Vale por <strong>10 minutos</strong> e só pode ser usado uma vez. Não passe a ninguém.'
      ) +
      muted('Se não foi você que pediu, ignore este e-mail.')
  ),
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
  const link = base ? `${base}${REVOKE_PATH}?t=${input.token}` : null;
  const fallback =
    'Se não foi você, abra Contas no IF Database e troque sua senha do fórum.';
  const action = link
    ? `Não fui eu — desconectar todos os navegadores (vale por 7 dias):
${link}`
    : fallback;
  const actionHtml = link
    ? paragraph('Se foi você, não precisa fazer nada.') +
      `<p style="margin:24px 0 12px;text-align:center;"><a href="${escapeHtml(link)}" style="display:inline-block;padding:14px 24px;background-color:#794333;border-radius:8px;font-size:15px;font-weight:bold;color:#f8efde;text-decoration:none;">Não fui eu — desconectar tudo</a></p>` +
      muted('Desconecta todos os navegadores. O link vale por 7 dias.')
    : paragraph('Se foi você, não precisa fazer nada.') + muted(fallback);
  return {
    to: input.to,
    subject: 'Atividade nas suas contas do fórum',
    text: `${NOTICES[input.what]}

Quando: ${when} (horário de Brasília)
Onde: ${input.device}

Se foi você, não precisa fazer nada.

${action}`,
    html: layout(
      'Atividade nas suas contas',
      NOTICES[input.what],
      paragraph(`<strong>${NOTICES[input.what]}</strong>`) +
        paragraph(
          `Quando: ${escapeHtml(when)} (horário de Brasília)<br>Onde: ${escapeHtml(input.device)}`
        ) +
        actionHtml
    ),
  };
}
