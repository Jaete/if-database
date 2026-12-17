import assert from 'node:assert/strict';
import {
  adventureLabel,
  canCreateAdventure,
  canEditAdventure,
  canReopenAdventure,
  extractTopicTitle,
  parseOverrides,
  parseTopicId,
  validXp,
} from '../lib/adventure';
import {
  MAX_BULK_ADD,
  addSequentially,
  bulkAddMessage,
} from '../lib/adventureFormat';
import { sheetFlags } from '../lib/sheetAccess';

let passed = 0;
const test = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`  ok  ${name}`);
};

test('parseTopicId', () => {
  assert.equal(parseTopicId('123'), 123);
  assert.equal(parseTopicId('999999999'), 999999999);
  assert.equal(parseTopicId(42), 42);
  for (const bad of [
    '0',
    '-1',
    '1.5',
    '1e3',
    '1000000000',
    'abc',
    '',
    ' 1',
    '01',
    null,
    undefined,
    {},
  ])
    assert.equal(parseTopicId(bad), null, String(bad));
});

test('extractTopicTitle', () => {
  const html =
    '<html><head><title>[Aventura] - A Torre &amp; o &quot;Dragão&quot; &#233;pico | Isekai Fantasy</title></head>';
  assert.equal(extractTopicTitle(html), 'A Torre & o "Dragão" épico');
  assert.equal(extractTopicTitle('<title>  </title>'), null);
  assert.equal(extractTopicTitle('sem titulo'), null);
  assert.equal(extractTopicTitle('<title>Simples</title>'), 'Simples');
});

test('adventureLabel', () => {
  assert.equal(adventureLabel(5, 'X'), 'X');
  assert.equal(adventureLabel(5, undefined), 'tópico #5');
});

const admin = { role: 'admin', forumUserId: 1 };
const nar = { role: 'narrator', forumUserId: 2 };
const other = { role: 'narrator', forumUserId: 3 };
const editor = { role: 'editor', forumUserId: 4 };
const viewer = { role: 'viewer', forumUserId: 5 };
const adv = { narratorForumUserId: 2 };

test('permissions', () => {
  assert.ok(canCreateAdventure(admin) && canCreateAdventure(nar));
  assert.ok(!canCreateAdventure(editor) && !canCreateAdventure(viewer));
  assert.ok(!canCreateAdventure(null));
  assert.ok(canEditAdventure(admin, adv));
  assert.ok(canEditAdventure(nar, adv));
  assert.ok(!canEditAdventure(other, adv));
  assert.ok(!canEditAdventure(editor, adv));
  // The adventure's narrator who lost the role no longer edits.
  assert.ok(!canEditAdventure({ role: 'viewer', forumUserId: 2 }, adv));
  assert.ok(!canEditAdventure(null, adv) && !canEditAdventure(nar, null));
  assert.ok(canReopenAdventure(admin));
  assert.ok(!canReopenAdventure(nar) && !canReopenAdventure(editor));
});

test('a narrator is not staff on any sheet (the /xp route stays admin only)', () => {
  assert.equal(sheetFlags('narrator', false).isStaff, false);
  assert.equal(sheetFlags('admin', false).isStaff, true);
});

test('validXp', () => {
  assert.ok(validXp(0) && validXp(100));
  for (const bad of [
    -1,
    1.5,
    NaN,
    Infinity,
    Number.MAX_SAFE_INTEGER + 2,
    '5',
    null,
  ])
    assert.ok(!validXp(bad), String(bad));
});

test('parseOverrides refuses non-id keys, including __proto__', () => {
  const id = 'a'.repeat(24);
  assert.deepEqual({ ...parseOverrides(undefined) }, {});
  assert.deepEqual({ ...parseOverrides({ [id]: 5 }) }, { [id]: 5 });
  assert.ok(Number.isNaN(parseOverrides({ [id]: '5' })![id]));
  assert.equal(parseOverrides(JSON.parse('{"__proto__":{"x":1}}')), null);
  assert.equal(parseOverrides({ constructor: 1 }), null);
  assert.equal(parseOverrides({ abc: 1 }), null);
  assert.equal(parseOverrides([1]), null);
  assert.equal(parseOverrides('x'), null);
});

const atest = async (name: string, fn: () => Promise<void>) => {
  await fn();
  passed += 1;
  console.log(`  ok  ${name}`);
};

void (async () => {
  await atest(
    'addSequentially keeps going after a refusal, in order',
    async () => {
      const seen: string[] = [];
      const items = ['a', 'b', 'c', 'd'].map((id) => ({
        id,
        name: id.toUpperCase(),
      }));
      const out = await addSequentially(items, async (item) => {
        seen.push(item.id);
        if (item.id === 'b') return 'Já está em outra aventura.';
        if (item.id === 'd') throw new Error('boom');
        return null;
      });
      assert.deepEqual(seen, ['a', 'b', 'c', 'd']);
      assert.deepEqual(
        out.added.map((i) => i.id),
        ['a', 'c']
      );
      assert.deepEqual(
        out.failures.map((f) => [f.id, f.message]),
        [
          ['b', 'Já está em outra aventura.'],
          ['d', 'Não foi possível concluir.'],
        ]
      );
    }
  );

  await atest(
    'bulkAddMessage: success, partial and total failure',
    async () => {
      assert.deepEqual(bulkAddMessage(1, []), {
        tone: 'success',
        text: '1 ficha entrou no grupo.',
      });
      assert.equal(bulkAddMessage(3, []).text, '3 fichas entraram no grupo.');
      const f = [{ id: 'b', name: 'Bia', message: 'Em outra aventura.' }];
      const partial = bulkAddMessage(2, f);
      assert.equal(partial.tone, 'error');
      assert.match(partial.text, /^2 de 3 fichas entraram/);
      assert.match(partial.text, /Bia: Em outra aventura\./);
      assert.match(bulkAddMessage(0, f).text, /^Nenhuma ficha entrou/);
      assert.equal(MAX_BULK_ADD, 12);
      // The refetch failed: the outcome still shows, with the warning.
      const stale = bulkAddMessage(2, [], true);
      assert.equal(stale.tone, 'error');
      assert.equal(
        stale.text,
        '2 fichas entraram no grupo. Não foi possível atualizar a lista; recarregue a página.'
      );
      const both = bulkAddMessage(1, f, true);
      assert.match(both.text, /^1 de 2 fichas entraram/);
      assert.match(both.text, /recarregue a página\.$/);
      assert.equal(
        bulkAddMessage(2, f, false).text.includes('recarregue'),
        false
      );
    }
  );

  console.log(`${passed} passed`);
})();
