export interface IApiResult<T = Record<string, unknown>> {
  ok: boolean;
  status: number;
  data: T;
  // Mensagem pronta para a tela quando `ok` é falso.
  error: string | null;
}

/** Chamada JSON às rotas de itens; falha de rede e de servidor viram mensagem. */
export async function api<T = Record<string, unknown>>(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  url: string,
  body?: unknown,
  // Para chamadas que dependem de outro servidor (a importação lê o fórum).
  timeoutMs?: number
): Promise<IApiResult<T>> {
  let res: Response;
  const controller = new AbortController();
  const timer = timeoutMs
    ? setTimeout(() => controller.abort(), timeoutMs)
    : null;
  try {
    res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === 'AbortError';
    return {
      ok: false,
      status: 0,
      data: {} as T,
      error: timedOut
        ? 'A resposta demorou demais. Tente de novo em instantes.'
        : 'Sem conexão com o servidor. Tente de novo.',
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  return {
    ok: res.ok,
    status: res.status,
    data,
    error: res.ok
      ? null
      : (data.error ??
        (res.status === 403
          ? 'Você não tem permissão para isso.'
          : 'Não foi possível concluir. Tente de novo.')),
  };
}

export const itemUrl = (slug: string) =>
  `/api/items/${encodeURIComponent(slug)}`;
export const effectUrl = (key: string) =>
  `/api/item-effects/${encodeURIComponent(key)}`;
export const categoryUrl = (key: string) =>
  `/api/item-categories/${encodeURIComponent(key)}`;
export const shopUrl = (key: string) =>
  `/api/item-shops/${encodeURIComponent(key)}`;
