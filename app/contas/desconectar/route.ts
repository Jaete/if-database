import { randomBytes } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { isToken, REVOKE_PATH } from '@/lib/accountVault';
import { isSameOrigin } from '@/lib/embedRequest';
import { readLimitedText } from '@/lib/readLimited';
import {
  revokeConfirmPage,
  switchNoticePage,
  switchPageHeaders,
} from '@/lib/vaultSwitchPage';
import { revokeByLink } from '@/services/accountVaultEmail.service';

// The "Não fui eu" link of the activity e-mails. No login, no device, no vault
// key, and nothing about the accounts is told. GET changes nothing (mail
// scanners open links); only the same-origin POST revokes.

export const dynamic = 'force-dynamic';

const INVALID =
  'Este link não vale mais: já foi usado ou passou dos 7 dias. Se ainda houver algo estranho, abra Contas e troque sua senha do fórum.';

const DONE =
  'Pronto. Todos os navegadores foram desconectados das suas contas. Agora troque sua senha no fórum. Para autorizar um navegador de novo, será preciso a senha e o código enviado por e-mail.';

function responder() {
  const nonce = randomBytes(16).toString('base64');
  const respond = (html: string, status = 200) =>
    new NextResponse(html, {
      status,
      headers: switchPageHeaders(nonce, "'self'"),
    });
  const notice = (message: string, status = 200) =>
    respond(
      switchNoticePage({ nonce, title: 'Contas do fórum', message, links: [] }),
      status
    );
  return { nonce, respond, notice };
}

export async function GET(request: NextRequest) {
  const { nonce, respond, notice } = responder();
  const token = request.nextUrl.searchParams.get('t');
  if (!isToken(token)) return notice(INVALID, 400);
  return respond(revokeConfirmPage({ nonce, action: REVOKE_PATH, token }));
}

export async function POST(request: NextRequest) {
  const { notice } = responder();
  if (!isSameOrigin(request)) return notice('Pedido recusado.', 403);
  try {
    const body = new URLSearchParams(await readLimitedText(request, 1024));
    const done = await revokeByLink(body.get('t') ?? '');
    return done ? notice(DONE) : notice(INVALID, 400);
  } catch (error) {
    console.error('Vault revoke error:', (error as Error)?.name);
    return notice('Não foi possível desconectar agora. Tente de novo.', 500);
  }
}
