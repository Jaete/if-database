import 'dotenv/config';
import { connectDB, disconnectDB } from '../lib/db';
import ItemCategoryModel from '../db/itemCategories/itemCategories';
import ItemModel from '../db/items/items';
import ItemShopModel from '../db/itemShops/itemShops';
import { EVENTS_SHOP } from '../lib/itemCatalog';
import {
  categoryKeyOf,
  ensureEventsShop,
} from '../services/itemImport.service';
import type { Model } from 'mongoose';

/**
 * Move a categoria "Itens de evento" e os itens dela para a seção Eventos
 * (a seção "app" foi extinta).
 *
 *   npx tsx ./scripts/moveEventItemsToShop.ts           # dry-run (padrão)
 *   npx tsx ./scripts/moveEventItemsToShop.ts --apply   # grava
 *
 * Só toca: a seção `shop-eventos` (criada se faltar), o campo `shop` da
 * categoria `app:itens-de-evento` e o `shop` dos itens dessa categoria.
 * Idempotente: na segunda execução não há nada a fazer.
 */

const apply = process.argv.includes('--apply');
const KEY = categoryKeyOf('app', 'itens-de-evento');

async function main() {
  await connectDB();
  const shops = ItemShopModel as unknown as Model<Record<string, unknown>>;
  const hasShop = !!(await ItemShopModel.exists({ key: EVENTS_SHOP.key }));
  const category = await ItemCategoryModel.findOne({
    'source.key': KEY,
  }).lean<{ _id: unknown; name: string; shop?: string }>();

  const shopTodo = !hasShop;
  const catTodo = !!category && category.shop !== EVENTS_SHOP.key;
  const items = category
    ? await ItemModel.find({
        categoryId: category._id,
        shop: { $ne: EVENTS_SHOP.key },
      })
        .select('name slug shop')
        .lean<{ name: string; slug: string; shop?: string }[]>()
    : [];

  console.log(apply ? 'APLICANDO' : 'DRY-RUN (use --apply para gravar)');
  console.log(
    `seção ${EVENTS_SHOP.key}: ${hasShop ? 'já existe' : 'será criada'}`
  );
  console.log(
    category
      ? `categoria "${category.name}": shop ${category.shop ?? '(sem)'} -> ${EVENTS_SHOP.key}${catTodo ? '' : ' (nada a fazer)'}`
      : 'categoria app:itens-de-evento: não encontrada'
  );
  for (const i of items) {
    console.log(
      `item "${i.name}" (${i.slug}): shop ${i.shop} -> ${EVENTS_SHOP.key}`
    );
  }
  console.log(
    `resumo: ${shopTodo ? 1 : 0} seção, ${catTodo ? 1 : 0} categoria, ${items.length} itens`
  );

  if (apply) {
    if (category) {
      if (shopTodo) await ensureEventsShop(shops);
      if (catTodo) {
        await ItemCategoryModel.updateOne(
          { _id: category._id },
          { $set: { shop: EVENTS_SHOP.key } }
        );
      }
      if (items.length) {
        await ItemModel.updateMany(
          { categoryId: category._id, shop: { $ne: EVENTS_SHOP.key } },
          { $set: { shop: EVENTS_SHOP.key } }
        );
      }
    } else if (shopTodo) {
      await ensureEventsShop(shops);
    }
    console.log('Gravado.');
  }
  await disconnectDB();
}

main().catch(async (err) => {
  console.error(err);
  await disconnectDB();
  process.exit(1);
});
