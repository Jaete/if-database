/**
 * Itens na ficha contra o banco REAL, só em fichas temporárias
 * (`description: 'zz-sheetitems-test'`). Lê o catálogo (nunca o altera). Roda
 * com `ALLOW_DB_TESTS=1 npm run test:sheetitems:db`; sem a variável, recusa. As
 * fichas e a auditoria delas são apagadas antes e depois.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import { Types } from 'mongoose';
import { connectDB } from '../lib/db';

if (process.env.ALLOW_DB_TESTS !== '1') {
  console.error('Recusado: este teste grava no banco. Use ALLOW_DB_TESTS=1.');
  process.exit(1);
}

interface ICopyDoc {
  itemId: string;
  snapshot: { name: string; slots: string[]; packSize: number | null };
  refine: number;
  customName?: string;
  qty: number;
}
interface IEq {
  gil?: number;
  hand: ICopyDoc;
  head: ICopyDoc;
  inventory: ICopyDoc[];
}

let passed = 0;
const test = async (name: string, fn: () => unknown | Promise<unknown>) => {
  try {
    await fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (error) {
    console.error(`FAIL  ${name}\n`, error);
    process.exitCode = 1;
  }
};

const MARK = 'zz-sheetitems-test';
const OWNER_ID = 987654322;
const staff = {
  username: 'staff-teste',
  forumUserId: 1,
  role: 'admin',
  isStaff: true,
  isOwner: false,
};

async function main() {
  await connectDB();
  const { default: Player } = await import('../db/players/players');
  const { default: Audit } = await import('../db/sheetAudit/sheetAudits');
  const { default: Item } = await import('../db/items/items');
  const edit = await import('../services/sheetEdit');
  const ps = await import('../services/player.service');
  const levelUp = await import('../services/levelUp.service');
  const access = await import('../lib/sheetAccess');
  const { readSlot, readInventory } = await import('../lib/sheetItems');

  const ids = new Set<string>();
  const cleanup = async () => {
    const found = await Player.find({ description: MARK }).select('_id').lean();
    for (const p of found) ids.add(String(p._id));
    await Audit.deleteMany({ playerId: { $in: [...ids] } });
    await Player.deleteMany({ description: MARK });
  };
  for (const sig of ['SIGINT', 'SIGTERM'] as const) {
    process.on(sig, () => void cleanup().finally(() => process.exit(130)));
  }
  await cleanup();

  const make = async (extra: Record<string, unknown> = {}) => {
    const p = await Player.create({
      slug: `zz-items-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
      name: 'Teste Itens',
      race: 'Humano',
      gender: 'x',
      class: 'Teste',
      description: MARK,
      ownerForumUserId: OWNER_ID,
      ownerUsername: 'dona-teste',
      level: 1,
      ...extra,
    } as never);
    const id = String((p as unknown as { _id: unknown })._id);
    ids.add(id);
    return { id, slug: (p as unknown as { slug: string }).slug };
  };
  const stored = async (id: string) =>
    (await Player.findById(id).lean()) as unknown as {
      equipment?: Record<string, unknown>;
    };
  const loadedAt = async (id: string) =>
    (await Player.findById(id).lean<{
      updatedAt: Date;
    }>())!.updatedAt.toISOString();
  const put = async (id: string, equipment: Record<string, unknown>) =>
    edit.staffEditSheet(
      id,
      { fields: { equipment }, updatedAt: await loadedAt(id) },
      staff
    );
  const refused = async (p: Promise<unknown>, pattern: RegExp) =>
    assert.rejects(p, (error) => {
      assert.equal((error as { name?: string }).name, 'SheetEditError');
      assert.equal((error as { status?: number }).status, 400);
      assert.match((error as Error).message, pattern);
      return true;
    });

  // Itens reais do catálogo (só leitura).
  const one = async (query: Record<string, unknown>) => {
    const item = await Item.findOne({ offShop: { $ne: true }, ...query }).lean<{
      _id: unknown;
      name: string;
    }>();
    assert.ok(item, `catálogo sem item para ${JSON.stringify(query)}`);
    return { id: String(item._id), name: item.name };
  };
  const sword = await one({ kind: 'weapon', twoHanded: false, slots: 'hand' });
  const bow = await one({ kind: 'weapon', twoHanded: true });
  const shield = await one({ kind: 'shield' });
  const light = await one({
    kind: 'weapon',
    twoHanded: false,
    slots: 'hand',
    properties: { $not: /^vers/i },
  });
  const versatile = await one({
    kind: 'weapon',
    twoHanded: false,
    properties: /^vers/i,
  });
  const armor = await one({ kind: 'armor', slots: 'torso' });
  const potion = await one({ kind: 'consumable' });
  const ammo = await one({ kind: 'ammo', packSize: { $gt: 1 } });
  const service = await one({ kind: 'service' });

  try {
    await test('staff equips: the snapshot comes from the server, not the client', async () => {
      const { id } = await make();
      await put(id, {
        hand: {
          itemId: sword.id,
          refine: 3,
          customName: ' Aurora ',
          snapshot: { name: 'FORJADO', tier: 'S', slots: ['head'] },
        },
      });
      const eq = (await stored(id)).equipment as unknown as IEq;
      assert.equal(eq.hand.itemId, sword.id);
      assert.equal(eq.hand.snapshot.name, sword.name);
      assert.equal(eq.hand.refine, 3);
      assert.equal(eq.hand.customName, 'Aurora');
      assert.ok(Array.isArray(eq.hand.snapshot.slots));
      assert.ok(eq.hand.snapshot.slots.includes('hand'));
    });

    await test('a slot the item does not allow is refused', async () => {
      const { id } = await make();
      await refused(
        put(id, { head: { itemId: sword.id } }),
        /não cabe em Cabeça/
      );
      await refused(
        put(id, { hand: { itemId: armor.id } }),
        /não cabe em Mão principal/
      );
      assert.equal((await stored(id)).equipment?.head, undefined);
    });

    await test('two-handed: only the main hand, and the off hand must be empty', async () => {
      const { id } = await make();
      await refused(
        put(id, { offhand: { itemId: bow.id } }),
        /não cabe em Mão secundária/
      );
      await refused(
        put(id, { hand: { itemId: bow.id }, offhand: { itemId: shield.id } }),
        /duas mãos/
      );
      await put(id, { hand: { itemId: bow.id }, offhand: null });
      assert.equal(readSlot((await stored(id)).equipment?.hand).kind, 'copy');
    });

    await test('two weapons: a non-versatile one-hander goes off hand, versatile does not', async () => {
      const { id } = await make();
      await refused(
        put(id, { offhand: { itemId: versatile.id } }),
        /não cabe em Mão secundária/
      );
      await put(id, {
        hand: { itemId: sword.id },
        offhand: { itemId: light.id },
      });
      const eq = (await stored(id)).equipment as unknown as IEq & {
        offhand: ICopyDoc;
      };
      assert.equal(eq.offhand.itemId, light.id);
    });

    await test('inventory: equippable items (refined, named) are accepted', async () => {
      const { id } = await make();
      await put(id, {
        inventory: [
          { itemId: sword.id, qty: 1 },
          { itemId: sword.id, qty: 1, refine: 2, customName: 'Reserva' },
          { itemId: armor.id, qty: 1 },
        ],
      });
      const eq = (await stored(id)).equipment as unknown as IEq;
      assert.equal(eq.inventory.length, 3);
      assert.equal(eq.inventory[1].refine, 2);
      assert.equal(eq.inventory[1].customName, 'Reserva');
    });

    await test('refine: integer 0..9 and only on equippable items', async () => {
      const { id } = await make();
      await refused(
        put(id, { hand: { itemId: sword.id, refine: 10 } }),
        /refino/i
      );
      await refused(
        put(id, { hand: { itemId: sword.id, refine: 2.5 } }),
        /refino/i
      );
      await refused(
        put(id, { inventory: [{ itemId: potion.id, qty: 1, refine: 1 }] }),
        /não tem refino/
      );
      await put(id, { hand: { itemId: sword.id, refine: 9 } });
      assert.equal(
        (
          readSlot((await stored(id)).equipment?.hand) as {
            copy: { refine: number };
          }
        ).copy.refine,
        9
      );
    });

    await test('inventory: quantity ≥ 1 integer, 0 drops the line, service and unknown item refused', async () => {
      const { id } = await make();
      await refused(
        put(id, { inventory: [{ itemId: potion.id, qty: -1 }] }),
        /quantidade/
      );
      await refused(
        put(id, { inventory: [{ itemId: potion.id, qty: 1.5 }] }),
        /quantidade/
      );
      await refused(
        put(id, { inventory: [{ itemId: service.id, qty: 1 }] }),
        /serviço/
      );
      await refused(
        put(id, {
          inventory: [{ itemId: String(new Types.ObjectId()), qty: 1 }],
        }),
        /não existe/
      );
      await put(id, {
        inventory: [
          { itemId: potion.id, qty: 4 },
          { itemId: ammo.id, qty: 20 },
          { itemId: sword.id, qty: 0 },
        ],
      });
      const lines = readInventory((await stored(id)).equipment?.inventory);
      assert.deepEqual(
        lines.map((l) => [l.itemId, l.qty]),
        [
          [potion.id, 4],
          [ammo.id, 20],
        ]
      );
      assert.equal(lines[1].snapshot.name, ammo.name);
      assert.ok((lines[1].snapshot.packSize ?? 0) > 1);
    });

    await test('free text in a slot is refused', async () => {
      const { id } = await make();
      await refused(put(id, { head: 'Chapéu' }), /texto livre/);
    });

    await test('an item already on the sheet passes even when out of the catalog', async () => {
      const goneId = String(new Types.ObjectId());
      const goneSnap = {
        name: 'Relíquia Antiga',
        slug: 'reliquia-antiga',
        kind: 'gear',
        categoryKey: 'x',
        categoryName: 'X',
        tier: 'C',
        enhancementBonus: 2,
        description: 'Some do catálogo.',
        icon: null,
        banner: null,
        slots: ['head'],
        twoHanded: false,
        properties: [],
        weapon: null,
        armor: null,
        target: null,
        extra: {},
        packSize: null,
        effects: [],
        namedEffects: [],
        notes: [],
      };
      const { id } = await make({
        equipment: {
          gil: 5,
          head: { itemId: goneId, snapshot: goneSnap, refine: 1 },
          inventory: [{ itemId: goneId, snapshot: goneSnap, qty: 2 }],
        },
      });
      // a leitura marca como fora do catálogo, e a cópia segue completa
      const read = await ps.getPlayerById(id);
      assert.deepEqual(read?.itemsGone, [goneId]);
      assert.equal(
        (
          readSlot(read?.equipment?.head) as {
            copy: { snapshot: { name: string } };
          }
        ).copy.snapshot.name,
        'Relíquia Antiga'
      );
      // mexer em refino e quantidade passa; o retrato do cliente é ignorado
      await put(id, {
        gil: 5,
        head: { itemId: goneId, refine: 4, snapshot: { name: 'FORJADO' } },
        inventory: [{ itemId: goneId, qty: 1 }],
      });
      const eq = (await stored(id)).equipment as unknown as IEq;
      assert.equal(eq.head.refine, 4);
      assert.equal(eq.head.snapshot.name, 'Relíquia Antiga');
      assert.equal(eq.inventory[0].qty, 1);
      // fora do catálogo as unidades só diminuem: subir a quantidade é recusado
      await refused(
        put(id, { inventory: [{ itemId: goneId, qty: 9 }] }),
        /não está mais no catálogo/
      );
      // e o item que sai do espaço pode ir para o inventário sem o catálogo
      await put(id, {
        gil: 5,
        head: null,
        inventory: [{ itemId: goneId, qty: 2 }],
      });
      assert.equal((await stored(id)).equipment?.head, null);
      // um item fora do catálogo que NÃO estava na ficha é recusado
      await refused(
        put(id, { head: { itemId: String(new Types.ObjectId()) } }),
        /não existe/
      );
    });

    await test('old sheets: a text slot is read as legacy and untouched edits still save', async () => {
      const { id } = await make({
        equipment: {
          head: 'Chapéu de palha',
          feet: { name: 'Botas', description: 'Gastas.' },
          backpack: 'Corda; Tocha',
          gil: 10,
        },
      });
      const read = await ps.getPlayerById(id);
      assert.deepEqual(readSlot(read?.equipment?.head), {
        kind: 'legacy',
        name: 'Chapéu de palha',
      });
      // o resto da ficha edita sem tocar nos espaços de texto
      await put(id, {
        head: 'Chapéu de palha',
        feet: { name: 'Botas', description: 'Gastas.' },
        backpack: 'Corda; Tocha',
        gil: 99,
      });
      assert.equal((await stored(id)).equipment?.head, 'Chapéu de palha');
      assert.equal((await stored(id)).equipment?.gil, 99);
      // trocar o texto antigo por outro texto é recusado; por um item passa
      await refused(put(id, { head: 'Chapéu novo' }), /texto livre/);
      await put(id, { head: null, backpack: 'Corda', inventory: [] });
      assert.equal((await stored(id)).equipment?.head, null);
    });

    await test('equipment keys the body omits stay as they are', async () => {
      const { id } = await make();
      await put(id, {
        hand: { itemId: sword.id },
        inventory: [{ itemId: potion.id, qty: 2 }],
      });
      await put(id, { gil: 7 });
      const eq = (await stored(id)).equipment as unknown as IEq;
      assert.equal(eq.gil, 7);
      assert.equal(eq.hand.snapshot.name, sword.name);
      assert.equal(eq.inventory.length, 1);
    });

    await test('the app route (by slug) applies the same checks', async () => {
      const { id, slug } = await make();
      const bad = await ps
        .updatePlayer(
          slug,
          {
            equipment: { head: { itemId: sword.id } },
            updatedAt: await loadedAt(id),
          } as never,
          staff
        )
        .catch((error) => error);
      assert.match(String((bad as Error).message), /não cabe em Cabeça/);
      const good = await ps.updatePlayer(
        slug,
        {
          equipment: { hand: { itemId: sword.id, refine: 1 } },
          updatedAt: await loadedAt(id),
        } as never,
        staff
      );
      assert.equal(good.success, true);
      const eq = (await stored(id)).equipment as unknown as IEq;
      assert.equal(eq.hand.snapshot.name, sword.name);
    });

    await test('creating a sheet (forum import) keeps text slots; forged copies still fail', async () => {
      const slug = `zz-items-c-${Date.now()}`;
      const made = await ps.createPlayer(
        {
          slug,
          name: 'Importada',
          race: 'Elfo',
          gender: 'x',
          class: 'Teste',
          description: MARK,
          equipment: { head: 'Chapéu de couro', backpack: 'Corda', gil: 3 },
        } as never,
        staff
      );
      const id = String((made.data as unknown as { _id: unknown })._id);
      ids.add(id);
      assert.equal((await stored(id)).equipment?.head, 'Chapéu de couro');
      await assert.rejects(
        ps.createPlayer(
          {
            slug: `${slug}-b`,
            name: 'Forjada',
            race: 'Elfo',
            gender: 'x',
            class: 'Teste',
            description: MARK,
            equipment: { head: { itemId: sword.id } },
          } as never,
          staff
        ),
        /não cabe em Cabeça/
      );
    });

    await test('the owner is a player on their own sheet, even as admin', async () => {
      const { id } = await make();
      assert.equal(access.isSheetStaff('admin', true), false);
      const own = await levelUp.getAccess(id, {
        forumUserId: OWNER_ID,
        role: 'admin',
      });
      assert.equal(own.isStaff, false);
      assert.equal(own.isOwner, true);
      assert.equal(own.hasStaffRole, true);
      const other = await levelUp.getAccess(id, {
        forumUserId: 1,
        role: 'editor',
      });
      assert.equal(other.isStaff, true);
    });

    await test('the audit records equip, remove, refine and quantity with readable labels', async () => {
      const { id } = await make({ equipment: { gil: 1 } });
      await put(id, {
        hand: { itemId: sword.id, refine: 1 },
        inventory: [{ itemId: potion.id, qty: 3 }],
      });
      await put(id, {
        hand: { itemId: sword.id, refine: 2 },
        inventory: [{ itemId: potion.id, qty: 5 }],
      });
      await put(id, { hand: null, inventory: [] });
      const entries = await Audit.find({ playerId: id }).sort({ at: 1 }).lean();
      const changes = entries.flatMap(
        (e) =>
          e.changes as { label: string; before?: unknown; after?: unknown }[]
      );
      const pick = (label: string) => changes.filter((c) => c.label === label);
      const hand = pick('Equipamento · Mão principal');
      assert.deepEqual(
        hand.map((c) => [c.before, c.after]),
        [
          [null, `${sword.name} +1`],
          [`${sword.name} +1`, `${sword.name} +2`],
          [`${sword.name} +2`, null],
        ]
      );
      const inv = pick(`Inventário · ${potion.name}`);
      assert.deepEqual(
        inv.map((c) => [c.before, c.after]),
        [
          [null, '×3'],
          ['×3', '×5'],
          ['×5', '×0'],
        ]
      );
      assert.equal(
        changes.some((c) =>
          String((c as { path?: string }).path).includes('snapshot')
        ),
        false
      );
    });

    await test('a partial equipment body keeps gil, backpack and inventory', async () => {
      const { id } = await make({
        equipment: { gil: 77, backpack: 'Corda' },
      });
      await put(id, { inventory: [{ itemId: potion.id, qty: 2 }] });
      await put(id, { hand: { itemId: sword.id } });
      const eq = (await stored(id)).equipment as unknown as IEq & {
        backpack?: string;
      };
      assert.equal(eq.gil, 77);
      assert.equal(eq.backpack, 'Corda');
      assert.equal(eq.inventory.length, 1);
      assert.equal(eq.hand.itemId, sword.id);
      await put(id, { hand: null });
      assert.equal((await stored(id)).equipment?.hand, null);
    });

    await test('moving between slots and inventory keeps the stored snapshot and never duplicates', async () => {
      const goneId = String(new Types.ObjectId());
      const goneSnap = {
        name: 'Manto Antigo',
        slug: 'manto-antigo',
        kind: 'armor',
        categoryKey: 'x',
        categoryName: 'X',
        tier: 'C',
        enhancementBonus: null,
        description: 'Some do catálogo.',
        icon: null,
        banner: null,
        slots: ['torso'],
        twoHanded: false,
        properties: [],
        weapon: null,
        armor: null,
        target: null,
        extra: {},
        packSize: null,
        effects: [],
        namedEffects: [],
        notes: [],
      };
      const { id } = await make({
        equipment: {
          inventory: [
            { itemId: goneId, snapshot: goneSnap, qty: 1, refine: 2 },
          ],
        },
      });
      await put(id, {
        inventory: [
          { itemId: goneId, qty: 1, refine: 2 },
          { itemId: armor.id, qty: 1 },
        ],
      });
      // inventário -> torso: o item fora do catálogo se move, e o retrato fica
      await put(id, {
        torso: { itemId: goneId, refine: 2 },
        inventory: [{ itemId: armor.id, qty: 1 }],
      });
      let eq = (await stored(id)).equipment as unknown as IEq & {
        torso: ICopyDoc;
      };
      assert.equal(eq.torso.snapshot.name, 'Manto Antigo');
      assert.equal(eq.torso.refine, 2);
      // a cópia que se move guarda o retrato da ficha, não o do catálogo
      assert.equal(eq.inventory.length, 1);
      // torso -> inventário: volta com refino
      await put(id, {
        torso: null,
        inventory: [
          { itemId: goneId, qty: 1, refine: 2 },
          { itemId: armor.id, qty: 1 },
        ],
      });
      eq = (await stored(id)).equipment as unknown as IEq & {
        torso: ICopyDoc;
      };
      assert.equal(eq.torso, null);
      assert.equal(eq.inventory[0].snapshot.name, 'Manto Antigo');
      assert.equal(eq.inventory[0].refine, 2);
      // duplicar a cópia fora do catálogo (espaço E inventário) é recusado
      await refused(
        put(id, {
          torso: { itemId: goneId, refine: 2 },
          inventory: [
            { itemId: goneId, qty: 1, refine: 2 },
            { itemId: armor.id, qty: 1 },
          ],
        }),
        /não está mais no catálogo/
      );
      // item do catálogo: de uma linha para o espaço (mão principal)
      await put(id, {
        hand: { itemId: sword.id },
        inventory: [
          { itemId: goneId, qty: 1, refine: 2 },
          { itemId: sword.id, qty: 1 },
        ],
      });
      await put(id, {
        hand: null,
        offhand: null,
        inventory: [
          { itemId: goneId, qty: 1, refine: 2 },
          { itemId: sword.id, qty: 2 },
        ],
      });
      assert.equal(
        readInventory((await stored(id)).equipment?.inventory).find(
          (l) => l.itemId === sword.id
        )?.qty,
        2
      );
    });

    await test('the audit reads a move as slot and inventory lines', async () => {
      const { id } = await make();
      await put(id, { inventory: [{ itemId: armor.id, qty: 1 }] });
      await put(id, { torso: { itemId: armor.id }, inventory: [] });
      const rows = await Audit.find({ playerId: id }).lean<
        {
          changes?: {
            label: string;
            before: string | null;
            after: string | null;
          }[];
        }[]
      >();
      const all = rows.flatMap((r) => r.changes ?? []);
      assert.ok(
        all.some(
          (c) => c.label === `Equipamento · Torso` && c.after === armor.name
        )
      );
      assert.ok(
        all.some(
          (c) =>
            c.label === `Inventário · ${armor.name}` &&
            c.before === '×1' &&
            c.after === '×0'
        )
      );
    });
  } finally {
    await cleanup();
  }
  console.log(`\n${passed} passed`);
  process.exit(process.exitCode ?? 0);
}

main().catch(async (error) => {
  console.error(error);
  process.exit(1);
});
