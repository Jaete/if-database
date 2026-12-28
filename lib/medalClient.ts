export class MedalRequestError extends Error {
  constructor(
    message: string,
    public status: number
  ) {
    super(message);
  }
}

/** JSON call of the medal routes; throws with the server's pt-BR message. */
export async function medalRequest<T>(
  url: string,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET',
  body?: unknown,
  signal?: AbortSignal
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      cache: 'no-store',
      signal,
      ...(body === undefined
        ? {}
        : {
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          }),
    });
  } catch {
    throw new MedalRequestError('Sem conexão. Tente de novo.', 0);
  }
  const data = (await res.json().catch(() => null)) as
    | (T & { error?: string })
    | null;
  if (!res.ok || !data) {
    throw new MedalRequestError(
      data?.error ?? 'Não foi possível concluir. Tente de novo.',
      res.status
    );
  }
  return data;
}
