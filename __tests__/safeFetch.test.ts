/**
 * SSRF defence for race art downloads. No network: DNS and transport are
 * injected. `npm run test:race-doc-service`.
 */
import assert from 'node:assert/strict';
import {
  assertPublicHttpsUrl,
  isPublicAddress,
  safeFetchImage,
  SafeFetchError,
  type IPinnedResponse,
  type IResolved,
  type TPinnedRequest,
} from '../lib/safeFetch';

let passed = 0;
const test = async (name: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (error) {
    console.error(`  FAIL ${name}`);
    console.error(error);
    process.exitCode = 1;
  }
};

const reasonOf = async (run: () => unknown) => {
  try {
    await run();
  } catch (error) {
    assert.ok(error instanceof SafeFetchError, String(error));
    return error.reason;
  }
  return 'none';
};

const PUBLIC: IResolved[] = [{ address: '93.184.216.34', family: 4 }];
const resolvePublic = async () => PUBLIC;
const png = new Uint8Array([1, 2, 3, 4]);
const reply = (
  over: Partial<IPinnedResponse> & { chunks?: Uint8Array[] } = {}
): IPinnedResponse => ({
  status: 200,
  headers: { 'content-type': 'image/png' },
  body: (async function* () {
    for (const c of over.chunks ?? [png]) yield c;
  })(),
  ...over,
});
const opts = (over: object = {}) => ({
  timeoutMs: 1000,
  maxBytes: 1000,
  resolve: resolvePublic,
  fetchImpl: (async () => reply()) as TPinnedRequest,
  ...over,
});

async function main() {
  await test('assertPublicHttpsUrl: accepted', () => {
    for (const ok of [
      'https://i.imgur.com/a.png',
      'https://i.imgur.com.evil.com/a.png',
      'https://cdn.exemplo.com:443/a.png',
      'https://93.184.216.34/a.png',
      'https://[2606:4700::1111]/a.png',
    ])
      assert.doesNotThrow(() => assertPublicHttpsUrl(ok), ok);
  });

  await test('assertPublicHttpsUrl: rejected', async () => {
    const table: [unknown, string][] = [
      ['http://i.imgur.com/a.png', 'bad-url'],
      ['https://user:pass@host.com/', 'bad-url'],
      ['https://host.com:8443/', 'bad-url'],
      ['ftp://host.com/', 'bad-url'],
      ['', 'bad-url'],
      [undefined, 'bad-url'],
      ['not a url', 'bad-url'],
      ['https://127.0.0.1/x', 'blocked-host'],
      ['https://[::1]/x', 'blocked-host'],
      ['https://169.254.169.254/latest/meta-data', 'blocked-host'],
      ['https://localhost/x', 'blocked-host'],
      ['https://x.localhost/x', 'blocked-host'],
      ['https://x.local/', 'blocked-host'],
      ['https://db.internal/', 'blocked-host'],
      ['https://example.com./a.png', 'blocked-host'],
      ['https://intranet/a.png', 'blocked-host'],
      ['https://2130706433/a.png', 'blocked-host'], // decimal 127.0.0.1
      ['https://0x7f.1/a.png', 'blocked-host'],
      ['https://[::ffff:127.0.0.1]/x', 'blocked-host'],
      ['https://[64:ff9b::7f00:1]/x', 'blocked-host'],
    ];
    for (const [url, reason] of table) {
      assert.equal(
        await reasonOf(() => assertPublicHttpsUrl(url)),
        reason,
        String(url)
      );
    }
  });

  await test('isPublicAddress: IPv4 ranges', () => {
    const blocked = [
      '127.0.0.1',
      '127.255.255.254',
      '10.0.0.1',
      '172.16.0.1',
      '172.31.255.255',
      '192.168.1.1',
      '169.254.169.254',
      '169.254.0.1',
      '100.64.0.1',
      '100.127.255.255',
      '0.0.0.0',
      '0.1.2.3',
      '192.0.0.8',
      '192.0.2.1',
      '198.18.0.1',
      '198.19.255.255',
      '198.51.100.7',
      '203.0.113.9',
      '224.0.0.1',
      '239.255.255.255',
      '240.0.0.1',
      '255.255.255.255',
      'abc',
      '1.2.3',
      '256.1.1.1',
    ];
    for (const ip of blocked) assert.equal(isPublicAddress(ip), false, ip);
    const open = [
      '8.8.8.8',
      '93.184.216.34',
      '172.15.0.1',
      '172.32.0.1',
      '100.63.0.1',
      '100.128.0.1',
      '198.17.0.1',
      '198.20.0.1',
      '223.255.255.255',
    ];
    for (const ip of open) assert.equal(isPublicAddress(ip), true, ip);
  });

  await test('isPublicAddress: IPv6, mapped and NAT64', () => {
    const blocked = [
      '::',
      '::1',
      'fc00::1',
      'fd12:3456::1',
      'fe80::1',
      'febf::1',
      'ff02::1',
      '2001:db8::1',
      '2001::1',
      '::ffff:127.0.0.1',
      '::ffff:7f00:1',
      '::ffff:10.1.2.3',
      '::ffff:169.254.169.254',
      '64:ff9b::7f00:1',
      '64:ff9b::10.0.0.1',
      '64:ff9b::a9fe:a9fe',
      '::7f00:1',
      '2002:7f00:1::1',
      '1::1',
      'zz::1',
      '1:2:3',
    ];
    for (const ip of blocked) assert.equal(isPublicAddress(ip), false, ip);
    const open = [
      '2606:4700::1111',
      '2a00:1450:4001:81b::200e',
      '::ffff:8.8.8.8',
      '64:ff9b::808:808',
      '2002:0808:0808::1',
    ];
    for (const ip of open) assert.equal(isPublicAddress(ip), true, ip);
  });

  await test('DNS: any private answer blocks, even next to a public one', async () => {
    let fetched = false;
    const reason = await reasonOf(() =>
      safeFetchImage('https://rebind.exemplo.com/a.png', {
        ...opts(),
        resolve: async () => [
          { address: '93.184.216.34', family: 4 },
          { address: '10.0.0.5', family: 4 },
        ],
        fetchImpl: async () => {
          fetched = true;
          return reply();
        },
      })
    );
    assert.equal(reason, 'blocked-host');
    assert.equal(fetched, false);
    assert.equal(
      await reasonOf(() =>
        safeFetchImage('https://x.exemplo.com/a.png', {
          ...opts(),
          resolve: async () => [
            { address: '::ffff:169.254.169.254', family: 6 },
          ],
        })
      ),
      'blocked-host'
    );
  });

  await test('i.imgur.com.evil.com is allowed only if DNS is public', async () => {
    const url = 'https://i.imgur.com.evil.com/a.png';
    assert.equal((await safeFetchImage(url, opts())).buffer.length, 4);
    assert.equal(
      await reasonOf(() =>
        safeFetchImage(url, {
          ...opts(),
          resolve: async () => [{ address: '127.0.0.1', family: 4 }],
        })
      ),
      'blocked-host'
    );
  });

  await test('DNS failure or empty answer is fetch-failed', async () => {
    for (const resolve of [
      async () => {
        throw new Error('ENOTFOUND 10.0.0.1');
      },
      async () => [],
    ])
      assert.equal(
        await reasonOf(() =>
          safeFetchImage('https://x.exemplo.com/a.png', { ...opts(), resolve })
        ),
        'fetch-failed'
      );
  });

  await test('the transport gets the validated addresses, never DNS again', async () => {
    let seen: IResolved[] = [];
    let host = '';
    let dnsCalls = 0;
    const out = await safeFetchImage('https://img.exemplo.com/a.png', {
      ...opts(),
      resolve: async () => {
        dnsCalls += 1;
        return PUBLIC;
      },
      fetchImpl: async (url, init) => {
        seen = init.addresses;
        host = url.hostname;
        return reply();
      },
    });
    assert.deepEqual(seen, PUBLIC);
    assert.equal(host, 'img.exemplo.com'); // SNI/Host keep the real name
    assert.equal(dnsCalls, 1);
    assert.equal(out.contentType, 'image/png');
  });

  await test('IP literal skips DNS and is pinned as is', async () => {
    let seen: IResolved[] = [];
    await safeFetchImage('https://93.184.216.34/a.png', {
      ...opts(),
      resolve: async () => {
        throw new Error('must not be called');
      },
      fetchImpl: async (_u, init) => {
        seen = init.addresses;
        return reply();
      },
    });
    assert.deepEqual(seen, [{ address: '93.184.216.34', family: 4 }]);
  });

  await test('status, content type and size rules', async () => {
    const run = (response: IPinnedResponse, maxBytes = 1000) =>
      reasonOf(() =>
        safeFetchImage('https://x.exemplo.com/a.png', {
          ...opts({ maxBytes }),
          fetchImpl: async () => response,
        })
      );
    assert.equal(await run(reply({ status: 302 })), 'fetch-failed');
    assert.equal(await run(reply({ status: 404 })), 'fetch-failed');
    assert.equal(
      await run(reply({ headers: { 'content-type': 'text/html' } })),
      'bad-type'
    );
    assert.equal(await run(reply({ headers: {} })), 'bad-type');
    assert.equal(
      await run(
        reply({
          headers: { 'content-type': 'image/png', 'content-length': '5000' },
        })
      ),
      'too-large'
    );
    // Lying/missing content-length: counted while streaming.
    assert.equal(
      await run(reply({ chunks: [new Uint8Array(600), new Uint8Array(600)] })),
      'too-large'
    );
    assert.equal(
      await run(
        reply({ headers: { 'content-type': 'application/octet-stream' } })
      ),
      'none'
    );
  });

  await test('timeout covers a body that never ends', async () => {
    // AbortSignal.timeout is unref'd; keep the loop alive in this fake.
    const keepAlive = setTimeout(() => undefined, 2000);
    const reason = await reasonOf(() =>
      safeFetchImage('https://x.exemplo.com/a.png', {
        ...opts({ timeoutMs: 30 }),
        fetchImpl: async () =>
          reply({
            body: (async function* () {
              yield png;
              await new Promise(() => undefined);
            })(),
          }),
      })
    );
    clearTimeout(keepAlive);
    assert.equal(reason, 'fetch-failed');
  });

  await test('error messages never carry addresses', async () => {
    try {
      await safeFetchImage('https://x.exemplo.com/a.png', {
        ...opts(),
        resolve: async () => [{ address: '10.9.8.7', family: 4 }],
      });
      assert.fail('should throw');
    } catch (error) {
      assert.ok(error instanceof SafeFetchError);
      assert.ok(!/10\.9\.8\.7/.test(error.message));
    }
  });

  console.log(`\n${passed} passed`);
}

void main().then(() => process.exit(process.exitCode ?? 0));
