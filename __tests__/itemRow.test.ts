import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Types } from 'mongoose';

import { itemFieldsOf } from '../services/itemImport.service';
import {
  readItemRow,
  type Field,
  type IItemCategory,
} from '../services/itemTopic.service';

const category = {
  name: 'Espadas',
  slug: 'espadas',
  kind: 'weapon',
  twoHanded: false,
  banner: null,
  description: '',
} as unknown as IItemCategory;

const row = (
  scope: 'v2' | 'legacy',
  fields: Field[],
  headers: string[],
  cells: string[]
) =>
  readItemRow({
    fields,
    headers,
    cells,
    images: [],
    category,
    topic: 't17',
    starAbilities: [],
    rankByRow: false,
    position: 1,
    scope,
    name: cells[0],
  });

const fields: Field[] = ['name', 'damage', 'properties'];
const headers = ['Nome', 'Dano', 'Propriedades'];

test('readItemRow v2: Versátil com dano de duas formas', () => {
  const { item, warnings } = row('v2', fields, headers, [
    'Espada Longa de Aço',
    '1D8+1/1D10 Cortante',
    'Versátil',
  ]);
  assert.deepEqual(warnings, []);
  assert.equal(item.damage?.die, 8);
  assert.equal(item.damage?.bonus, 1);
  assert.equal(item.twoHandDamage?.die, 10);
  assert.deepEqual(item.properties, ['Versátil (1d10)']);
});

test('readItemRow legado: sem a chave twoHandDamage, sem aviso extra', () => {
  const { item, warnings } = row('legacy', fields, headers, [
    'Espada Curta',
    '1D6 Perfurante',
    '',
  ]);
  assert.deepEqual(warnings, []);
  assert.equal(item.damage?.die, 6);
  assert.ok(!('twoHandDamage' in item));
  assert.equal(item.slug, 'espada-curta');
});

test('readItemRow: dano ilegível avisa e a linha segue', () => {
  const { item, warnings } = row('v2', fields, headers, [
    'Cajado',
    'muito',
    '',
  ]);
  assert.equal(item.damage, null);
  assert.deepEqual(
    warnings.map((w) => w.type),
    ['unparsed-damage']
  );
});

test('itemFieldsOf: campos geridos, ícone inicial e 2ª forma', () => {
  const { item } = row('v2', fields, headers, [
    'Espada Longa de Aço',
    '1D8+1/1D10 Cortante',
    'Versátil',
  ]);
  const id = new Types.ObjectId();
  const { managed, initial, built } = itemFieldsOf(
    item,
    undefined,
    id,
    undefined,
    't17:espadas:espada-longa-de-aco'
  );
  assert.equal(built, null);
  assert.equal(managed.categoryId, id);
  assert.equal(managed.shop, 't17');
  assert.equal(managed.categoryKey, 't17:espadas');
  assert.equal(managed.enhancementBonus, 1);
  const weapon = managed.weapon as { twoHand?: { die: number } };
  assert.equal(weapon.twoHand?.die, 10);
  assert.equal(
    (managed.source as { key: string }).key,
    't17:espadas:espada-longa-de-aco'
  );
  assert.deepEqual(initial, { icon: null, curatedFields: [] });
});
