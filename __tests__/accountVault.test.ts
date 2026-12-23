/**
 * Regras puras e de segurança do cofre de contas (cifra, validação, página de
 * troca). Roda com `npm run test:vault`; não toca no banco.
 */
import assert from 'node:assert/strict';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import {
  addressKey,
  deviceLabel,
  forumReturnPath,
  maskEmail,
  newCode,
  parseCode,
  parseEmail,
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
import { canSendMail, noticeMail, publicAppUrl } from '../lib/vaultMail';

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

test('e-mail e código', () => {
  assert.equal(parseEmail(' Ana@Example.COM '), 'Ana@example.com');
  for (const bad of ['a', 'a@b', 'a b@c.de', 'a@c.de\n', 'a,b@c.de', 7]) {
    assert.equal(parseEmail(bad), null);
  }
  assert.equal(addressKey('Ana+x@Example.com'), 'ana@example.com');
  assert.equal(maskEmail('fulano@gmail.com'), 'fu***@gm***.com');
  assert.equal(maskEmail('ab@c.io'), 'a***@c***.io');
  for (let i = 0; i < 50; i += 1) assert.match(newCode(), /^\d{6}$/);
  assert.equal(parseCode(' 012345 '), '012345');
  for (const bad of ['12345', '1234567', '12345a', 123456]) {
    assert.equal(parseCode(bad), null);
  }
});

test('avisos: rótulo grosso, link só da configuração, hora de Brasília', () => {
  const chrome =
    'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/130.0 Safari/537.36';
  assert.equal(deviceLabel(chrome), 'Chrome em Windows');
  assert.equal(
    deviceLabel('Mozilla/5.0 (X11; Linux x86_64; rv:130.0) Firefox/130.0'),
    'Firefox em Linux'
  );
  assert.ok(deviceLabel(null).startsWith('Navegador desconhecido'));
  assert.equal(publicAppUrl({ NODE_ENV: 'production' }), null);
  assert.equal(
    publicAppUrl({ APP_PUBLIC_URL: 'https://app.example/x?y' }),
    'https://app.example'
  );
  assert.equal(publicAppUrl({ APP_PUBLIC_URL: 'http://evil.example' }), null);
  const mail = noticeMail({
    to: 'a@b.co',
    what: 'browser',
    when: new Date('2026-12-23T15:00:00Z'),
    device: 'Chrome em Windows',
    token: 'tk',
  });
  assert.match(mail.text, /23\/12\/2026, 12:00/);
  assert.match(mail.text, /\/contas\/desconectar\?t=tk/);
});

test('envio: sem chave, produção recusa e desenvolvimento aceita', () => {
  assert.ok(!canSendMail({ NODE_ENV: 'production' }));
  assert.ok(canSendMail({ NODE_ENV: 'development' }));
  assert.ok(
    canSendMail({
      NODE_ENV: 'production',
      BREVO_API_KEY: 'k',
      MAIL_FROM: 'a@b.co',
    })
  );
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
