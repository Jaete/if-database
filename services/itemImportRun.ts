import { randomUUID } from 'node:crypto';
import {
  SHOPS,
  PlanChangedError,
  importItems,
  type IItemModels,
  type IItemSources,
} from './itemImport.service';
import { fingerprintOf } from './itemImportFingerprint';

export { fingerprintOf };

/**
 * Prévia e aplicação da importação, sem HTTP: a rota só traduz. A prévia fica
 * guardada um instante para "Aplicar" gravar o que a staff viu, sem reler o
 * fórum; antes de gravar, o plano é recalculado contra o banco de agora e, se
 * diferir do da prévia (impressão digital), nada é gravado.
 */

export const PREVIEW_TTL_MS = 15 * 60 * 1000;
export const MAX_PREVIEWS = 8;

interface ICachedPreview {
  at: number;
  /** Quem gerou a prévia: só essa pessoa pode aplicá-la. */
  userId: string;
  sources: IItemSources;
  fingerprint: string;
}

export interface IImportCache {
  previews: Map<string, ICachedPreview>;
  running: boolean;
}

export const createImportCache = (): IImportCache => ({
  previews: new Map(),
  running: false,
});

export interface IRunResult {
  status: number;
  body: Record<string, unknown>;
}

const fail = (status: number, error: string, code?: string): IRunResult => ({
  status,
  body: code ? { error, code } : { error },
});

function pruneCache(cache: IImportCache, now: number) {
  for (const [id, p] of cache.previews) {
    if (now - p.at >= PREVIEW_TTL_MS) cache.previews.delete(id);
  }
  while (cache.previews.size >= MAX_PREVIEWS) {
    cache.previews.delete(cache.previews.keys().next().value as string);
  }
}

/** Valida `shops` do corpo; padrão = lojas não pausadas. */
function shopsOf(body: Record<string, unknown>): string[] | IRunResult {
  if (body.shops === undefined) {
    return SHOPS.filter((s) => !s.paused).map((s) => s.id);
  }
  if (
    !Array.isArray(body.shops) ||
    body.shops.length === 0 ||
    body.shops.some((id) => typeof id !== 'string')
  ) {
    return fail(400, 'Escolha ao menos uma loja.');
  }
  const ids = [...new Set(body.shops as string[])];
  for (const id of ids) {
    const shop = SHOPS.find((s) => s.id === id);
    if (!shop) return fail(400, `Loja desconhecida: ${id}.`);
    if (shop.paused) {
      return fail(
        400,
        `A loja ${shop.title} (${id}) está pausada: ${shop.paused}.`
      );
    }
  }
  return ids;
}

export async function runImport(args: {
  body: Record<string, unknown>;
  load: (shops: string[]) => Promise<IItemSources>;
  cache: IImportCache;
  /**
   * Identificador estável de quem pede (o usuário da sessão). Uma prévia só
   * pode ser aplicada por quem a gerou; outra pessoa recebe `preview-expired`
   * (a prévia dela não existe para quem pede), sem revelar que ela existe e
   * sem consumi-la.
   */
  userId: string;
  now?: () => number;
  /** Só os testes: coleções temporárias. */
  models?: IItemModels;
  /** Mensagem para falha do fórum (a rota decide quais erros são do fórum). */
  loadError?: (error: unknown) => string;
}): Promise<IRunResult> {
  const { body, load, cache, models, userId } = args;
  const now = args.now ?? Date.now;
  const apply = body.apply === true;

  if (cache.running) {
    return fail(409, 'Já há uma importação em andamento. Aguarde terminar.');
  }
  cache.running = true;
  try {
    let sources: IItemSources;
    let previewFingerprint = '';
    const id = typeof body.previewId === 'string' ? body.previewId : '';
    if (apply) {
      const cached = cache.previews.get(id);
      if (cached && cached.userId !== userId) {
        return fail(409, 'A prévia expirou; gere uma nova.', 'preview-expired');
      }
      if (!cached || now() - cached.at >= PREVIEW_TTL_MS) {
        cache.previews.delete(id);
        return fail(409, 'A prévia expirou; gere uma nova.', 'preview-expired');
      }
      sources = cached.sources;
      previewFingerprint = cached.fingerprint;
    } else {
      const shops = shopsOf(body);
      if (!Array.isArray(shops)) return shops;
      try {
        sources = await load(shops);
      } catch (error) {
        return fail(
          502,
          args.loadError?.(error) ?? 'Não foi possível ler as lojas do fórum.'
        );
      }
    }

    if (!apply) {
      const report = await importItems(sources, { apply: false, models });
      pruneCache(cache, now());
      const previewId = randomUUID();
      cache.previews.set(previewId, {
        at: now(),
        userId,
        sources,
        fingerprint: fingerprintOf(report),
      });
      return {
        status: 200,
        body: {
          applied: false,
          previewId,
          report,
          warnings: sources.warnings,
        },
      };
    }

    // A prévia some de qualquer jeito: cada uma serve a um único "Aplicar".
    cache.previews.delete(id);
    try {
      // O plano é refeito na mesma passada que grava e confere com o aprovado
      // antes de gravar: não há prévia "só para conferir" separada do apply.
      const applied = await importItems(sources, {
        apply: true,
        models,
        expectedFingerprint: previewFingerprint,
      });
      return {
        status: 200,
        body: {
          applied: true,
          previewId: null,
          report: applied,
          warnings: sources.warnings,
        },
      };
    } catch (error) {
      if (!(error instanceof PlanChangedError)) throw error;
      pruneCache(cache, now());
      const previewId = randomUUID();
      cache.previews.set(previewId, {
        at: now(),
        userId,
        sources,
        fingerprint: fingerprintOf(error.report),
      });
      return {
        status: 409,
        body: {
          error:
            'O catálogo mudou desde a prévia; confira o novo plano antes de aplicar.',
          code: 'plan-changed',
          applied: false,
          previewId,
          report: error.report,
          warnings: sources.warnings,
        },
      };
    }
  } finally {
    cache.running = false;
  }
}
