/**
 * Espelho extra[id] × campos tipados (alcance, propriedades, quantidade).
 * `npm run test:items`.
 */
import assert from 'node:assert/strict';
import { cleanItemExtra, isExtraColumn } from '../lib/itemCatalog';
import type { IColumnDef } from '../lib/itemColumns';
import { ItemInputError } from '../lib/itemCatalog';
import { mirrorTypedColumns } from '../services/itemMirror';

const def = (
  id: string,
  label: string,
  role: IColumnDef['role'],
  type: IColumnDef['type'] = 'text'
): IColumnDef => ({
  id,
  label,
  role,
  type,
  required: role === 'name',
  table: true,
  sortable: true,
  filterable: false,
  searchable: true,
});

const v2 = {
  properties: ['Munição'],
  columnDefs: [
    def('nome', 'Nome', 'name'),
    def('alc', 'Alcance', 'range'),
    def('prop', 'Propriedades', 'properties'),
    def('qtd', 'Quantidade', 'packSize', 'number'),
    def('obs', 'Obs', null),
  ],
};
const legacy = {
  columnDefs: [def('nome', 'Nome', 'name'), def('obs', 'Obs', null)],
};
const weapon = { damage: { raw: 'd8' }, range: '10m' };
const current = {
  extra: { alc: '10m', prop: 'Leve', qtd: 5 },
  weapon,
  properties: ['Leve', 'Munição'],
  packSize: 5,
};

// extra[range] edited → weapon.range
let clean: Record<string, unknown> = {
  extra: { alc: '30m', prop: 'Leve', qtd: 5 },
};
mirrorTypedColumns(v2, clean, current);
assert.equal((clean.weapon as { range: string }).range, '30m');
// cleared → null
clean = { extra: { prop: 'Leve', qtd: 5 } };
mirrorTypedColumns(v2, clean, current);
assert.equal((clean.weapon as { range: string | null }).range, null);
// no weapon → untouched
clean = { extra: { alc: '30m', prop: 'Leve', qtd: 5 } };
mirrorTypedColumns(v2, clean, { ...current, weapon: null });
assert.equal('weapon' in clean, false);

// extra[properties] edited → item.properties (category ones kept)
clean = { extra: { alc: '10m', prop: 'Pesada, Leve', qtd: 5 } };
mirrorTypedColumns(v2, clean, current);
assert.deepEqual(clean.properties, ['Pesada', 'Leve', 'Munição']);

// packSize: valid, invalid, cleared
clean = { extra: { alc: '10m', prop: 'Leve', qtd: 12 } };
mirrorTypedColumns(v2, clean, current);
assert.equal(clean.packSize, 12);
for (const bad of [0, -3, 2.5, 'abc']) {
  clean = { extra: { alc: '10m', prop: 'Leve', qtd: bad } };
  assert.throws(
    () => mirrorTypedColumns(v2, clean, current),
    ItemInputError,
    String(bad)
  );
}
clean = { extra: { alc: '10m', prop: 'Leve' } };
mirrorTypedColumns(v2, clean, current);
assert.equal(clean.packSize, null);

// only the typed field changed → extra follows it
clean = { packSize: 8, extra: { ...current.extra } };
mirrorTypedColumns(v2, clean, current);
assert.equal((clean.extra as Record<string, unknown>).qtd, 8);
clean = { packSize: null, extra: { ...current.extra } };
mirrorTypedColumns(v2, clean, current);
assert.equal('qtd' in (clean.extra as object), false);

// both changed → the extra cell wins
clean = { packSize: 8, extra: { ...current.extra, qtd: 9 } };
mirrorTypedColumns(v2, clean, current);
assert.equal(clean.packSize, 9);

// nothing changed → nothing touched
clean = { extra: { ...current.extra } };
mirrorTypedColumns(v2, clean, current);
assert.deepEqual(Object.keys(clean), ['extra']);

// create: filled cell derives, empty one is "not informed"
clean = { extra: { qtd: 6 } };
mirrorTypedColumns(v2, clean, null);
assert.equal(clean.packSize, 6);
assert.equal('properties' in clean, false);

// legacy categories: unchanged
clean = { extra: { obs: 'x' }, packSize: 3 };
mirrorTypedColumns(legacy, clean, { extra: {}, packSize: null });
assert.deepEqual(clean, { extra: { obs: 'x' }, packSize: 3 });

// mirrored columns are accepted by the extra cleaner
assert.deepEqual(cleanItemExtra(v2, { alc: '30m', qtd: 12 }, { alc: '10m' }), {
  alc: '30m',
  qtd: 12,
});
assert.equal(isExtraColumn(def('i', 'Imagem', 'image')), false);
assert.equal(isExtraColumn(def('p', 'Preço', 'price')), false);

console.log('itemMirror: ok');
