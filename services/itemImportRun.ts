import {
  SHOPS,
  PlanChangedError,
  type IShopDef,
  importItems,
  type IItemModels,
  type IItemSources,
} from './itemImport.service';
import { fingerprintOf } from './itemImportFingerprint';
import {
  MAX_PREVIEWS,
  PREVIEW_TTL_MS,
  createImportCache,
  findPreview,
  storePreview,
  withImportLock,
  type IImportCache,
} from './itemImportCache';

export {
  fingerprintOf,
  MAX_PREVIEWS,
  PREVIEW_TTL_MS,
  createImportCache,
  type IImportCache,
};

/**
 * Prévia e aplicação da importação, sem HTTP: a rota só traduz. A prévia fica
 * guardada um instante para "Aplicar" gravar o que a staff viu, sem reler o
 * fórum; antes de gravar, o plano é recalculado contra o banco de agora e, se
 * diferir do da prévia (impressão digital), nada é gravado.
 */

export interface IRunResult {
  status: number;
  body: Record<string, unknown>;
}

const fail = (status: number, error: string, code?: string): IRunResult => ({
  status,
  body: code ? { error, code } : { error },
});

/** Valida `shops` do corpo; padrão = lojas não pausadas. */
function shopsOf(
  body: Record<string, unknown>,
  defs: readonly IShopDef[]
): string[] | IRunResult {
  if (body.shops === undefined) {
    return defs.filter((s) => !s.paused).map((s) => s.id);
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
    const shop = defs.find((s) => s.id === id);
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
  /** Seções importáveis (padrão: as fixas). */
  defs?: readonly IShopDef[];
  now?: () => number;
  /** Só os testes: coleções temporárias. */
  models?: IItemModels;
  /** Mensagem para falha do fórum (a rota decide quais erros são do fórum). */
  loadError?: (error: unknown) => string;
}): Promise<IRunResult> {
  const { body, load, cache, models, userId } = args;
  const now = args.now ?? Date.now;
  const apply = body.apply === true;

  const result = await withImportLock(cache, async (): Promise<IRunResult> => {
    let sources: IItemSources;
    let previewFingerprint = '';
    const id = typeof body.previewId === 'string' ? body.previewId : '';
    if (apply) {
      const cached = findPreview(cache, id, userId, 'forum', now());
      if (!cached) {
        return fail(409, 'A prévia expirou; gere uma nova.', 'preview-expired');
      }
      sources = cached.payload as IItemSources;
      previewFingerprint = cached.fingerprint;
    } else {
      const shops = shopsOf(body, args.defs ?? SHOPS);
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
      const previewId = storePreview(
        cache,
        {
          userId,
          kind: 'forum',
          payload: sources,
          fingerprint: fingerprintOf(report),
        },
        now()
      );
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
      const previewId = storePreview(
        cache,
        {
          userId,
          kind: 'forum',
          payload: sources,
          fingerprint: fingerprintOf(error.report),
        },
        now()
      );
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
  });
  return (
    result ?? fail(409, 'Já há uma importação em andamento. Aguarde terminar.')
  );
}
