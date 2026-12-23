import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  hkdfSync,
  randomBytes,
} from 'crypto';

/**
 * AES-256-GCM for the stored forum passwords. The key is FORUM_VAULT_KEY (32
 * bytes, base64), with an optional FORUM_VAULT_KEY_PREVIOUS that only decrypts.
 * There is deliberately no fallback: without a valid key the feature is off.
 */

export interface ISealedSecret {
  kid: string;
  iv: string;
  tag: string;
  data: string;
}

/** The record was sealed with a key this server does not hold. */
export class UnknownVaultKeyError extends Error {
  constructor() {
    super('Unknown vault key');
    this.name = 'UnknownVaultKeyError';
  }
}

interface IVaultKey {
  kid: string;
  key: Buffer;
}

type Env = Record<string, string | undefined>;

function parseKey(raw: string | undefined): IVaultKey | null {
  if (!raw) return null;
  const key = Buffer.from(raw, 'base64');
  if (key.length !== 32) return null;
  const kid = createHash('sha256').update(key).digest('hex').slice(0, 12);
  return { kid, key };
}

/** Current key first; empty when the feature is disabled. */
export function vaultKeys(env: Env = process.env): IVaultKey[] {
  const current = parseKey(env.FORUM_VAULT_KEY);
  if (!current) return [];
  const previous = parseKey(env.FORUM_VAULT_KEY_PREVIOUS);
  return previous ? [current, previous] : [current];
}

/**
 * Keyed hashes of the device cookies, switch tokens and device records, so that
 * write access to the database is not enough to forge one. The HMAC key is
 * derived from the vault key, apart from its encryption use. One per configured
 * key, current first: store the first, accept any (a rotation keeps browsers
 * authorised). After a leak, do not keep the key as FORUM_VAULT_KEY_PREVIOUS.
 */
export function vaultMacs(message: string, env: Env = process.env): string[] {
  const keys = vaultKeys(env);
  if (!keys.length) throw new UnknownVaultKeyError();
  return keys.map(({ key }) => {
    const derived = hkdfSync('sha256', key, '', 'ifdb-vault-token-v1', 32);
    return createHmac('sha256', Buffer.from(derived))
      .update(message)
      .digest('hex');
  });
}

/** Binds a sealed password to the record it belongs to. */
export function vaultAad(
  groupId: string,
  forumUserId: number | 'pending' | 'email'
) {
  return `v1|${groupId}|${forumUserId}`;
}

export function sealSecret(
  plain: string,
  aad: string,
  env: Env = process.env
): ISealedSecret {
  const [current] = vaultKeys(env);
  if (!current) throw new UnknownVaultKeyError();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', current.key, iv);
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return {
    kid: current.kid,
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: data.toString('base64'),
  };
}

export function openSecret(
  sealed: ISealedSecret,
  aad: string,
  env: Env = process.env
): string {
  const entry = vaultKeys(env).find((k) => k.kid === sealed.kid);
  if (!entry) throw new UnknownVaultKeyError();
  const tag = Buffer.from(sealed.tag, 'base64');
  // GCM would accept a truncated tag, which is far easier to forge.
  if (tag.length !== 16) throw new Error('Invalid auth tag');
  const decipher = createDecipheriv(
    'aes-256-gcm',
    entry.key,
    Buffer.from(sealed.iv, 'base64')
  );
  decipher.setAAD(Buffer.from(aad, 'utf8'));
  decipher.setAuthTag(tag);
  return Buffer.concat([
    decipher.update(Buffer.from(sealed.data, 'base64')),
    decipher.final(),
  ]).toString('utf8');
}
