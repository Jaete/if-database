import { NextResponse } from 'next/server';
import { asStaff, ok, readBody } from '@/app/api/_item/handlers';
import { connectDB } from '@/lib/db';
import { isSameOrigin } from '@/lib/embedRequest';
import { ItemInputError } from '@/lib/itemCatalog';
import { createCustomShop } from '@/services/itemShop.service';
import { isTopicSlug, linkShopTopic } from '@/services/itemForumTopics.service';

/**
 * Aponta uma seção para o tópico atual do fórum (o antigo foi apagado e
 * refeito). Com `create`, cria antes a seção com esse nome (tópico novo).
 * Só staff, mesma origem.
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: 'Origem inválida.' }, { status: 403 });
  }
  return asStaff(async () => {
    const body = await readBody(request);
    const slug = typeof body.slug === 'string' ? body.slug : '';
    if (!isTopicSlug(slug)) {
      throw new ItemInputError('Esse não é o endereço de um tópico do fórum.');
    }
    await connectDB();
    let shop = typeof body.shop === 'string' ? body.shop : '';
    if (typeof body.create === 'string') {
      shop = (await createCustomShop(body.create)).key;
    }
    if (!shop) throw new ItemInputError('Escolha a seção.');
    await linkShopTopic(shop, slug);
    return ok({ shop, slug });
  });
}
