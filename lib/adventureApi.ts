// Small fetch wrapper of the adventure embeds: same-origin JSON calls that
// never throw and always answer the same shape.

export interface IApiResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  error: string;
}

export const NETWORK_ERROR =
  'Sem conexão. Verifique a internet e tente de novo.';

export async function apiCall<T>(
  url: string,
  init?: RequestInit
): Promise<IApiResult<T>> {
  try {
    const res = await fetch(url, {
      credentials: 'include',
      cache: 'no-store',
      ...init,
    });
    const data = (await res.json().catch(() => null)) as
      (T & { error?: string }) | null;
    return {
      ok: res.ok,
      status: res.status,
      data,
      error: res.ok ? '' : (data?.error ?? 'Não foi possível concluir.'),
    };
  } catch {
    return { ok: false, status: 0, data: null, error: NETWORK_ERROR };
  }
}

/** Init of a JSON request with a body. */
export const jsonBody = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});
