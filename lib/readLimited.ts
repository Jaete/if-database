/**
 * Lê o corpo de uma requisição com teto de bytes: confere o `Content-Length`
 * e, como ele pode faltar ou mentir, conta o que chega e para ao passar do
 * limite, sem guardar o excesso na memória.
 */

export class BodyTooLargeError extends Error {
  constructor(public limit: number) {
    super(`O corpo passa de ${limit} bytes.`);
  }
}

export async function readLimitedText(
  request: Request,
  limit: number
): Promise<string> {
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > limit) {
    throw new BodyTooLargeError(limit);
  }
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new BodyTooLargeError(limit);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}
