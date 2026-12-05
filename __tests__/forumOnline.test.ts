/**
 * Online do fórum: parser (HTML sintético e anonimizado) e cache do serviço
 * com fetch/relógio injetados. Sem rede, sem banco.
 */
import assert from 'node:assert/strict';
import { parseForumOnline } from '../lib/forumOnline';
import { createOnlineStore } from '../services/forumOnline.service';

let failed = 0;
const test = async (name: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    console.log(`  ok  ${name}`);
  } catch (e) {
    failed += 1;
    console.error(`FAIL  ${name}\n`, e);
  }
};

const link = (id: number, name: string, group = 2) =>
  `<a href="/u${id}"><span class="group-${group} usr_grp_clr" style="color:#ff0000"><strong>${name}</strong></span></a>`;

const PAGE = (
  o: {
    counts?: string;
    now?: string;
    day?: string;
    record?: string;
  } = {}
) => `<html><body>
<div class="sam-dadosonline"><l>${
  o.counts ??
  'Há <strong>6</strong> usuários online :: 2 registrados, 1 invisíveis e 3 visitantes'
}</l></div>
<div class="sam-useronline">Utilizadores registados: ${
  o.now ?? `${link(1, 'Alfa')}, ${link(7, 'Beta', 3)}`
}<br />Membros conectados nas últimas 24 horas: ${
  o.day ?? `${link(1, 'Alfa')}, ${link(9, 'Gama')}, ${link(7, 'Beta', 3)}`
}</div>
<div class="sam-dados"><div><titulo>Membros Registrados no Fórum</titulo><i></i> 1.234 </div>
<div><titulo>Mensagens enviadas no Fórum</titulo><i></i> 56.789 </div>
<div><titulo>Recorde de Usuários Online</titulo><span class="recorde-online" id="recorde-online">${
  o.record ??
  'O recorde de utilizadores online foi de <strong>48</strong> em 03/02/2024, 15:21'
}</span></div></div>
</body></html>`;

async function main() {
  await test('parser: página completa', () => {
    const s = parseForumOnline(PAGE(), 'T')!;
    assert.equal(s.total, 6);
    assert.equal(s.registered, 2);
    assert.equal(s.hidden, 1);
    assert.equal(s.guests, 3);
    assert.deepEqual(s.now, [
      { userId: 1, name: 'Alfa', groupId: 2 },
      { userId: 7, name: 'Beta', groupId: 3 },
    ]);
    assert.deepEqual(
      s.last24h.map((u) => u.userId),
      [1, 9, 7]
    );
    assert.deepEqual(s.record, { count: 48, when: '03/02/2024, 15:21' });
    assert.equal(s.members, 1234);
    assert.equal(s.posts, 56789);
    assert.equal(s.fetchedAt, 'T');
    assert.ok(!JSON.stringify(s).includes('ff0000'));
  });

  await test('parser: ninguém online / só visitantes', () => {
    const s = parseForumOnline(
      PAGE({
        counts:
          'Há <strong>0</strong> usuários online :: 0 registrados, 0 invisíveis e 0 visitantes',
        now: '',
        day: '',
      })
    )!;
    assert.equal(s.total, 0);
    assert.deepEqual(s.now, []);
    assert.deepEqual(s.last24h, []);
    const g = parseForumOnline(
      PAGE({
        counts:
          'Há <strong>4</strong> usuários online :: 0 registrados, 0 invisíveis e 4 visitantes',
        now: '',
      })
    )!;
    assert.equal(g.guests, 4);
    assert.deepEqual(g.now, []);
  });

  await test('parser: nome com entidades, HTML e controle é neutralizado', () => {
    const s = parseForumOnline(
      PAGE({
        now: `<a href="/u5"><strong>A&amp;B &lt;b&gt;&#x41;\u0001</strong></a>, <a href="javascript:alert(1)"><strong>Mau</strong></a>, <a href="/u6"><strong>${'x'.repeat(100)}</strong></a>`,
      })
    )!;
    assert.equal(s.now.length, 2);
    assert.equal(s.now[0].name, 'A&B <b>A');
    assert.equal(s.now[0].groupId, null);
    assert.ok(s.now[1].name.length <= 40);
  });

  await test('parser: limite de nomes e duplicados', () => {
    const many = Array.from({ length: 80 }, (_, i) => link(i + 1, `U${i}`));
    const s = parseForumOnline(
      PAGE({
        counts:
          'Há 80 usuários online :: 80 registrados, 0 invisíveis e 0 visitantes',
        now: [...many, link(1, 'Dup')].join(', '),
      })
    )!;
    assert.equal(s.now.length, 50);
  });

  await test('parser: âncora ausente → null', () => {
    assert.equal(parseForumOnline('<html>nada</html>'), null);
    assert.equal(parseForumOnline(''), null);
  });

  await test('parser: sem as caixas esperadas → null (sem plano B)', () => {
    assert.equal(
      parseForumOnline(
        '<p>Há <b>3</b> usuários online :: 1 registrados, 0 invisíveis e 2 visitantes</p>'
      ),
      null
    );
    // Counts box present but the users box gone while someone is online.
    assert.equal(
      parseForumOnline(
        '<div class="sam-dadosonline">Há 3 usuários online :: 1 registrados, 0 invisíveis e 2 visitantes</div>'
      ),
      null
    );
    // No registered users: the users box may be absent.
    const s = parseForumOnline(
      '<div class="sam-dadosonline">Há 2 usuários online :: 0 registrados, 0 invisíveis e 2 visitantes</div>'
    );
    assert.equal(s?.guests, 2);
    assert.equal(s?.record, null);
    assert.equal(s?.members, null);
  });

  await test('parser: caracteres bidi, invisíveis e surrogates somem', () => {
    const bad = '\u202E\u2066\u200B\u200F\uFEFF\u0085\uD800';
    const s = parseForumOnline(
      PAGE({
        now: `<a href="/u5"><strong>Zé${bad}&#x202E;&#x200B;&#xD800;&#1114112;&#0;ro</strong></a>`,
        counts:
          'Há 1 usuários online :: 1 registrados, 0 invisíveis e 0 visitantes',
      })
    )!;
    assert.equal(s.now[0].name, 'Zéro');
  });

  await test('parser: corte por code points não parte pares surrogate', () => {
    const s = parseForumOnline(
      PAGE({
        now: `<a href="/u5">${'😀'.repeat(60)}</a>`,
        counts:
          'Há 1 usuários online :: 1 registrados, 0 invisíveis e 0 visitantes',
        record: `foi de 5 em ${'😀'.repeat(100)}`,
      })
    )!;
    assert.equal(Array.from(s.now[0].name).length, 40);
    assert.ok(!/\p{Cs}/u.test(s.now[0].name));
    assert.ok(s.now[0].name.endsWith('…'));
    assert.equal(Array.from(s.record!.when).length, 60);
    assert.ok(!/\p{Cs}/u.test(s.record!.when));
  });

  await test('parser: groupId só da marcação, não do nome', () => {
    const s = parseForumOnline(
      PAGE({
        now: `<a href="/u5"><strong>group-5</strong></a>, <a href="/u6"><span class="group-9"><strong>x</strong></span></a>`,
      })
    )!;
    assert.equal(s.now[0].groupId, null);
    assert.equal(s.now[1].groupId, 9);
  });

  await test('parser: nome com o rótulo das 24 h não desloca a lista', () => {
    const s = parseForumOnline(
      PAGE({
        now: `${link(1, 'últimas 24 horas: x')}, ${link(2, 'Beta')}`,
        day: link(3, 'Gama'),
      })
    )!;
    assert.deepEqual(
      s.now.map((u) => u.userId),
      [1, 2]
    );
    assert.deepEqual(
      s.last24h.map((u) => u.userId),
      [3]
    );
  });

  await test('parser: contagens inconsistentes ou ausentes → null', () => {
    const counts = (c: string) => parseForumOnline(PAGE({ counts: c }));
    assert.equal(counts('Há 6 usuários online'), null);
    assert.equal(
      counts('Há 6 usuários online :: 2 registrados, 1 invisíveis'),
      null
    );
    assert.equal(
      counts(
        'Há 60 usuários online :: 2 registrados, 1 invisíveis e 3 visitantes'
      ),
      null
    );
    // More named users than registered (2 listed, 1 registered).
    assert.equal(
      counts(
        'Há 4 usuários online :: 1 registrados, 0 invisíveis e 3 visitantes'
      ),
      null
    );
    assert.equal(
      counts(
        'Há 9999999999 usuários online :: 2 registrados, 1 invisíveis e 3 visitantes'
      ),
      null
    );
  });

  await test('parser: recorde ancorado em "foi de", frase solta ignorada', () => {
    const s = parseForumOnline(
      PAGE({ record: 'Dia 5: recorde foi de <b>77</b> em hoje, 10:00' })
    )!;
    assert.deepEqual(s.record, { count: 77, when: 'hoje, 10:00' });
    // A number before "foi de" is not the record.
    const t = parseForumOnline(
      PAGE({ record: '12 usuários; foi de 9 em ontem' })
    )!;
    assert.equal(t.record?.count, 9);
    // A user-text phrase elsewhere in the page is not used.
    const html = PAGE({ record: 'sem dados' }).replace(
      '</body>',
      '<p>foi de 999 em hoje</p></body>'
    );
    assert.equal(parseForumOnline(html)?.record, null);
  });

  await test('parser: entrada adversária de 1 MB roda em tempo linear', () => {
    const MB = 1024 * 1024;
    const digits = '9'.repeat(MB);
    const box = (inner: string) =>
      `<div class="sam-dadosonline">${inner}</div>`;
    const okCounts =
      'Há 1 usuários online :: 0 registrados, 0 invisíveis e 1 visitantes';
    const cases: Record<string, string> = {
      lt: '<'.repeat(MB),
      ltLetter: '<a'.repeat(MB / 2),
      ltThenGt: `${'<a'.repeat(MB / 2)}>`,
      openBoxes: '<div class="sam-dadosonline">'.repeat(Math.floor(MB / 29)),
      openLinks: `<div class="sam-useronline">${'<a href="/u1">x'.repeat(Math.floor(MB / 15))}`,
      manyLinks: `${box(okCounts)}<div class="sam-useronline">${'<a href="/u1">x</a>'.repeat(Math.floor(MB / 20))}</div>`,
      digitsCounts: box(`Há ${digits} usuários online ${digits} registrados`),
      digitsSpaces: box(`${okCounts} ${'1 '.repeat(MB / 2)}`),
      commas: box(`${okCounts} ${','.repeat(MB)}x`),
      digitsRecord: `${box(okCounts)}<span id="recorde-online">foi de ${digits}</span>`,
      titulos: '<titulo>Membros Registrados</titulo>'.repeat(
        Math.floor(MB / 35)
      ),
      entities: box(`${okCounts} ${'&#x;&#1;&amp'.repeat(MB / 12)}`),
      labelInNames: `${box(okCounts)}<div class="sam-useronline">${'últimas 24 horas'.repeat(MB / 16)}</div>`,
    };
    for (const [name, html] of Object.entries(cases)) {
      const t0 = performance.now();
      parseForumOnline(html, 'T');
      const ms = performance.now() - t0;
      // Measured at a few ms to ~150 ms; the ceiling is generous for slow CI.
      assert.ok(ms < 3000, `${name} levou ${Math.round(ms)} ms`);
    }
  });

  await test('parser: sem recorde → null', () => {
    const s = parseForumOnline(PAGE({ record: 'sem dados' }));
    assert.equal(s?.record, null);
  });

  // ---- service
  const htmlRes = (body: string, type = 'text/html; charset=utf-8') =>
    new Response(body, { status: 200, headers: { 'content-type': type } });
  function harness(responder: () => Promise<Response>) {
    let t = 1_000_000;
    let calls = 0;
    const urls: string[] = [];
    const store = createOnlineStore({
      origin: 'https://f.test',
      now: () => t,
      fetchImpl: ((url: string, init: RequestInit) => {
        calls += 1;
        urls.push(url);
        assert.equal(init.redirect, 'manual');
        assert.equal(init.credentials, 'omit');
        return responder();
      }) as unknown as typeof fetch,
    });
    return {
      store,
      advance: (ms: number) => (t += ms),
      calls: () => calls,
      urls,
    };
  }
  const get = (h: ReturnType<typeof harness>, wait = 200) =>
    h.store.getSnapshot(wait);
  const settle = () => new Promise((r) => setTimeout(r, 20));

  await test('serviço: cache fresco e caminho fixo /forum', async () => {
    const h = harness(async () => htmlRes(PAGE()));
    assert.equal((await get(h))?.total, 6);
    h.advance(59_000);
    await get(h);
    assert.equal(h.calls(), 1);
    assert.deepEqual(h.urls, ['https://f.test/forum']);
  });

  await test('serviço: após 60 s devolve o antigo e renova em segundo plano', async () => {
    let total = 6;
    const h = harness(async () =>
      htmlRes(
        PAGE({
          counts: `Há ${total} usuários online :: 0 registrados, 0 invisíveis e ${total} visitantes`,
          now: '',
          day: '',
        })
      )
    );
    await get(h);
    total = 9;
    h.advance(61_000);
    assert.equal((await get(h))?.total, 6);
    await settle();
    assert.equal((await get(h))?.total, 9);
    assert.equal(h.calls(), 2);
  });

  await test('serviço: refresh força a leitura no máximo uma vez por minuto', async () => {
    const h = harness(async () => htmlRes(PAGE()));
    await get(h);
    assert.equal(h.calls(), 1);
    // inside the cooldown: no new request, the current snapshot comes back
    h.advance(10_000);
    assert.ok(await h.store.refresh(200));
    assert.equal(h.calls(), 1);
    // past it: a real read even though the cache is still fresh enough
    h.advance(51_000);
    const forced = await h.store.refresh(200);
    assert.ok(forced);
    assert.equal(h.calls(), 2);
    assert.equal(forced.fetchedAt, new Date(1_061_000).toISOString());
    // a second click right after does not read again
    await h.store.refresh(200);
    assert.equal(h.calls(), 2);
  });

  await test('serviço: refresh sem leitura anterior e com falha devolve null', async () => {
    const h = harness(async () => {
      throw new Error('fora do ar');
    });
    assert.equal(await h.store.refresh(200), null);
    assert.equal(h.calls(), 1);
  });

  await test('serviço: falha mantém o último bom e espera 60 s', async () => {
    let fail = false;
    const h = harness(async () => {
      if (fail) throw new Error('fora do ar');
      return htmlRes(PAGE());
    });
    await get(h);
    fail = true;
    h.advance(61_000);
    assert.equal((await get(h))?.total, 6);
    await settle();
    const after = h.calls();
    h.advance(30_000);
    await get(h);
    await settle();
    assert.equal(h.calls(), after);
    h.advance(31_000);
    await get(h);
    await settle();
    assert.equal(h.calls(), after + 1);
  });

  await test('serviço: último bom some após 30 min', async () => {
    let fail = false;
    const h = harness(async () => {
      if (fail) throw new Error('x');
      return htmlRes(PAGE());
    });
    await get(h);
    fail = true;
    h.advance(31 * 60_000);
    assert.equal(await get(h), null);
  });

  await test('serviço: single-flight', async () => {
    const h = harness(
      () => new Promise((r) => setTimeout(() => r(htmlRes(PAGE())), 30))
    );
    await Promise.all([get(h, 500), get(h, 500), get(h, 500)]);
    assert.equal(h.calls(), 1);
  });

  await test('serviço: não-HTML, grande demais, sem âncora e 500 são falha', async () => {
    for (const make of [
      () => htmlRes(PAGE(), 'application/json'),
      () => htmlRes(`<p>${'x'.repeat(1024 * 1024 + 10)}</p>`),
      () => htmlRes('<html>sem contagem</html>'),
      () =>
        new Response('', {
          status: 500,
          headers: { 'content-type': 'text/html' },
        }),
    ]) {
      const h = harness(async () => make());
      assert.equal(await get(h), null);
    }
  });

  await test('serviço: content-length acima do limite é falha', async () => {
    const h = harness(
      async () =>
        new Response(PAGE(), {
          status: 200,
          headers: {
            'content-type': 'text/html',
            'content-length': String(1024 * 1024 + 1),
          },
        })
    );
    assert.equal(await get(h), null);
  });

  // Scripted hops: each entry answers the request for the URL it is keyed by.
  type Hop = (signal: AbortSignal) => Promise<Response> | Response;
  const redirect = (location: string | null, status = 301) => {
    const headers: Record<string, string> = {};
    if (location !== null) headers.location = location;
    return new Response('', { status, headers });
  };
  function hopHarness(hops: Record<string, Hop>) {
    const seen: string[] = [];
    const signals: AbortSignal[] = [];
    const store = createOnlineStore({
      origin: 'https://f.test',
      now: () => 1,
      fetchImpl: ((url: string, init: RequestInit) => {
        seen.push(url);
        assert.equal(init.redirect, 'manual');
        assert.equal(init.credentials, 'omit');
        const signal = init.signal as AbortSignal;
        signals.push(signal);
        const hop = hops[url];
        if (!hop) throw new Error(`salto inesperado: ${url}`);
        return hop(signal);
      }) as unknown as typeof fetch,
    });
    return { store, seen, signals };
  }
  const page: Hop = () => htmlRes(PAGE());

  await test('redirect: mesmo origin é seguido (/forum → /)', async () => {
    const h = hopHarness({
      'https://f.test/forum': () => redirect('/'),
      'https://f.test/': page,
    });
    assert.equal((await h.store.getSnapshot(200))?.total, 6);
    assert.deepEqual(h.seen, ['https://f.test/forum', 'https://f.test/']);
  });

  await test('redirect: Location absoluta do mesmo origin é seguida', async () => {
    const h = hopHarness({
      'https://f.test/forum': () => redirect('https://f.test/x?y=1', 302),
      'https://f.test/x?y=1': page,
    });
    assert.equal((await h.store.getSnapshot(200))?.total, 6);
  });

  await test('redirect: outro host, http, outra porta ou protocolo = falha', async () => {
    for (const location of [
      'https://evil.test/',
      'http://f.test/',
      'https://f.test:8443/',
      '//evil.test/',
      'javascript:alert(1)',
    ]) {
      const h = hopHarness({
        'https://f.test/forum': () => redirect(location),
      });
      assert.equal(await h.store.getSnapshot(200), null, location);
      assert.deepEqual(h.seen, ['https://f.test/forum'], location);
    }
  });

  await test('redirect: loop = falha após 3 saltos', async () => {
    const h = hopHarness({
      'https://f.test/forum': () => redirect('/a'),
      'https://f.test/a': () => redirect('/b'),
      'https://f.test/b': () => redirect('/a'),
    });
    assert.equal(await h.store.getSnapshot(200), null);
    // /forum + 3 saltos seguidos = 4 pedidos; o 4º 3xx não é seguido.
    assert.equal(h.seen.length, 4);
  });

  await test('redirect: 3 saltos ainda aceitos, o 4º = falha', async () => {
    const ok = hopHarness({
      'https://f.test/forum': () => redirect('/1'),
      'https://f.test/1': () => redirect('/2'),
      'https://f.test/2': () => redirect('/3'),
      'https://f.test/3': page,
    });
    assert.equal((await ok.store.getSnapshot(200))?.total, 6);
    assert.equal(ok.seen.length, 4);
    const tooMany = hopHarness({
      'https://f.test/forum': () => redirect('/1'),
      'https://f.test/1': () => redirect('/2'),
      'https://f.test/2': () => redirect('/3'),
      'https://f.test/3': () => redirect('/4'),
      'https://f.test/4': page,
    });
    assert.equal(await tooMany.store.getSnapshot(200), null);
    assert.equal(tooMany.seen.length, 4);
  });

  await test('redirect: 3xx sem Location = falha', async () => {
    const h = hopHarness({ 'https://f.test/forum': () => redirect(null, 302) });
    assert.equal(await h.store.getSnapshot(200), null);
    assert.equal(h.seen.length, 1);
  });

  await test('redirect: corpo do 3xx é descartado', async () => {
    let cancelled = false;
    const body = new ReadableStream({
      pull(c) {
        c.enqueue(new TextEncoder().encode('usuários'));
      },
      cancel() {
        cancelled = true;
      },
    });
    const h = hopHarness({
      'https://f.test/forum': () =>
        new Response(body, { status: 301, headers: { location: '/' } }),
      'https://f.test/': page,
    });
    assert.equal((await h.store.getSnapshot(200))?.total, 6);
    assert.equal(cancelled, true);
  });

  await test('redirect: timeout de 5 s cobre todos os saltos', async () => {
    // Hop 1 answers after 3 s; hop 2 hangs. A per-hop timeout would finish
    // near 8 s; one shared budget aborts hop 2 at 5 s.
    const h = hopHarness({
      'https://f.test/forum': () =>
        new Promise<Response>((r) => setTimeout(() => r(redirect('/')), 3_000)),
      'https://f.test/': (signal) =>
        new Promise<Response>((_, reject) => {
          signal.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError'))
          );
        }),
    });
    const t0 = Date.now();
    assert.equal(await h.store.getSnapshot(10_000), null);
    const elapsed = Date.now() - t0;
    assert.equal(h.signals[0], h.signals[1]);
    assert.ok(elapsed >= 4_900 && elapsed < 7_000, `levou ${elapsed} ms`);
  });

  await test('serviço: origem não-https nunca busca', async () => {
    let calls = 0;
    const store = createOnlineStore({
      origin: 'http://f.test',
      now: () => 1,
      fetchImpl: (async () => {
        calls += 1;
        return htmlRes(PAGE());
      }) as unknown as typeof fetch,
    });
    assert.equal(await store.getSnapshot(50), null);
    assert.equal(calls, 0);
  });

  if (failed > 0) {
    console.error(`\n${failed} teste(s) falharam`);
    process.exit(1);
  }
  console.log('\nTodos os testes passaram');
}

main();
