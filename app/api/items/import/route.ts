import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { asStaff, readBody } from '@/app/api/_item/handlers';
import { ForumSheetError } from '@/services/forumSheet.service';
import {
  importItems,
  loadItemSources,
  type IItemSources,
} from '@/services/itemImport.service';

// A prévia fica guardada um instante para "Aplicar" gravar exatamente o que a
// staff viu, sem reler o fórum (que pode ter mudado entre os dois cliques).
// É memória do processo, uma por id, para duas pessoas da staff não se
// invalidarem. Sem a prévia (expirou, o servidor reiniciou), aplicar recusa.
const PREVIEW_TTL_MS = 15 * 60 * 1000;
const MAX_PREVIEWS = 8;
const previews = new Map<string, { at: number; sources: IItemSources }>();

function prunePreviews() {
  const now = Date.now();
  for (const [id, p] of previews) {
    if (now - p.at >= PREVIEW_TTL_MS) previews.delete(id);
  }
  // O Map guarda a ordem de inserção: sai a mais antiga.
  while (previews.size >= MAX_PREVIEWS) {
    previews.delete(previews.keys().next().value as string);
  }
}
let running = false;

/**
 * Importa as lojas do fórum. Sem `apply`, só calcula a prévia (dry-run);
 * com `apply: true`, grava. Só staff. Lê o fórum ao vivo: a demora e a falha
 * do fórum voltam como mensagem.
 *
 * `import` é segmento estático e tem precedência sobre `[slug]`.
 */
export async function POST(request: Request) {
  return asStaff(async () => {
    const body = await readBody(request);
    const apply = body.apply === true;
    if (running) {
      return NextResponse.json(
        { error: 'Já há uma importação em andamento. Aguarde terminar.' },
        { status: 409 }
      );
    }
    running = true;
    try {
      let sources: IItemSources;
      if (apply) {
        const id = typeof body.previewId === 'string' ? body.previewId : '';
        const cached = previews.get(id);
        if (!cached || Date.now() - cached.at >= PREVIEW_TTL_MS) {
          previews.delete(id);
          return NextResponse.json(
            {
              error: 'A prévia expirou; gere uma nova.',
              code: 'preview-expired',
            },
            { status: 409 }
          );
        }
        sources = cached.sources;
      } else {
        try {
          sources = await loadItemSources();
        } catch (error) {
          const message =
            error instanceof ForumSheetError
              ? error.message
              : 'Não foi possível ler as lojas do fórum.';
          return NextResponse.json({ error: message }, { status: 502 });
        }
      }

      const report = await importItems(sources, { apply });
      let previewId: string | null = null;
      if (apply) {
        previews.delete(String(body.previewId));
      } else {
        prunePreviews();
        previewId = randomUUID();
        previews.set(previewId, { at: Date.now(), sources });
      }
      return NextResponse.json({
        applied: apply,
        previewId,
        report,
        warnings: sources.warnings,
      });
    } finally {
      running = false;
    }
  });
}
