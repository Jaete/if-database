// The minimal HTML of /contas/trocar (outside the React layout). It is the ONLY
// place a stored password leaves the server, and the single switch point: a
// future "log out of the forum first" step belongs in this page.

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function switchPageHeaders(nonce: string, forumOrigin: string) {
  return {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Security-Policy': [
      "default-src 'none'",
      `script-src 'nonce-${nonce}'`,
      `style-src 'nonce-${nonce}'`,
      `form-action ${forumOrigin}`,
      "frame-ancestors 'none'",
      "base-uri 'none'",
    ].join('; '),
    'Cross-Origin-Opener-Policy': 'same-origin',
    // Sends the origin only, so the single-use token never leaves in a Referer.
    'Referrer-Policy': 'strict-origin',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
  };
}

function page(nonce: string, body: string, title = 'Trocar de conta'): string {
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark light">
<meta name="robots" content="noindex">
<title>${escapeHtml(title)}</title>
<style nonce="${nonce}">body{font-family:system-ui,sans-serif;text-align:center;padding:3rem 1rem}button,a{font:inherit;min-height:44px;padding:.6rem 1.2rem;display:inline-block}</style>
</head>
<body>
${body}
</body>
</html>`;
}

export function switchFormPage(input: {
  nonce: string;
  forumOrigin: string;
  username: string;
  password: string;
  redirect: string;
}): string {
  const hidden = (name: string, value: string) =>
    `<input type="hidden" name="${name}" value="${escapeHtml(value)}">`;
  return page(
    input.nonce,
    `<p>Entrando como <strong>${escapeHtml(input.username)}</strong>…</p>
<form id="switch" method="post" action="${escapeHtml(`${input.forumOrigin}/login`)}" accept-charset="utf-8">
${hidden('username', input.username)}
${hidden('password', input.password)}
${hidden('redirect', input.redirect)}
${hidden('query', '')}
${hidden('autologin', 'on')}
${hidden('login', '1')}
<button type="submit">Entrar no fórum</button>
</form>
<script nonce="${input.nonce}">HTMLFormElement.prototype.submit.call(document.getElementById('switch'));</script>`
  );
}

/** A dead end with no form: nothing is sent to the forum from here. */
export function switchNoticePage(input: {
  nonce: string;
  title?: string;
  message: string;
  links: { href: string; label: string }[];
}): string {
  const links = input.links
    .map((l) => `<a href="${escapeHtml(l.href)}">${escapeHtml(l.label)}</a>`)
    .join(' ');
  return page(
    input.nonce,
    `<p>${escapeHtml(input.message)}</p>\n<p>${links}</p>`,
    input.title
  );
}

/** The only thing opening a notice link does: ask before disconnecting. */
export function revokeConfirmPage(input: {
  nonce: string;
  action: string;
  token: string;
}): string {
  return page(
    input.nonce,
    `<p>Desconectar todos os navegadores das suas contas do fórum?</p>
<p>As senhas salvas continuam, mas cada navegador terá de ser autorizado de novo.</p>
<form method="post" action="${escapeHtml(input.action)}">
<input type="hidden" name="t" value="${escapeHtml(input.token)}">
<button type="submit">Desconectar todos os navegadores</button>
</form>`,
    'Contas do fórum'
  );
}
