import { randomBytes } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  CONFIRM_PATH,
  forumReturnPath,
  isTopLevelNavigation,
  isToken,
} from '@/lib/accountVault';
import { UnknownVaultKeyError, vaultKeys } from '@/lib/vaultCrypto';
import {
  switchFormPage,
  switchNoticePage,
  switchPageHeaders,
} from '@/lib/vaultSwitchPage';
import { redeemSwitch, VaultError } from '@/services/accountVault.service';
import { appDevice, FORUM_BASE } from '@/services/accountVaultAccess.service';
import { COOKIE_NAME, sessionCookieOptions } from '@/services/auth.service';
import { PROOF_COOKIE, proofCookieOptions } from '@/services/forumAuth.service';

export const dynamic = 'force-dynamic';

const MESSAGES: Record<string, string> = {
  token_invalido: 'Este pedido de troca expirou. Peça a troca de novo.',
  muitas_tentativas:
    'Muitas tentativas com esta conta. Espere 10 minutos e tente de novo.',
  dispositivo_nao_autorizado:
    'A troca não foi feita: este navegador ainda não está autorizado. Autorize em Contas e peça a troca de novo.',
  conta_bloqueada:
    'A troca não foi feita: a senha desta conta ainda não foi digitada neste navegador. Desbloqueie em Contas e peça a troca de novo.',
  desativado: 'A troca de contas está desativada no momento.',
  erro_interno: 'Não foi possível trocar de conta agora.',
};

export async function GET(request: NextRequest) {
  const forumOrigin = new URL(FORUM_BASE).origin;
  const nonce = randomBytes(16).toString('base64');
  const respond = (html: string, status = 200) =>
    new NextResponse(html, {
      status,
      headers: switchPageHeaders(nonce, forumOrigin),
    });
  const refuse = (code: string, status: number) =>
    respond(
      switchNoticePage({
        nonce,
        message: MESSAGES[code] ?? MESSAGES.erro_interno,
        links: [
          { href: `${forumOrigin}/forum`, label: 'Voltar ao fórum' },
          ...(code === 'dispositivo_nao_autorizado'
            ? [{ href: '/contas', label: 'Autorizar este navegador' }]
            : []),
          ...(code === 'conta_bloqueada'
            ? [{ href: '/contas', label: 'Desbloquear em Contas' }]
            : []),
        ],
      }),
      status
    );

  // Nothing is read or consumed unless a person is really navigating here.
  if (!isTopLevelNavigation(request.headers)) {
    return refuse('erro_interno', 400);
  }

  try {
    if (!vaultKeys().length) return refuse('desativado', 503);
    const token = request.nextUrl.searchParams.get('t');
    if (!isToken(token)) return refuse('token_invalido', 400);
    const device = await appDevice(request);
    if (!device) return refuse('dispositivo_nao_autorizado', 403);

    const credentials = await redeemSwitch(token, device);
    const response = respond(
      switchFormPage({
        nonce,
        forumOrigin,
        username: credentials.username,
        password: credentials.password,
        redirect:
          credentials.kind === 'pending'
            ? `/h4-sso?ifdb_sso=1&path=${encodeURIComponent(CONFIRM_PATH)}`
            : forumReturnPath(request.nextUrl.searchParams.get('voltar')),
      })
    );
    // The app must not stay signed in as the account being left.
    response.cookies.set(COOKIE_NAME, '', {
      ...sessionCookieOptions(),
      maxAge: 0,
    });
    response.cookies.set(PROOF_COOKIE, '', {
      ...proofCookieOptions(),
      maxAge: 0,
    });
    return response;
  } catch (error) {
    if (error instanceof VaultError) return refuse(error.code, error.status);
    if (!(error instanceof UnknownVaultKeyError)) {
      console.error('Vault switch error:', (error as Error)?.name);
    }
    return refuse('erro_interno', 500);
  }
}
