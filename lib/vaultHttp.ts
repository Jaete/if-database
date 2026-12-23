import { NextResponse } from 'next/server';
import { BODY_LIMIT } from './accountVault';
import { isSameOrigin } from './embedRequest';
import { BodyTooLargeError, readLimitedText } from './readLimited';
import { UnknownVaultKeyError, vaultKeys } from './vaultCrypto';
import { VaultError } from '@/services/accountVault.service';

// Shared by the vault routes. None of them sends CORS headers, and no response
// or log line may carry a password or a ciphertext.

export function vaultJson(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

/** Refusals shared by every route: feature off, cross-origin write, errors. */
export async function vaultRoute(
  request: Request,
  run: () => Promise<NextResponse>
): Promise<NextResponse> {
  try {
    if (!vaultKeys().length) return vaultJson({ error: 'desativado' }, 503);
    if (request.method !== 'GET' && !isSameOrigin(request)) {
      return vaultJson({ error: 'origem_invalida' }, 403);
    }
    return await run();
  } catch (error) {
    if (error instanceof VaultError) {
      return vaultJson({ error: error.code }, error.status);
    }
    if (error instanceof UnknownVaultKeyError) {
      return vaultJson({ error: 'chave_indisponivel' }, 500);
    }
    // Name only: a message could echo part of the request body.
    console.error('Vault route error:', (error as Error)?.name);
    return vaultJson({ error: 'erro_interno' }, 500);
  }
}

/** JSON object whose every field is a string, within the size limit. */
export async function readFields(
  request: Request
): Promise<Record<string, string>> {
  let body: unknown;
  try {
    body = JSON.parse((await readLimitedText(request, BODY_LIMIT)) || '{}');
  } catch (error) {
    if (error instanceof BodyTooLargeError) {
      throw new VaultError('corpo_grande', 413);
    }
    throw new VaultError('corpo_invalido', 400);
  }
  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    !Object.values(body).every((v) => typeof v === 'string')
  ) {
    throw new VaultError('corpo_invalido', 400);
  }
  return body as Record<string, string>;
}

/** Throws `dados_invalidos` when a parser refused a field. */
export function required<T>(value: T | null): T {
  if (value === null) throw new VaultError('dados_invalidos', 400);
  return value;
}
