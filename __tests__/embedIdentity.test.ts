import assert from 'node:assert/strict';
import { isHostMessage, parseHelloUserId } from '../hooks/useEmbedIdentity';

const parent = {};
const ok = {
  origin: 'https://f',
  source: parent,
  data: { source: 'ifdb-embed' },
};
assert.equal(isHostMessage(ok, 'https://f', parent), true);
assert.equal(
  isHostMessage({ ...ok, origin: 'https://x' }, 'https://f', parent),
  false
);
assert.equal(isHostMessage({ ...ok, source: {} }, 'https://f', parent), false);
assert.equal(isHostMessage({ ...ok, data: null }, 'https://f', parent), false);
assert.equal(
  isHostMessage({ ...ok, data: { source: 'x' } }, 'https://f', parent),
  false
);
assert.equal(parseHelloUserId({ user: { forumUserId: '12' } }), 12);
assert.equal(parseHelloUserId({ user: null }), null);
assert.equal(parseHelloUserId({}), null);
assert.equal(parseHelloUserId({ user: { forumUserId: 'abc' } }), null);
console.log('embedIdentity ok');
