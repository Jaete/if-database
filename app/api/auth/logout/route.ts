import { NextResponse } from 'next/server';
import { clearSessionCookie } from '@/services/auth.service';
import { PROOF_COOKIE, proofCookieOptions } from '@/services/forumAuth.service';

export async function POST() {
  try {
    await clearSessionCookie();
    // Explicit logout also forgets the proof (shared computers).
    const response = NextResponse.json({ success: true });
    response.cookies.set(PROOF_COOKIE, '', {
      ...proofCookieOptions(),
      maxAge: 0,
    });
    return response;
  } catch (error) {
    console.error('Logout error:', error);
    return NextResponse.json(
      { error: 'Erro interno do servidor' },
      { status: 500 }
    );
  }
}
