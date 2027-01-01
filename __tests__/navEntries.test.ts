/** Menu compartilhado: quais grupos e links cada combinação de permissões vê. */
import assert from 'node:assert/strict';
import { isNavGroup, navEntriesFor, type INavFlags } from '../lib/navEntries';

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

const BASE_KEYS = ['mundo', 'personagens', 'compendio', 'conta'];
const groupsOf = (flags?: INavFlags | null) =>
  navEntriesFor(flags).filter(isNavGroup);
const adminHrefs = (flags: INavFlags) =>
  groupsOf(flags)
    .find((group) => group.key === 'admin')
    ?.items.map((item) => item.href) ?? [];

test('sem sessão ou sem permissão não há Administração', () => {
  for (const flags of [undefined, null, {}]) {
    assert.deepEqual(
      groupsOf(flags).map((group) => group.key),
      BASE_KEYS
    );
  }
});

test('Início vem primeiro e não é grupo', () => {
  const [first] = navEntriesFor();
  assert.equal(isNavGroup(first), false);
  assert.deepEqual(first, { href: '/', label: 'Início' });
});

test('Divindades fica no topo do menu, sem repetir em Mundo', () => {
  const [, second] = navEntriesFor();
  assert.deepEqual(second, { href: '/pantheon', label: 'Divindades' });
  assert.ok(
    groupsOf().every((group) =>
      group.items.every((item) => item.href !== '/pantheon')
    )
  );
});

test('cada permissão libera só os seus links, na ordem do menu', () => {
  const links: [keyof INavFlags, string[]][] = [
    ['canManageAdventures', ['/aventuras']],
    ['canSeeLinkedAccounts', ['/contas-vinculadas']],
    ['canEditPortal', ['/cms/portal', '/cms/inicio']],
    ['canManageMedals', ['/cms/medalhas']],
  ];
  for (let mask = 0; mask < 16; mask += 1) {
    const on = links.filter((_, index) => mask & (1 << index));
    const flags = Object.fromEntries(on.map(([flag]) => [flag, true]));
    assert.deepEqual(
      adminHrefs(flags),
      on.flatMap(([, hrefs]) => hrefs)
    );
    assert.equal(groupsOf(flags).length, on.length ? 5 : 4);
  }
});

process.exit(failed ? 1 : 0);
