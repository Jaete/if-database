import { NextResponse } from 'next/server';
import { getAuthorizedSession } from '@/services/auth.service';
import { asStaff, denyIfNotStaff, readBody } from '@/app/api/_item/handlers';
import { connectDB } from '@/lib/db';
import { isSameOrigin } from '@/lib/embedRequest';
import ItemModel from '@/db/items/items';
import { ForumSheetError } from '@/services/forumSheet.service';
import {
  importableShops,
  loadItemSources,
} from '@/services/itemImport.service';
import {
  fetchMercadoTopics,
  getImportShops,
  type IMercadoTopic,
} from '@/services/itemForumTopics.service';
import { runImport } from '@/services/itemImportRun';
import { sharedImportCache } from '@/services/itemImportCache';

// Memória do processo: prévias e a trava de "um import por vez".
const cache = sharedImportCache();

/**
 * Lojas importáveis com a contagem atual no banco (itens do fórum que ainda
 * estão na loja), para a tela de escolha. Só staff.
 */
export async function GET() {
  try {
    const denied = await denyIfNotStaff();
    if (denied) return denied;
    await connectDB();
    const counts = await ItemModel.aggregate<{ _id: string; n: number }>([
      {
        $match: {
          'source.source': 'forum',
          offShop: { $ne: true },
        },
      },
      { $group: { _id: '$source.topic', n: { $sum: 1 } } },
    ]);
    const byTopic = new Map(counts.map((c) => [c._id, c.n]));
    const defs = await getImportShops();
    // O fórum fora do ar não impede importar: usa os links salvos.
    let topics: IMercadoTopic[] = [];
    let topicsError: string | null = null;
    try {
      topics = await fetchMercadoTopics();
    } catch (error) {
      topicsError =
        error instanceof ForumSheetError
          ? error.message
          : 'Não foi possível ler a lista do Mercado.';
    }
    return NextResponse.json({
      shops: importableShops(defs).map((shop) => ({
        ...shop,
        count: byTopic.get(shop.id) ?? 0,
      })),
      topics,
      topicsError,
    });
  } catch (error) {
    console.error('Item import shops error:', error);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}

/**
 * Importa as lojas do fórum. Sem `apply`, só calcula a prévia (dry-run);
 * com `apply: true` e o `previewId`, grava, se o plano não mudou desde a
 * prévia. Só staff, mesma origem. Lê o fórum ao vivo.
 *
 * `import` é segmento estático e tem precedência sobre `[slug]`.
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: 'Origem inválida.' }, { status: 403 });
  }
  return asStaff(async () => {
    const body = await readBody(request);
    // asStaff já garantiu a sessão; o nome de usuário amarra a prévia a quem a gerou.
    const session = await getAuthorizedSession();
    await connectDB();
    const defs = await getImportShops();
    const result = await runImport({
      body,
      cache,
      userId: session?.username ?? '',
      defs,
      load: (shops) => loadItemSources({ shops, defs }),
      loadError: (error) =>
        error instanceof ForumSheetError
          ? error.message
          : 'Não foi possível ler as lojas do fórum.',
    });
    return NextResponse.json(result.body, { status: result.status });
  });
}
