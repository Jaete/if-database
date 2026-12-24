/**
 * Papéis, grupos do fórum e regra de sincronização do narrador. Puro:
 * `npm run test:roles`.
 */
import assert from 'node:assert/strict';
import {
  canEditCatalog,
  canModerateSheets,
  canNarrate,
  canSeeLinkedAccounts,
  isStaff,
  parseRole,
  ROLES,
  roleLabel,
} from '../lib/roles';
import {
  isLocalAccount,
  narratorGroupId,
  parseForumGroupIds,
  recognizedGroupIds,
  syncedRole,
  syncNarratorRoleWith,
  type SyncAccount,
} from '../lib/forumGroups';

let failed = 0;
const test = (name: string, fn: () => void) => {
  try {
    fn();
    console.log(`  ok  ${name}`);
  } catch (e) {
    failed += 1;
    console.error(`FAIL  ${name}\n`, e);
  }
};

const table: Record<string, [boolean, boolean, boolean, boolean]> = {
  // role: [isStaff, canEditCatalog, canModerateSheets, canNarrate]
  admin: [true, true, true, true],
  editor: [true, true, true, false],
  narrator: [false, false, false, true],
  viewer: [false, false, false, false],
};

test('capabilities per role', () => {
  assert.deepEqual([...ROLES].sort(), Object.keys(table).sort());
  for (const [role, [s, c, m, n]] of Object.entries(table)) {
    assert.equal(isStaff(role), s, `isStaff ${role}`);
    assert.equal(canEditCatalog(role), c, `canEditCatalog ${role}`);
    assert.equal(canModerateSheets(role), m, `canModerateSheets ${role}`);
    assert.equal(canNarrate(role), n, `canNarrate ${role}`);
    assert.equal(canSeeLinkedAccounts(role), role === 'admin', role);
  }
});

test('unknown / empty role has no power', () => {
  for (const role of [undefined, null, '', 'root', 'Admin', 'ADMIN']) {
    assert.equal(isStaff(role), false);
    assert.equal(canEditCatalog(role), false);
    assert.equal(canModerateSheets(role), false);
    assert.equal(canNarrate(role), false);
    assert.equal(parseRole(role), null);
  }
  assert.equal(parseRole('narrator'), 'narrator');
});

const page = (ids: number[]) =>
  ids
    .map(
      (id) =>
        `<div id="group-g${id}" class="message-block"><strong>Grupo ${id}</strong></div>`
    )
    .join('\n');

test('parses group ids', () => {
  assert.deepEqual(parseForumGroupIds(page([5])), [5]);
  assert.deepEqual(parseForumGroupIds(page([5, 3, 2])), [5, 3, 2]);
  assert.deepEqual(parseForumGroupIds(page([5, 5])), [5]);
  assert.deepEqual(parseForumGroupIds('<html>sem grupos</html>'), []);
});

test('does not confuse similar ids or text', () => {
  assert.deepEqual(parseForumGroupIds('<a href="#group-g3">x</a>'), []);
  assert.deepEqual(parseForumGroupIds('<div id="xgroup-g3"></div>'), []);
});

test('sync decision', () => {
  assert.equal(syncedRole('viewer', false, [5, 3], 3), 'narrator');
  assert.equal(syncedRole('viewer', false, [5], 3), 'viewer');
  assert.equal(syncedRole('narrator', false, [5], 3), 'viewer');
  assert.equal(syncedRole('narrator', false, [5, 3], 3), 'narrator');
  assert.equal(syncedRole('viewer', false, [7], 7), 'narrator');
});

test('sync never touches admin/editor/local/unknown', () => {
  for (const role of ['admin', 'editor', 'root']) {
    assert.equal(syncedRole(role, false, [3], 3), role);
    assert.equal(syncedRole(role, false, [5], 3), role);
  }
  assert.equal(syncedRole('viewer', true, [3], 3), 'viewer');
  assert.equal(syncedRole('narrator', true, [5], 3), 'narrator');
});

test('sync keeps role when groups could not be read', () => {
  assert.equal(syncedRole('narrator', false, null, 3), 'narrator');
  assert.equal(syncedRole('viewer', false, null, 3), 'viewer');
});

test('page with groups but without g3 demotes; page without groups is a failed read', () => {
  assert.equal(syncedRole('narrator', false, [5], 3), 'viewer');
  assert.equal(recognizedGroupIds('<html>erro</html>'), null);
  assert.deepEqual(recognizedGroupIds(page([5])), [5]);
  const groups = recognizedGroupIds('<html>erro</html>');
  assert.equal(syncedRole('narrator', false, groups, 3), 'narrator');
});

test('narratorGroupId env handling', () => {
  const old = process.env.FORUM_NARRATOR_GROUP_ID;
  try {
    delete process.env.FORUM_NARRATOR_GROUP_ID;
    assert.equal(narratorGroupId(), 3);
    for (const bad of ['abc', '0', '-2', '1.5', '']) {
      process.env.FORUM_NARRATOR_GROUP_ID = bad;
      assert.equal(narratorGroupId(), 3, bad);
    }
    process.env.FORUM_NARRATOR_GROUP_ID = '7';
    assert.equal(narratorGroupId(), 7);
  } finally {
    if (old === undefined) delete process.env.FORUM_NARRATOR_GROUP_ID;
    else process.env.FORUM_NARRATOR_GROUP_ID = old;
  }
});

test('roleLabel', () => {
  assert.equal(roleLabel('admin'), 'Administrador');
  assert.equal(roleLabel('editor'), 'Editor');
  assert.equal(roleLabel('narrator'), 'Narrador');
  assert.equal(roleLabel('viewer'), 'Membro');
});

test('conta_local rule', () => {
  assert.equal(isLocalAccount({ role: 'admin' }), true);
  assert.equal(isLocalAccount({ role: 'editor' }), true);
  assert.equal(isLocalAccount({ role: 'viewer', password: 'x' }), true);
  assert.equal(isLocalAccount({ role: 'viewer' }), false);
  assert.equal(isLocalAccount({ role: 'narrator' }), false);
});

const makeDeps = (groups: number[] | null, modified = 1) => {
  const calls = { reads: [] as number[], updates: [] as unknown[][] };
  return {
    calls,
    deps: {
      readGroups: async (id: number) => {
        calls.reads.push(id);
        return groups;
      },
      updateRole: async (id: unknown, expected: string, next: string) => {
        calls.updates.push([id, expected, next]);
        return modified;
      },
    },
  };
};
const acc = (over: Partial<SyncAccount> = {}): SyncAccount => ({
  _id: 'a1',
  role: 'viewer',
  forumUserId: 9,
  ...over,
});
const asyncTest = (name: string, fn: () => Promise<void>) => {
  pending.push(
    fn().then(
      () => console.log(`  ok  ${name}`),
      (e) => {
        failed += 1;
        console.error(`FAIL  ${name}\n`, e);
      }
    )
  );
};
const pending: Promise<void>[] = [];

asyncTest('unverified never promotes and does not even read', async () => {
  const { deps, calls } = makeDeps([5, 3]);
  assert.equal(await syncNarratorRoleWith(acc(), 'unverified', deps), 'viewer');
  assert.equal(calls.reads.length, 0);
  assert.equal(calls.updates.length, 0);
});

asyncTest('unverified demotes a narrator using the stored id', async () => {
  const { deps, calls } = makeDeps([5]);
  const r = await syncNarratorRoleWith(
    acc({ role: 'narrator' }),
    'unverified',
    deps
  );
  assert.equal(r, 'viewer');
  assert.deepEqual(calls.reads, [9]);
  assert.deepEqual(calls.updates, [['a1', 'narrator', 'viewer']]);
});

asyncTest('unverified keeps a narrator who is still in the group', async () => {
  const { deps, calls } = makeDeps([5, 3]);
  const r = await syncNarratorRoleWith(
    acc({ role: 'narrator' }),
    'unverified',
    deps
  );
  assert.equal(r, 'narrator');
  assert.equal(calls.updates.length, 0);
});

asyncTest('verified promotes and demotes', async () => {
  let m = makeDeps([5, 3]);
  assert.equal(
    await syncNarratorRoleWith(acc(), 'verified', m.deps),
    'narrator'
  );
  assert.deepEqual(m.calls.updates, [['a1', 'viewer', 'narrator']]);
  m = makeDeps([5]);
  assert.equal(
    await syncNarratorRoleWith(acc({ role: 'narrator' }), 'verified', m.deps),
    'viewer'
  );
});

asyncTest('does not touch admin/editor/password/no forum id', async () => {
  for (const mode of ['verified', 'unverified'] as const) {
    for (const over of [
      { role: 'admin' },
      { role: 'editor' },
      { password: 'hash' },
      { forumUserId: null },
    ]) {
      const { deps, calls } = makeDeps([3]);
      const a = acc(over);
      assert.equal(await syncNarratorRoleWith(a, mode, deps), a.role);
      assert.equal(calls.reads.length + calls.updates.length, 0);
    }
  }
});

asyncTest('role filter: 0 modified keeps the current role', async () => {
  const { deps, calls } = makeDeps([5, 3], 0);
  assert.equal(await syncNarratorRoleWith(acc(), 'verified', deps), 'viewer');
  assert.deepEqual(calls.updates, [['a1', 'viewer', 'narrator']]);
});

asyncTest('failed read (null) keeps role', async () => {
  const { deps, calls } = makeDeps(null);
  assert.equal(
    await syncNarratorRoleWith(acc({ role: 'narrator' }), 'verified', deps),
    'narrator'
  );
  assert.equal(calls.updates.length, 0);
});

void Promise.all(pending).then(() => {
  if (failed) {
    console.error(`${failed} falhou`);
    process.exit(1);
  }
});
