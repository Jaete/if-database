import assert from 'node:assert/strict';
import { fingerprintOf } from '../services/itemImportRun';
import type { IImportReport } from '../services/itemImport.service';

let failed = false;
const test = (name: string, fn: () => void) => {
  try {
    fn();
    console.log(`  ok  ${name}`);
  } catch (error) {
    failed = true;
    console.error(`FAIL  ${name}\n`, error);
  }
};

const entity = (details: unknown[]) => ({ details });
const make = (
  items: unknown[],
  columns: unknown[] = [],
  blockedShops: { id: string }[] = []
) =>
  ({
    blockedShops,
    categories: entity([]),
    effects: entity([]),
    items: entity(items),
    columns,
  }) as unknown as IImportReport;

const detail = (key: string, status: string, after = 'a') => ({
  status,
  key,
  name: key,
  group: 'g',
  changes: [
    { field: 'name', label: 'Nome', before: '', after, protected: false },
  ],
});

test('mesma entrada, mesmo hash (ordem das chaves não importa)', () => {
  const a = make([detail('x', 'created')], [{ key: 'k', columns: [] }]);
  const b = make(
    [
      {
        changes: [
          {
            protected: false,
            after: 'a',
            before: '',
            label: 'N',
            field: 'name',
          },
        ],
        key: 'x',
        status: 'created',
      },
    ],
    [{ columns: [], key: 'k' }]
  );
  assert.equal(fingerprintOf(a), fingerprintOf(b));
});

test('status, chave, campo ou colunas diferentes mudam o hash', () => {
  const base = fingerprintOf(make([detail('x', 'created')]));
  assert.notEqual(base, fingerprintOf(make([detail('x', 'updated')])));
  assert.notEqual(base, fingerprintOf(make([detail('y', 'created')])));
  assert.notEqual(base, fingerprintOf(make([detail('x', 'created', 'b')])));
  assert.notEqual(
    base,
    fingerprintOf(make([detail('x', 'created')], [{ key: 'k' }]))
  );
});

test('só as lojas bloqueadas mudando já muda o hash', () => {
  const base = fingerprintOf(make([detail('x', 'created')]));
  const blocked = fingerprintOf(
    make([detail('x', 'created')], [], [{ id: 't20' }])
  );
  assert.notEqual(base, blocked);
  assert.equal(
    blocked,
    fingerprintOf(make([detail('x', 'created')], [], [{ id: 't20' }]))
  );
});

if (failed) process.exit(1);
