/** Contrato de mensagens com o fórum: quem pode pedir o desfazer. */
import assert from 'node:assert/strict';
import { parseUndoMessage, postMedalMessage } from '../lib/medalMessages';

const forum = 'https://forum.test';
const parent = {};
const data = { type: 'ifdb:medals', action: 'undo', medalId: 'abc' };
const parse = (over: object) =>
  parseUndoMessage(
    { origin: forum, source: parent, data, ...over },
    forum,
    parent
  );

assert.equal(parse({}), 'abc');
assert.equal(parse({ origin: 'https://evil.test' }), null);
assert.equal(parse({ source: {} }), null);
assert.equal(parse({ data: { ...data, type: 'x' } }), null);
assert.equal(parse({ data: { ...data, action: 'grant' } }), null);
assert.equal(parse({ data: { ...data, medalId: 3 } }), null);
assert.equal(parse({ data: null }), null);
console.log('  ok  só aceita o desfazer do fórum');

const sent: [unknown, string][] = [];
const fakeWindow = {
  parent: {
    postMessage: (m: unknown, o: string) => sent.push([m, o]),
  },
};
Object.assign(globalThis, { window: fakeWindow });
postMedalMessage('', { event: 'ready' });
assert.equal(sent.length, 0);
postMedalMessage(forum, { event: 'close' });
assert.deepEqual(sent, [[{ type: 'ifdb:medals', event: 'close' }, forum]]);
console.log('  ok  envia só para a origem do fórum, nunca *');
