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
  'O recorde de utilizadores online foi de <strong>377</strong> em 10/10/2025, 00:37'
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
    assert.deepEqual(s.record, { count: 377, when: '10/10/2025, 00:37' });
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
      PAGE({ now: [...many, link(1, 'Dup')].join(', ') })
    )!;
    assert.equal(s.now.length, 50);
  });

  await test('parser: âncora ausente → null', () => {
    assert.equal(parseForumOnline('<html>nada</html>'), null);
    assert.equal(parseForumOnline(''), null);
  });

  await test('parser: plano B textual sem as caixas', () => {
    const s = parseForumOnline(
      '<p>Há <b>3</b> usuários online :: 1 registrados, 0 invisíveis e 2 visitantes</p><p>O recorde foi de 12 em ontem</p>'
    )!;
    assert.equal(s.total, 3);
    assert.equal(s.guests, 2);
    assert.deepEqual(s.now, []);
    assert.equal(s.record?.count, 12);
    assert.equal(s.members, null);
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
        assert.equal(init.redirect, 'error');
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
