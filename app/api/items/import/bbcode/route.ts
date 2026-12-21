import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { isSameOrigin } from '@/lib/embedRequest';
import { stripUnsafeKeys } from '@/lib/sanitize';
import { canEditCatalog } from '@/lib/roles';
import { BodyTooLargeError, readLimitedText } from '@/lib/readLimited';
import {
  BBCODE_MAX_BYTES,
  BBCODE_MAX_TITLE,
  bbcodeTableToCsv,
  mergeBbcodeTables,
  parseBbcode,
} from '@/lib/itemBbcode';
import { getAuthorizedSession } from '@/services/auth.service';
import {
  runCsvImport,
  type ICsvImportInput,
} from '@/services/itemCsvImport.service';
import { sharedImportCache } from '@/services/itemImportCache';

// Folga para escapes JSON sobre o limite de 1 MB do BBCode.
const MAX_BODY_BYTES = BBCODE_MAX_BYTES * 2;

const error = (status: number, reason: string, message: string) =>
  NextResponse.json({ error: message, reason }, { status });

const cleanName = (raw: unknown, fallback: string) =>
  (typeof raw === 'string' ? raw : fallback)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, BBCODE_MAX_TITLE);

// A seção da categoria nova; o motor a valida (existente, nunca a reservada).
const cleanShop = (raw: unknown) =>
  typeof raw === 'string' ? raw.trim() : undefined;

/**
 * Importa categorias/tabelas de itens a partir de BBCode. Reutiliza o motor,
 * o cache de prévias e a trava de "um import por vez" do importador de CSV:
 * - `tableMode: 'merge'` (padrão): junta as tabelas selecionadas em uma categoria.
 * - `tableMode: 'split'`: manda cada tabela para sua própria categoria (`targets[]`).
 * - Colunas faltantes numa categoria existente são criadas automaticamente (com aviso).
 * - Categoria nova exige `shop` (a seção; merge: no corpo, split: em cada
 *   `targets[]`). Sem ela, ou com `app` ou uma seção inexistente: 400.
 *
 * Corpo (aplicar): `{ apply: true, previewId }`.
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
        return error(413, 'too-large', 'O texto BBCode passa de 1 MB.');
      }
      throw e;
    }

    let parsedBody: unknown;
    try {
      parsedBody = JSON.parse(text);
    } catch {
      return error(400, 'bad-input', 'Corpo da requisição inválido.');
    }
    if (
      !parsedBody ||
      typeof parsedBody !== 'object' ||
      Array.isArray(parsedBody)
    ) {
      return error(400, 'bad-input', 'Corpo da requisição inválido.');
    }

    const body = stripUnsafeKeys(parsedBody as Record<string, unknown>);
    const apply = body.apply === true;
    await connectDB();

    if (apply) {
      const result = await runCsvImport({
        body,
        cache: sharedImportCache(),
        userId: session.username ?? '',
      });
      return NextResponse.json(result.body, { status: result.status });
    }

    if (typeof body.bbcode !== 'string') {
      return error(400, 'bad-input', 'Envie o texto BBCode.');
    }
    const bbcode = parseBbcode(body.bbcode);
    if (bbcode.error) {
      return error(400, 'invalid-bbcode', bbcode.error);
    }

    const existing = body.existing === 'skip' ? 'skip' : 'update';
    const tableMode = body.tableMode === 'split' ? 'split' : 'merge';

    if (tableMode === 'split') {
      if (!Array.isArray(body.targets) || body.targets.length === 0) {
        return error(
          400,
          'bad-input',
          'Escolha pelo menos uma tabela e seu destino.'
        );
      }
      const batch: ICsvImportInput[] = [];
      for (const rawTarget of body.targets) {
        if (
          !rawTarget ||
          typeof rawTarget !== 'object' ||
          Array.isArray(rawTarget)
        ) {
          return error(400, 'bad-input', 'Destino de tabela inválido.');
        }
        const t = rawTarget as Record<string, unknown>;
        const idx =
          typeof t.tableIndex === 'number' && Number.isInteger(t.tableIndex)
            ? t.tableIndex
            : -1;
        const table = bbcode.tables[idx];
        if (!table) {
          return error(400, 'bad-input', 'A tabela escolhida não existe.');
        }
        const categoryKey =
          typeof t.categoryKey === 'string' && t.categoryKey.trim()
            ? t.categoryKey.trim()
            : undefined;
        const fallbackTitle =
          table.title ||
          (bbcode.title ? `${bbcode.title} ${idx + 1}` : `Tabela ${idx + 1}`);
        const newCategoryName = categoryKey
          ? undefined
          : cleanName(t.categoryName, fallbackTitle);
        if (!categoryKey && !newCategoryName) {
          return error(
            400,
            'missing-category',
            `Informe o nome da categoria para a tabela ${idx + 1}.`
          );
        }
        batch.push({
          csv: bbcodeTableToCsv(table),
          mode: 'many',
          existing,
          noCategoryColumn: true,
          createMissingColumns: true,
          extraWarnings: batch.length === 0 ? bbcode.warnings : [],
          ...(categoryKey
            ? { categoryKey }
            : {
                newCategoryName,
                newCategoryShop: cleanShop(t.shop),
                categoryMeta: {
                  banner: bbcode.banner,
                  description: batch.length === 0 ? bbcode.description : '',
                  notes: batch.length === 0 ? bbcode.notes : [],
                },
              }),
        });
      }
      const result = await runCsvImport({
        body,
        batch,
        cache: sharedImportCache(),
        userId: session.username ?? '',
      });
      return NextResponse.json(result.body, { status: result.status });
    }

    // Modo `merge` (ou tabela única retrocompatível via `tableIndex`).
    const indices: number[] = Array.isArray(body.tableIndices)
      ? body.tableIndices.filter(
          (v): v is number =>
            typeof v === 'number' &&
            Number.isInteger(v) &&
            v >= 0 &&
            v < bbcode.tables.length
        )
      : [
          typeof body.tableIndex === 'number' &&
          Number.isInteger(body.tableIndex)
            ? body.tableIndex
            : 0,
        ];
    const uniqueIndices = [...new Set(indices)];
    const selectedTables = uniqueIndices
      .map((i) => bbcode.tables[i])
      .filter(Boolean);
    if (selectedTables.length === 0) {
      return error(400, 'bad-input', 'Selecione pelo menos uma tabela.');
    }

    const merged = mergeBbcodeTables(selectedTables);
    if ('error' in merged) {
      return error(400, 'invalid-bbcode', merged.error);
    }

    const categoryKey =
      typeof body.categoryKey === 'string' && body.categoryKey.trim()
        ? body.categoryKey.trim()
        : undefined;
    const newCategoryName = categoryKey
      ? undefined
      : cleanName(body.categoryName, bbcode.title);

    if (!categoryKey && !newCategoryName) {
      return error(
        400,
        'missing-category',
        'Informe o nome da categoria nova ou escolha uma categoria existente.'
      );
    }

    const input: ICsvImportInput = {
      csv: bbcodeTableToCsv(merged),
      mode: 'many',
      existing,
      noCategoryColumn: true,
      createMissingColumns: true,
      extraWarnings: bbcode.warnings,
      ...(categoryKey
        ? { categoryKey }
        : {
            newCategoryName,
            newCategoryShop: cleanShop(body.shop),
            categoryMeta: {
              banner: bbcode.banner,
              description: bbcode.description,
              notes: bbcode.notes,
            },
          }),
    };

    const result = await runCsvImport({
      body,
      input,
      cache: sharedImportCache(),
      userId: session.username ?? '',
    });
    return NextResponse.json(result.body, { status: result.status });
  } catch (e) {
    if (e && typeof e === 'object' && (e as { code?: number }).code === 11000) {
      return error(
        409,
        'conflict',
        'Alguém criou o mesmo item ou categoria agora; gere a prévia de novo.'
      );
    }
    console.error('Item BBCode import error:', e);
    return error(500, 'internal', 'Erro interno');
  }
}
