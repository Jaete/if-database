import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { APP_DEVICE_COOKIE } from '@/lib/accountVault';
import { revokeDevice } from '@/services/accountVault.service';
import { clearAppDevice } from '@/services/accountVaultAccess.service';
import { clearSessionCookie } from '@/services/auth.service';
import { PROOF_COOKIE, proofCookieOptions } from '@/services/forumAuth.service';

export async function POST() {
  try {
    const device = (await cookies()).get(APP_DEVICE_COOKIE)?.value;
    // A database hiccup must not keep the user signed in.
    await revokeDevice(device).catch((error: Error) =>
      console.error('Logout device revoke error:', error.name)
    );
    await clearSessionCookie();
    // Explicit logout also forgets the proof (shared computers).
    const response = NextResponse.json({ success: true });
    response.cookies.set(PROOF_COOKIE, '', {
      ...proofCookieOptions(),
      maxAge: 0,
    });
    return clearAppDevice(response);
  } catch (error) {
    console.error('Logout error:', error);
    return NextResponse.json(
      { error: 'Erro interno do servidor' },
      { status: 500 }
    );
  }
}
