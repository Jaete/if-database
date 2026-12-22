/** Message filter of the adventure panel (forum -> panel live updates). */
import assert from 'node:assert/strict';
import { isForumAdventureChange } from '../lib/embedHost';

const FORUM = 'https://forum.test';
const parent = {};
const good = {
  origin: FORUM,
  source: parent,
  data: {
    source: 'ifdb-forum',
    type: 'forum:adventure-changed',
    topicId: 990001,
  },
};
const check = (patch: Record<string, unknown>, topic = 990001) =>
  isForumAdventureChange({ ...good, ...patch }, FORUM, parent, topic);
const data = (patch: Record<string, unknown>) => ({
  data: { ...good.data, ...patch },
});

assert.equal(check({}), true, 'valid message');
assert.equal(check({ origin: 'https://evil.test' }), false, 'wrong origin');
assert.equal(check({ source: {} }), false, 'not window.parent');
assert.equal(check({ source: null }), false, 'null source');
assert.equal(check(data({ source: 'ifdb-embed' })), false, 'wrong marker');
assert.equal(check(data({ type: 'embed:adventure-changed' })), false, 'type');
assert.equal(check(data({ topicId: 990002 })), false, 'other topic');
assert.equal(check(data({ topicId: '990001' })), false, 'topic as string');
assert.equal(check({ data: null }), false, 'no data');
assert.equal(check({ data: 'x' }), false, 'string data');
assert.equal(
  isForumAdventureChange(good, undefined, parent, 990001),
  false,
  'no forum origin configured'
);
assert.equal(
  isForumAdventureChange({ ...good, source: undefined }, FORUM, undefined, 1),
  false,
  'no parent'
);
console.log('embedHost: ok');
