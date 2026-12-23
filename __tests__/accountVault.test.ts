/**
 * Regras puras e de segurança do cofre de contas (cifra, validação, página de
 * troca). Roda com `npm run test:vault`; não toca no banco.
 */
import assert from 'node:assert/strict';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import {
  forumReturnPath,
  isToken,
  isTopLevelNavigation,
  newToken,
  parseForumUserId,
  parsePassword,
  parseUsername,
  sameForumName,
  samePassword,
} from '../lib/accountVault';
import {
  openSecret,
  sealSecret,
  UnknownVaultKeyError,
  vaultAad,
  vaultKeys,
  vaultMacs,
} from '../lib/vaultCrypto';
import {
  escapeHtml,
  switchFormPage,
  switchNoticePage,
  switchPageHeaders,
} from '../lib/vaultSwitchPage';

let failed = 0;
const test = (name: string, fn: () => void) => {
  try {
    fn();
    console.log(`  ok  ${name}`);
  } catch (e) {
    failed += 1;
    console.error(`FAIL  ${name}\n`, e);
  }
};

const key = () => randomBytes(32).toString('base64');
const env = { FORUM_VAULT_KEY: key() };
const aad = vaultAad('grupo', 7);

test('cifra: ida e volta, com IV de 12 bytes novo a cada escrita', () => {
  const a = sealSecret('s3nha çãõ "<&>', aad, env);
  const b = sealSecret('s3nha çãõ "<&>', aad, env);
  assert.equal(openSecret(a, aad, env), 's3nha çãõ "<&>');
  assert.equal(Buffer.from(a.iv, 'base64').length, 12);
  assert.notEqual(a.iv, b.iv);
  assert.notEqual(a.data, b.data);
});

test('cifra: AAD de outro grupo ou conta não abre', () => {
  const sealed = sealSecret('x1', aad, env);
  assert.throws(() => openSecret(sealed, vaultAad('outro', 7), env));
  assert.throws(() => openSecret(sealed, vaultAad('grupo', 8), env));
  assert.equal(aad, 'v1|grupo|7');
});

test('cifra: dado ou tag adulterados não abrem', () => {
  const sealed = sealSecret('x1', aad, env);
  const flip = (value: string) => {
    const bytes = Buffer.from(value, 'base64');
    bytes[0] ^= 1;
    return bytes.toString('base64');
  };
  assert.throws(() =>
    openSecret({ ...sealed, data: flip(sealed.data) }, aad, env)
  );
  assert.throws(() =>
    openSecret({ ...sealed, tag: flip(sealed.tag) }, aad, env)
  );
  const short = Buffer.from(sealed.tag, 'base64').subarray(0, 4);
  assert.throws(() =>
    openSecret({ ...sealed, tag: short.toString('base64') }, aad, env)
  );
});

test('chave: sem chave válida não há recurso nem fallback', () => {
  for (const bad of [{}, { FORUM_VAULT_KEY: 'curta' }]) {
    assert.equal(vaultKeys(bad).length, 0);
    assert.throws(() => sealSecret('x', aad, bad), UnknownVaultKeyError);
  }
  assert.equal(vaultKeys({ FORUM_VAULT_KEY_PREVIOUS: key() }).length, 0);
});

test('chave: a anterior só decifra; desconhecida dá erro', () => {
  const sealed = sealSecret('x', aad, env);
  const rotated = {
    FORUM_VAULT_KEY: key(),
    FORUM_VAULT_KEY_PREVIOUS: env.FORUM_VAULT_KEY,
  };
  assert.equal(openSecret(sealed, aad, rotated), 'x');
  assert.notEqual(sealSecret('x', aad, rotated).kid, sealed.kid);
  assert.throws(
    () => openSecret(sealed, aad, { FORUM_VAULT_KEY: key() }),
    UnknownVaultKeyError
  );
});

test('hashes: HMAC com chave derivada, um por chave configurada', () => {
  const [mac] = vaultMacs('device|x', env);
  assert.equal(vaultMacs('device|x', env)[0], mac);
  assert.notEqual(mac, createHash('sha256').update('device|x').digest('hex'));
  // Not the encryption key used directly.
  const raw = Buffer.from(env.FORUM_VAULT_KEY, 'base64');
  assert.notEqual(
    mac,
    createHmac('sha256', raw).update('device|x').digest('hex')
  );
  const rotated = {
    FORUM_VAULT_KEY: key(),
    FORUM_VAULT_KEY_PREVIOUS: env.FORUM_VAULT_KEY,
  };
  assert.equal(vaultMacs('device|x', rotated)[1], mac);
  assert.throws(() => vaultMacs('x', {}), UnknownVaultKeyError);
});

test('campos: só strings dentro dos limites; a senha não é aparada', () => {
  assert.equal(parsePassword(' a b '), ' a b ');
  for (const bad of ['', 'a\n', 'x'.repeat(129), 5, null, { $ne: '' }]) {
    assert.equal(parsePassword(bad), null);
  }
  assert.equal(parseUsername('  Nocturne '), 'Nocturne');
  for (const bad of ['   ', 'x'.repeat(65), 'a\tb', ['a']]) {
    assert.equal(parseUsername(bad), null);
  }
  assert.equal(parseForumUserId('42'), 42);
  for (const bad of ['0', '-1', '1.5', '1e3', 42, undefined]) {
    assert.equal(parseForumUserId(bad), null);
  }
});

test('nomes e senhas', () => {
  assert.ok(sameForumName(' Jaete ', 'jaete'));
  assert.ok(sameForumName('José', 'Jose\u0301'));
  assert.ok(!sameForumName('Jaete', 'Jaete2'));
  assert.ok(samePassword('abc', 'abc'));
  assert.ok(!samePassword('abc', 'abd'));
});

test('token: 256 bits', () => {
  assert.ok(isToken(newToken()));
  assert.ok(!isToken('abc'));
  assert.ok(!isToken({ $ne: null }));
});

test('voltar: só caminhos do fórum, nunca /login', () => {
  assert.equal(forumReturnPath('/t12-topico#p3'), '/t12-topico#p3');
  assert.equal(forumReturnPath('/'), '/');
  for (const bad of [null, '//evil.com', 'https://evil.com', '/\\evil']) {
    assert.equal(forumReturnPath(bad), '/forum');
  }
  assert.equal(forumReturnPath('/login?redirect=%2F'), '/forum');
});

test('navegação: só documento no topo, nunca prefetch', () => {
  const nav = (extra: Record<string, string> = {}) =>
    new Headers({
      'sec-fetch-mode': 'navigate',
      'sec-fetch-dest': 'document',
      ...extra,
    });
  assert.ok(isTopLevelNavigation(nav()));
  assert.ok(!isTopLevelNavigation(new Headers()));
  assert.ok(!isTopLevelNavigation(nav({ 'sec-fetch-dest': 'iframe' })));
  assert.ok(!isTopLevelNavigation(nav({ 'sec-fetch-mode': 'cors' })));
  assert.ok(!isTopLevelNavigation(nav({ 'sec-purpose': 'prefetch' })));
  assert.ok(!isTopLevelNavigation(nav({ purpose: 'prefetch' })));
});

test('página de troca: escapa nome e senha e envia só ao fórum', () => {
  const evil = `"><script>alert('x')</script>&`;
  const html = switchFormPage({
    nonce: 'n1',
    forumOrigin: 'https://forum.example',
    username: evil,
    password: evil,
    redirect: '/forum',
  });
  assert.ok(!html.includes(evil));
  assert.ok(html.includes(`value="${escapeHtml(evil)}"`));
  assert.equal(html.match(/<script/g)?.length, 1);
  assert.ok(html.includes('action="https://forum.example/login"'));
  for (const field of ['redirect', 'query', 'autologin', 'login']) {
    assert.ok(html.includes(`name="${field}"`));
  }
});

test('página sem token válido: nenhum formulário', () => {
  const html = switchNoticePage({ nonce: 'n', message: 'x', links: [] });
  assert.ok(!/<form|<input|<script/.test(html));
});

test('cabeçalhos da página de troca', () => {
  const headers = switchPageHeaders('n1', 'https://forum.example');
  const csp = headers['Content-Security-Policy'];
  for (const part of [
    "default-src 'none'",
    "script-src 'nonce-n1'",
    'form-action https://forum.example',
    "frame-ancestors 'none'",
    "base-uri 'none'",
  ]) {
    assert.ok(csp.includes(part), part);
  }
  assert.equal(headers['Cross-Origin-Opener-Policy'], 'same-origin');
  assert.equal(headers['Cache-Control'], 'no-store');
});

if (failed) process.exit(1);
