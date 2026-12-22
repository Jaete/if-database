import type { IArtJob } from './raceExternalArt';

/** Endpoint that converts one art of a race; null when there is no slug. */
export const artEndpoint = (slug: string): string | null =>
  slug.trim() ? `/api/races/${encodeURIComponent(slug.trim())}/art` : null;

/** Converts one art. Never sends a request without a race slug. */
export async function convertArtJob(
  slug: string,
  job: IArtJob,
  doFetch: typeof fetch = fetch
): Promise<{ stored: string } | { error: string }> {
  const endpoint = artEndpoint(slug);
  if (!endpoint) return { error: 'Raça sem endereço; gere a prévia de novo.' };
  try {
    const res = await doFetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ where: job.where, url: job.url }),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      return { error: body.error ?? 'Não consegui converter a imagem.' };
    }
    const body = (await res.json()) as { url: string };
    return { stored: body.url };
  } catch {
    return { error: 'Sem conexão com o servidor.' };
  }
}
