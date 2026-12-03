// Thin fetch wrapper shared by the panel's hooks. Never throws: a network
// failure is `{ status: 0 }`.

export type PortalApi =
  | { status: number; data: Record<string, unknown> | null }
  | { status: 0; data: null };

export const portalCall = async (
  method: 'GET' | 'PUT' | 'POST' | 'DELETE',
  url: string,
  body?: unknown
): Promise<PortalApi> => {
  try {
    const response = await fetch(url, {
      method,
      credentials: 'include',
      headers:
        body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = (await response.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    return { status: response.status, data };
  } catch {
    return { status: 0, data: null };
  }
};
