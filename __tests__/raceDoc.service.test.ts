/**
 * Race document import, pure rules: diff, orphan check, art target/URL
 * validation and typed errors. Nothing touches the database:
 * `npm run test:race-doc-service`.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildRaceDoc,
  buildReview,
  diffRaces,
  findAffected,
  isConvertibleUrl,
  isReservedRaceSlug,
  parseArtWhere,
  removedItems,
  removedTraits,
  textDiff,
  type IReviewItem,
  type ISheetRef,
  type TRaceShape,
} from '../lib/raceDoc';
import { artEndpoint, convertArtJob } from '../lib/artConvert';
import { convertRaceArt, RaceDocError } from '../services/raceDoc.service';

let passed = 0;
const test = async (name: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (error) {
    console.error(`FAIL  ${name}\n`, error);
    process.exitCode = 1;
  }
};

const trait = (name: string, description = name) => ({ name, description });
const race = (over: Partial<TRaceShape> = {}): TRaceShape => ({
  slug: 'tess',
  name: 'Tess',
  size: 'Médio',
  traits: [trait('Faro'), trait('Salto')],
  subraces: [
    { slug: 'alfa', name: 'Alfa', traits: [trait('Rastro')] },
    { slug: 'beta', name: 'Beta', traits: [trait('Sombra')] },
  ],
  evolutions: [{ slug: 'ev', name: 'Ev', traits: [] }],
  lineages: [{ slug: 'rubra', name: 'Rubra' }],
  ...over,
});

const sheet = (over: Partial<ISheetRef>): ISheetRef => ({
  id: '1',
  name: 'Ficha',
  relation: 'direct',
  ...over,
});

async function main() {
  await test('parseArtWhere: race, sub, evo and garbage', () => {
    assert.deepEqual(parseArtWhere('race'), { kind: 'race' });
    assert.deepEqual(parseArtWhere('sub:alfa-x'), {
      kind: 'sub',
      slug: 'alfa-x',
    });
    assert.deepEqual(parseArtWhere('evo:rocha-viva'), {
      kind: 'evo',
      slug: 'rocha-viva',
    });
    for (const bad of ['', 'sub:', 'sub:A b', 'x:alfa', 'sub:../x', 5, null])
      assert.equal(parseArtWhere(bad), null, String(bad));
  });

  await test('isConvertibleUrl: any public https URL', () => {
    for (const ok of [
      'https://i.imgur.com/abc123.png',
      'https://cdn.exemplo.com/a/b.webp?x=1',
      'https://i.imgur.com.evil.test/a.png',
    ])
      assert.ok(isConvertibleUrl(ok), ok);
    for (const bad of [
      'http://i.imgur.com/a.png',
      'https://user@i.imgur.com/a.png',
      'https://i.imgur.com:8443/a.png',
      'https://127.0.0.1/a.png',
      'https://localhost/a.png',
      '/api/images/aaaaaaaaaaaaaaaaaaaaaaaa',
      'javascript:alert(1)',
      '',
      undefined,
    ])
      assert.equal(isConvertibleUrl(bad), false, String(bad));
  });

  await test('convertRaceArt refuses bad input before any I/O', async () => {
    const status = async (input: { where: unknown; url: unknown }) => {
      try {
        await convertRaceArt('tess', input, 'u');
      } catch (error) {
        assert.ok(error instanceof RaceDocError);
        return error.status;
      }
      return 0;
    };
    assert.equal(
      await status({ where: 'foo', url: 'https://i.imgur.com/a.png' }),
      400
    );
    assert.equal(
      await status({ where: 'race', url: 'http://exemplo.test/a.png' }),
      400
    );
    assert.equal(
      await status({ where: 'race', url: 'https://169.254.169.254/x' }),
      400
    );
  });

  await test('diff: same race changes nothing', () => {
    const d = diffRaces(race(), race());
    assert.deepEqual(d.fields, []);
    assert.deepEqual(d.subraces, {
      added: [],
      removed: [],
      changed: [],
      same: ['alfa', 'beta'],
    });
    assert.deepEqual(d.traits, { added: [], removed: [], changed: [] });
  });

  await test('diff: fields, traits, lists; images and summary ignored', () => {
    const before = race({ summary: 'a', images: [{ url: '/api/images/x' }] });
    const after = race({
      summary: 'b',
      images: [{ url: 'https://exemplo.test/y.png' }],
      size: 'Grande',
      traits: [trait('Faro', 'novo'), trait('Olfato')],
      subraces: [
        {
          slug: 'alfa',
          name: 'Alfa',
          traits: [trait('Rastro')],
          image: { url: 'https://exemplo.test/z.png' },
        },
        { slug: 'gama', name: 'Gama', traits: [] },
      ],
      lineages: [],
    });
    const d = diffRaces(before, after);
    assert.deepEqual(d.fields, ['size']);
    assert.deepEqual(d.traits, {
      added: ['Olfato'],
      removed: ['Salto'],
      changed: ['Faro'],
    });
    assert.deepEqual(d.subraces.same, ['alfa']);
    assert.deepEqual(d.subraces.added, ['gama']);
    assert.deepEqual(d.subraces.removed, ['beta']);
    assert.deepEqual(d.lineages.removed, ['rubra']);
    assert.deepEqual(removedItems(before, d).subraces, [
      { slug: 'beta', name: 'Beta' },
    ]);
    assert.deepEqual(removedItems(before, d).lineages, [
      { slug: 'rubra', name: 'Rubra' },
    ]);
  });

  await test('removedTraits: race and kept sub-races only', () => {
    const after = race({
      traits: [trait('Faro')],
      subraces: [{ slug: 'alfa', name: 'Alfa', traits: [] }],
    });
    assert.deepEqual(removedTraits(race(), after), [
      { where: 'race', name: 'Salto' },
      { where: 'sub:alfa', name: 'Rastro' },
    ]);
  });

  await test('affected: direct sheet pointing to something that goes', () => {
    const next = race({
      subraces: [{ slug: 'alfa', name: 'Alfa', traits: [] }],
      lineages: [],
    });
    const hits = findAffected(next, [
      sheet({ id: 'a', raceChoice: { subrace: 'alfa' } }),
      sheet({ id: 'b', raceChoice: { subrace: 'beta' } }),
      sheet({ id: 'c', raceChoice: { evolution: 'ev', lineage: 'rubra' } }),
      sheet({ id: 'd', raceChoice: {} }),
      sheet({
        id: 'e',
        raceChoice: {
          subrace: 'alfa',
          traitOptions: [
            {
              ref: { race: 'tess', subrace: 'alfa', name: 'Rastro' },
              option: 'x',
            },
          ],
        },
      }),
    ]);
    assert.deepEqual(
      hits.map((h) => h.id),
      ['b', 'c', 'e']
    );
    assert.match(hits[0].reasons[0], /beta/);
    assert.equal(hits[1].reasons.length, 1);
    assert.match(hits[2].reasons[0], /Rastro/);
  });

  await test('affected: Mestiço (parent) hybrid traits and options', () => {
    const next = race({
      traits: [trait('Faro')],
      subraces: [{ slug: 'alfa', name: 'Alfa', traits: [trait('Rastro')] }],
    });
    const hits = findAffected(next, [
      sheet({
        id: 'm1',
        relation: 'parent',
        raceChoice: {
          parents: ['tess', 'outra'],
          hybridTraits: [
            { race: 'tess', name: 'Faro' },
            { race: 'tess', name: 'Salto' },
            { race: 'outra', name: 'Qualquer' },
          ],
        },
      }),
      sheet({
        id: 'm2',
        relation: 'parent',
        raceChoice: {
          parents: ['tess'],
          hybridTraits: [{ race: 'tess', subrace: 'beta', name: 'Sombra' }],
          traitOptions: [
            { ref: { race: 'tess', name: 'Faro' }, option: 'x' },
            {
              ref: { race: 'tess', subrace: 'alfa', name: 'Rastro' },
              option: 'y',
            },
          ],
        },
      }),
      sheet({
        id: 'm3',
        relation: 'parent',
        raceChoice: {
          parents: ['tess'],
          hybridTraits: [{ race: 'tess', subrace: 'alfa', name: 'Rastro' }],
        },
      }),
    ]);
    assert.deepEqual(
      hits.map((h) => h.id),
      ['m1', 'm2']
    );
    assert.match(hits[0].reasons.join(' '), /Salto/);
    assert.match(hits[1].reasons.join(' '), /beta/);
  });

  const find = (
    review: ReturnType<typeof buildReview>,
    id: string
  ): IReviewItem | undefined =>
    review.groups.flatMap((g) => g.items).find((i) => i.id === id);

  await test('textDiff: same, word changes, empty sides', () => {
    assert.deepEqual(textDiff('', ''), []);
    assert.deepEqual(textDiff('a b', 'a b'), [{ type: 'same', text: 'a b' }]);
    const parts = textDiff('O lobo corre rápido.', 'O lobo anda rápido.');
    assert.deepEqual(
      parts.map((p) => p.type),
      ['same', 'del', 'add', 'same']
    );
    assert.equal(parts.find((p) => p.type === 'del')?.text, 'corre');
    assert.equal(parts.find((p) => p.type === 'add')?.text, 'anda');
    // Rebuilding either side from the parts gives the original text.
    const rebuild = (kinds: string[]) =>
      parts
        .filter((p) => kinds.includes(p.type))
        .map((p) => p.text)
        .join('');
    assert.equal(rebuild(['same', 'del']), 'O lobo corre rápido.');
    assert.equal(rebuild(['same', 'add']), 'O lobo anda rápido.');
    assert.deepEqual(textDiff('', 'novo'), [{ type: 'add', text: 'novo' }]);
    assert.deepEqual(textDiff('velho', ''), [{ type: 'del', text: 'velho' }]);
  });

  await test('textDiff: hostile 100 KB input stays fast and lossless', () => {
    const unique = (seed: number, n: number) =>
      Array.from({ length: n }, (_, i) => `w${seed * 1e6 + i}`).join(' ');
    const cases: [string, string][] = [
      [unique(1, 12000), unique(2, 12000)], // nothing in common, many words
      ['a '.repeat(50000), 'b '.repeat(50000)],
      [`${'x'.repeat(100000)}`, `${'y'.repeat(100000)}`], // one huge token
      [
        Array.from({ length: 9000 }, (_, i) => `Frase ${i}.`).join(' '),
        Array.from({ length: 9000 }, (_, i) => `Frase ${i * 7}.`).join(' '),
      ],
    ];
    for (const [a, b] of cases) {
      const started = performance.now();
      const parts = textDiff(a, b);
      assert.ok(performance.now() - started < 1000, 'took over 1 s');
      const join = (kinds: string[]) =>
        parts
          .filter((p) => kinds.includes(p.type))
          .map((p) => p.text)
          .join('');
      assert.equal(join(['same', 'del']), a);
      assert.equal(join(['same', 'add']), b);
    }
  });

  await test('review: new, changed, removed and same items', () => {
    const before = race({
      history:
        'Um povo antigo que vive nas montanhas e cuida das cabras, das ovelhas e das grandes aves brancas.',
      traits: [
        {
          name: 'Faro',
          description: 'Sente cheiros a longa distância',
          meta: { type: 'Passiva', range: '10 m' },
        },
        trait('Salto', 'Salta muito alto sem esforço nenhum'),
        trait('Mira'),
      ],
    });
    const after = race({
      history:
        'Um povo antigo que vive nas florestas e cuida das cabras, das ovelhas e das grandes aves brancas.',
      size: 'Grande',
      speed: '9 m',
      traits: [
        {
          name: 'Faro',
          description: 'Sente cheiros a longa distância',
          meta: { type: 'Passiva', range: '20 m' },
        },
        trait('Pulo', 'Salta muito alto sem esforço nenhum'),
        trait('Mira'),
      ],
    });
    const review = buildReview(before, after, []);
    assert.equal(find(review, 'field:size')?.state, 'changed');
    assert.equal(find(review, 'field:speed')?.state, 'new');
    assert.equal(find(review, 'field:name')?.state, 'same');
    assert.equal(find(review, 'field:history')?.state, 'changed');
    assert.ok(find(review, 'field:history')?.detail?.textDiff?.length);
    assert.equal(find(review, 'trait:Faro')?.state, 'changed');
    assert.equal(find(review, 'trait:Mira')?.state, 'same');
    const gone = find(review, 'trait:Salto');
    assert.equal(gone?.state, 'removed');
    assert.match(gone?.hint ?? '', /Pulo/);
    assert.equal(find(review, 'trait:Pulo')?.state, 'new');
    assert.match(find(review, 'trait:Pulo')?.hint ?? '', /Salto/);
    const table = find(review, 'trait:Faro')?.next as { rows: string[][] };
    assert.ok(table.rows.some(([k, v]) => k === 'Alcance' && v === '20 m'));
    assert.equal(
      review.totals.new +
        review.totals.changed +
        review.totals.removed +
        review.totals.same,
      review.groups.flatMap((g) => g.items).length
    );
  });

  await test('review: removed items carry the sheets that use them', () => {
    const before = race();
    const after = race({
      traits: [trait('Faro')],
      subraces: [{ slug: 'alfa', name: 'Alfa', traits: [] }],
      evolutions: [],
      lineages: [],
    });
    const sheets = [
      sheet({ id: 'a', raceChoice: { subrace: 'beta', lineage: 'rubra' } }),
      sheet({ id: 'b', raceChoice: { evolution: 'ev' } }),
      sheet({
        id: 'c',
        raceChoice: {
          subrace: 'alfa',
          traitOptions: [
            {
              ref: { race: 'tess', subrace: 'alfa', name: 'Rastro' },
              option: 'x',
            },
          ],
        },
      }),
      sheet({
        id: 'd',
        relation: 'parent',
        raceChoice: {
          parents: ['tess'],
          hybridTraits: [{ race: 'tess', name: 'Salto' }],
        },
      }),
    ];
    const review = buildReview(before, after, findAffected(after, sheets));
    const ids = (item?: IReviewItem) =>
      item?.blocking?.affected.map((s) => s.id);
    assert.deepEqual(ids(find(review, 'sub:beta')), ['a']);
    assert.deepEqual(ids(find(review, 'lineage:rubra')), ['a']);
    assert.deepEqual(ids(find(review, 'evo:ev')), ['b']);
    assert.deepEqual(ids(find(review, 'sub:alfa:trait:Rastro')), ['c']);
    assert.deepEqual(ids(find(review, 'trait:Salto')), ['d']);
    assert.equal(find(review, 'trait:Faro')?.blocking, undefined);
    assert.deepEqual(find(review, 'sub:beta')?.blocking?.affected[0].reasons, [
      'a sub-raça "beta" some',
    ]);
  });

  await test('review: image group compares url and focus', () => {
    const before = race({
      images: [
        { url: '/api/images/aaaaaaaaaaaaaaaaaaaaaaaa', focus: '10% 20%' },
      ],
      subraces: [
        {
          slug: 'alfa',
          name: 'Alfa',
          traits: [],
          image: { url: 'https://i.ibb.co/x.png', focus: '1% 1%' },
        },
      ],
    });
    const after = race({
      images: [{ url: 'https://i.imgur.com/novo.png', focus: '50% 10%' }],
      subraces: [
        {
          slug: 'alfa',
          name: 'Alfa',
          traits: [],
          image: { url: 'https://i.ibb.co/x.png', focus: '1% 1%' },
        },
      ],
    });
    const review = buildReview(before, after, []);
    const cover = find(review, 'image:race:0');
    assert.equal(cover?.state, 'changed');
    assert.deepEqual(cover?.current, [
      '/api/images/aaaaaaaaaaaaaaaaaaaaaaaa',
      'Foco: 10% 20%',
    ]);
    assert.match(cover?.hint ?? '', /convertida/);
    assert.match(cover?.hint ?? '', /apagada/);
    assert.equal(find(review, 'image:sub:alfa')?.state, 'same');
  });

  await test('review: a race without sub-races (Moogles-like)', () => {
    const text = fs.readFileSync(
      path.join(__dirname, 'fixtures', 'raceDoc', 'sem-subracas.md'),
      'utf8'
    );
    const built = buildRaceDoc(text);
    assert.ok(built.data);
    const next = built.data as TRaceShape;
    const before: TRaceShape = {
      ...next,
      name: 'Solitários',
      summary: 'Frase antiga',
      images: [{ url: 'https://i.ibb.co/moogle.png', focus: '30% 30%' }],
      traits: [trait('Olhar Fixo'), trait('Antiga Magia')],
      subraces: [],
    };
    const review = buildReview(
      before,
      { ...next, summary: 'Frase antiga' },
      []
    );
    assert.equal(
      review.groups.some((g) => g.id.startsWith('sub:')),
      false
    );
    assert.equal(find(review, 'trait:Antiga Magia')?.state, 'removed');
    assert.equal(find(review, 'field:summary')?.state, 'same');
    assert.equal(find(review, 'image:race:0')?.state, 'changed');
    assert.ok(review.groups.some((g) => g.id === 'identity'));
  });

  await test('RaceDocError carries status, reason and details', () => {
    const e = new RaceDocError('x', 409, 'orphans', { affected: [] });
    assert.equal(e.status, 409);
    assert.equal(e.reason, 'orphans');
    assert.deepEqual(e.details, { affected: [] });
    assert.ok(e instanceof Error);
  });

  await test('reserved slugs: importar is blocked', () => {
    assert.equal(isReservedRaceSlug('importar'), true);
    assert.equal(isReservedRaceSlug(' Importar '), true);
    assert.equal(isReservedRaceSlug('elfos'), false);
  });

  await test('art queue never builds a URL with an empty slug', async () => {
    assert.equal(artEndpoint(''), null);
    assert.equal(artEndpoint('  '), null);
    assert.equal(artEndpoint('elfos'), '/api/races/elfos/art');
    const urls: string[] = [];
    const fake = (async (url: string) => {
      urls.push(url);
      return new Response(JSON.stringify({ url: '/api/images/x' }));
    }) as unknown as typeof fetch;
    const job = { where: 'race', url: 'https://i.imgur.com/a.png', label: 'x' };
    const refused = await convertArtJob('', job, fake);
    assert.ok('error' in refused);
    assert.equal(urls.length, 0);
    const ok = await convertArtJob('elfos', job, fake);
    assert.deepEqual(ok, { stored: '/api/images/x' });
    assert.deepEqual(urls, ['/api/races/elfos/art']);
  });

  console.log(`\n${passed} passed`);
}

void main().then(() => process.exit(process.exitCode ?? 0));
