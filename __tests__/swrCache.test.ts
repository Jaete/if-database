import assert from 'node:assert/strict';
import { createByteCache } from '../lib/byteCache';
import { swr } from '../lib/swrCache';

const tick = () => new Promise((resolve) => setImmediate(resolve));

async function main() {
  let time = 0;
  let calls = 0;
  let next: string | null = 'a';
  const get = (key = 'k') =>
    swr(
      key,
      10,
      async () => {
        calls += 1;
        return next;
      },
      () => time
    );

  assert.deepEqual(await Promise.all([get(), get()]), ['a', 'a']);
  assert.equal(calls, 1, 'concurrent misses share one load');

  next = 'b';
  time = 5;
  assert.equal(await get(), 'a');
  assert.equal(calls, 1, 'fresh values are not reloaded');

  time = 20;
  assert.equal(await get(), 'a', 'stale value is served at once');
  await tick();
  assert.equal(await get(), 'b', 'and replaced in the background');

  next = null;
  assert.equal(await get('gone'), null);
  next = 'c';
  assert.equal(await get('gone'), 'c', '"not found" is not kept');

  await assert.rejects(
    swr('fail', 10, async () => {
      throw new Error('x');
    })
  );
  assert.equal(await swr('fail', 10, async () => 1), 1);

  const cache = createByteCache<string>(5, (value) => value.length);
  cache.set('1:a', 'aa');
  cache.set('2:a', 'bb');
  cache.get('1:a');
  cache.set('3:a', 'cc');
  assert.equal(cache.get('2:a'), undefined, 'least recently used leaves');
  assert.equal(cache.get('1:a'), 'aa');
  cache.set('big', 'xxxxxx');
  assert.equal(cache.get('big'), undefined);
  cache.deletePrefix('1:');
  assert.equal(cache.get('1:a'), undefined);
  assert.equal(cache.get('3:a'), 'cc');

  console.log('swrCache: ok');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
