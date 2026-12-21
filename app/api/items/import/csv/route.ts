import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { isSameOrigin } from '@/lib/embedRequest';
import { stripUnsafeKeys } from '@/lib/sanitize';
import { canEditCatalog } from '@/lib/roles';
import { BodyTooLargeError, readLimitedText } from '@/lib/readLimited';
import { CSV_MAX_BYTES } from '@/lib/itemCsv';
import { getAuthorizedSession } from '@/services/auth.service';
import { runCsvImport } from '@/services/itemCsvImport.service';
import { sharedImportCache } from '@/services/itemImportCache';

// O CSV pode vir em base64 (4/3) e com escapes de JSON: folga sobre o 1 MB do arquivo.
const MAX_BODY_BYTES = CSV_MAX_BYTES * 3;

const error = (status: number, reason: string, message: string) =>
  NextResponse.json({ error: message, reason }, { status });

/**
 * Importa itens de uma planilha CSV. Sem `apply`, só calcula a prévia; com
 * `apply: true` e o `previewId`, grava o que a prévia mostrou (se o plano não
 * mudou). Só staff, mesma origem. A trava de "um import por vez" e o cache de
 * prévias são os mesmos do import do fórum.
 *
 * Corpo: `{ mode: 'single'|'many', csv | csvBase64, existing: 'update'|'skip',
 * categoryKey?, categoryColumn?, resolutions?, newCategoryShop?, columnMap?,
 * apply?, previewId? }`. Categoria nova exige seção: `newCategoryShop` (ou
 * `shop` na resolução com `create`); sem ela, ou `app`/inexistente: 400.
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) {
    return error(403, 'forbidden', 'Origem inválida.');
  }
  try {
    const session = await getAuthorizedSession();
    if (!session) return error(401, 'unauthenticated', 'Entre para importar.');
    if (!canEditCatalog(session.role)) {
      return error(403, 'forbidden', 'Não autorizado');
    }

    let text: string;
    try {
      text = await readLimitedText(request, MAX_BODY_BYTES);
    } catch (e) {
      if (e instanceof BodyTooLargeError) {
        return error(413, 'too-large', 'O arquivo passa de 1 MB.');
      }
      throw e;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return error(400, 'bad-input', 'Corpo da requisição inválido.');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return error(400, 'bad-input', 'Corpo da requisição inválido.');
    }

    await connectDB();
    const result = await runCsvImport({
      body: stripUnsafeKeys(parsed as Record<string, unknown>),
      cache: sharedImportCache(),
      userId: session.username ?? '',
    });
    return NextResponse.json(result.body, { status: result.status });
  } catch (e) {
    // Chave duplicada do Mongo: alguém criou o mesmo slug no meio do caminho.
    if (e && typeof e === 'object' && (e as { code?: number }).code === 11000) {
      return error(
        409,
        'conflict',
        'Alguém criou o mesmo item ou categoria agora; gere a prévia de novo.'
      );
    }
    console.error('Item CSV import error:', e);
    return error(500, 'internal', 'Erro interno');
  }
}
