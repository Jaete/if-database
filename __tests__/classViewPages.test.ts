import assert from 'node:assert/strict';
import { isSpellList, pageOfTab, rulesCount } from '../lib/classView/pages';
import type { IClassView, IClassViewList } from '../lib/classView/types';

const view = (sharedRules: string[], lists: IClassViewList[] = []) =>
  ({ sharedRules, lists, stances: [] }) as unknown as IClassView;

const list = (id: string, extra: Partial<IClassViewList>): IClassViewList => ({
  id,
  name: id,
  items: [],
  ...extra,
});

assert.equal(rulesCount(view([])), 0);
assert.equal(rulesCount(view(['Um.', 'Dois.', 'Três.'])), 3);
assert.equal(rulesCount(view(['## Vida\nTexto.', 'Mais.', '## CI\nX.'])), 2);
// A subtitle and a table (the converted mana lines) keep it a paragraph count.
assert.equal(
  rulesCount(view(['Um.', '### Mana\n\n| a |\n|---|\n| 1 |', 'Dois.'])),
  2
);

assert.ok(isSpellList(list('a', { linked: true })));
assert.ok(isSpellList(list('b', { kind: 'magias' })));
assert.ok(isSpellList(list('c', { items: [{ spell: 'x' } as never] })));
assert.ok(!isSpellList(list('d', { kind: 'habilidades' })));

const v = view([], [list('s', { linked: true }), list('h', {})]);
assert.equal(pageOfTab(v, 'tec'), 'tecnicas');
assert.equal(pageOfTab(v, 'l.s'), 'magias');
assert.equal(pageOfTab(v, 'l.h'), 'habilidades');
for (const tab of ['base', 'arq', 'tal']) {
  assert.equal(pageOfTab(v, tab), 'habilidades');
}

console.log('classViewPages ok');
