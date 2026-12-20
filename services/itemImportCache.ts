import { randomUUID } from 'node:crypto';

/**
 * Prévias guardadas e a trava de "um import por vez", compartilhadas pelo
 * import do fórum e pelo do CSV (cada rota tem o seu processo, mas as duas
 * usam o mesmo cache): a prévia fica um instante na memória para "Aplicar"
 * gravar o que a staff viu, e só quem a gerou pode aplicá-la.
 */

export const PREVIEW_TTL_MS = 15 * 60 * 1000;
export const MAX_PREVIEWS = 8;

export interface ICachedPreview {
  at: number;
  /** Quem gerou a prévia: só essa pessoa pode aplicá-la. */
  userId: string;
  /** Qual importação gerou: a prévia de uma não vale para a outra. */
  kind: string;
  /** O que o "Aplicar" precisa para gravar sem reler a fonte. */
  payload: unknown;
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

export function pruneCache(cache: IImportCache, now: number) {
  for (const [id, p] of cache.previews) {
    if (now - p.at >= PREVIEW_TTL_MS) cache.previews.delete(id);
  }
  while (cache.previews.size >= MAX_PREVIEWS) {
    cache.previews.delete(cache.previews.keys().next().value as string);
  }
}

/** Guarda uma prévia (podando as velhas) e devolve o id dela. */
export function storePreview(
  cache: IImportCache,
  preview: Omit<ICachedPreview, 'at'>,
  now: number
): string {
  pruneCache(cache, now);
  const previewId = randomUUID();
  cache.previews.set(previewId, { ...preview, at: now });
  return previewId;
}

/**
 * A prévia de `id` para quem pede, ou `null` (expirada, inexistente ou de
 * outra pessoa/outro tipo de importação). Só a expirada ou inexistente é
 * apagada; a alheia não é consumida nem revelada.
 */
export function findPreview(
  cache: IImportCache,
  id: string,
  userId: string,
  kind: string,
  now: number
): ICachedPreview | null {
  const cached = cache.previews.get(id);
  if (cached && (cached.userId !== userId || cached.kind !== kind)) return null;
  if (!cached || now - cached.at >= PREVIEW_TTL_MS) {
    cache.previews.delete(id);
    return null;
  }
  return cached;
}

/**
 * Roda `run` com a trava; `null` se já há uma importação em andamento (a
 * trava é do cache, logo vale para as duas importações que o dividem).
 */
export async function withImportLock<T>(
  cache: IImportCache,
  run: () => Promise<T>
): Promise<T | null> {
  if (cache.running) return null;
  cache.running = true;
  try {
    return await run();
  } finally {
    cache.running = false;
  }
}

const SHARED_KEY = Symbol.for('ifdb.itemImportCache');

/**
 * O cache único do processo, usado pelas rotas do fórum e do CSV: a trava de
 * "um import por vez" só vale se as duas olham a mesma. Fica em `globalThis`
 * porque cada rota pode ser empacotada com a sua cópia do módulo.
 */
export function sharedImportCache(): IImportCache {
  const holder = globalThis as unknown as Record<symbol, IImportCache>;
  holder[SHARED_KEY] ??= createImportCache();
  return holder[SHARED_KEY];
}
