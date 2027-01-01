import { connectDB } from '@/lib/db';
import { ensureDeityArt } from '@/services/deityArt.service';

export const runtime = 'nodejs';

type Context = { params: Promise<{ slug: string }> };

/** Makes the reduced copy of a deity's art when needed and points to it. */
export async function GET(_request: Request, { params }: Context) {
  const { slug } = await params;
  await connectDB();
  const src = await ensureDeityArt(slug);
  if (!src) return new Response('Imagem não encontrada', { status: 404 });
  return new Response(null, {
    status: 307,
    // The target changes with the art: never remember this answer.
    headers: { Location: src, 'Cache-Control': 'no-store' },
  });
}
