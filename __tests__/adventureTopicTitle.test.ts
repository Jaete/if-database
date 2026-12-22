/**
 * readTopicTitle with a fake fetch: a login redirect (closed topic) must not
 * leak the login page title; the forum's own slug redirect is followed.
 * No MongoDB. `npm run test:adventures`.
 */
import assert from 'node:assert/strict';
import { AdventureError, readTopicTitle } from '../services/adventure.service';

const ORIGIN =
  process.env.FORUM_ORIGIN || 'https://isekaifantasy.forumbrasil.net';

let failed = 0;
const test = async (name: string, fn: () => Promise<void>) => {
  try {
    await fn();
    console.log(`  ok  ${name}`);
  } catch (e) {
    failed += 1;
    console.error(`FAIL  ${name}\n`, e);
  }
};

interface IStep {
  status: number;
  location?: string;
  html?: string;
}

/** Serves the steps in order; records every URL asked for. */
function fakeFetch(steps: IStep[]) {
  const calls: { url: string; redirect?: string }[] = [];
  const impl = (async (input: unknown, init?: RequestInit) => {
    calls.push({ url: String(input), redirect: init?.redirect });
    const step = steps[calls.length - 1];
    if (!step) throw new Error('unexpected extra fetch');
    const headers: Record<string, string> = {};
    if (step.location) headers.location = step.location;
    return new Response(step.html ?? '', {
      status: step.status,
      headers,
    });
  }) as unknown as typeof fetch;
  return { impl, calls };
}

const page = (title: string) =>
  `<html><head><title>${title}</title></head><body></body></html>`;

const LOGIN = `${ORIGIN}/login?redirect=./t290-aventura-fechada`;

const main = async () => {
  console.log('readTopicTitle (fetch simulado)');

  await test('302 para /login → undefined, sem seguir o redirect', async () => {
    const { impl, calls } = fakeFetch([{ status: 302, location: LOGIN }]);
    const title = await readTopicTitle(290, impl);
    assert.equal(title, undefined);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].redirect, 'manual');
  });

  await test('página de login (título "Iniciar sessão") → undefined', async () => {
    const { impl } = fakeFetch([
      { status: 200, html: page('Iniciar sessão | Isekai Fantasy') },
    ]);
    assert.equal(await readTopicTitle(290, impl), undefined);
  });

  await test('301 para o slug do mesmo tópico → título correto', async () => {
    const { impl, calls } = fakeFetch([
      { status: 301, location: `${ORIGIN}/t365-ficha-wesker` },
      { status: 200, html: page('Caçada ao Dragão | Isekai Fantasy') },
    ]);
    const title = await readTopicTitle(365, impl);
    assert.equal(title, 'Caçada ao Dragão');
    assert.equal(calls.length, 2);
    assert.equal(calls[1].url, `${ORIGIN}/t365-ficha-wesker`);
  });

  await test('301 relativo para o mesmo tópico → título correto', async () => {
    const { impl } = fakeFetch([
      { status: 301, location: '/t365-ficha-wesker' },
      { status: 200, html: page('Caçada | Fórum') },
    ]);
    assert.equal(await readTopicTitle(365, impl), 'Caçada');
  });

  await test('redirect para outra origem → undefined', async () => {
    const { impl, calls } = fakeFetch([
      { status: 302, location: 'https://evil.example.com/t365-x' },
    ]);
    assert.equal(await readTopicTitle(365, impl), undefined);
    assert.equal(calls.length, 1);
  });

  await test('redirect para outro tópico (prefixo numérico) → undefined', async () => {
    const { impl, calls } = fakeFetch([
      { status: 301, location: `${ORIGIN}/t3650-outro` },
    ]);
    assert.equal(await readTopicTitle(365, impl), undefined);
    assert.equal(calls.length, 1);
  });

  await test('segundo redirect → undefined (no máximo um salto)', async () => {
    const { impl, calls } = fakeFetch([
      { status: 301, location: `${ORIGIN}/t365-a` },
      { status: 301, location: `${ORIGIN}/t365-b` },
    ]);
    assert.equal(await readTopicTitle(365, impl), undefined);
    assert.equal(calls.length, 2);
  });

  await test('500 final → undefined, sem lançar', async () => {
    const { impl } = fakeFetch([{ status: 500 }]);
    assert.equal(await readTopicTitle(365, impl), undefined);
  });

  await test('404 → continua recusando (AdventureError 404)', async () => {
    const { impl } = fakeFetch([{ status: 404 }]);
    await assert.rejects(readTopicTitle(365, impl), (error: unknown) => {
      assert.ok(error instanceof AdventureError);
      assert.equal(error.status, 404);
      return true;
    });
  });

  await test('título normal → título', async () => {
    const { impl, calls } = fakeFetch([
      { status: 200, html: page('Caçada ao Dragão | Isekai Fantasy') },
    ]);
    assert.equal(await readTopicTitle(365, impl), 'Caçada ao Dragão');
    assert.equal(calls[0].url, `${ORIGIN}/t365-`);
  });

  if (failed) {
    console.error(`\n${failed} teste(s) falharam`);
    process.exit(1);
  }
  console.log('\nreadTopicTitle: todos os testes passaram');
};

void main();
