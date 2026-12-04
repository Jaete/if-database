import { NextResponse, type NextRequest } from 'next/server';
import { connectDB } from '@/lib/db';
import {
  ImageUploadError,
  MAX_INPUT_BYTES,
  createImage,
} from '@/services/image.service';
import { guard, requireSameOrigin } from '../_shared';

export const dynamic = 'force-dynamic';
// sharp is native: Node only.
export const runtime = 'nodejs';

const fail = (error: string, status: number) =>
  NextResponse.json({ error }, { status });

// The multipart envelope weighs a little more than the file.
const MAX_BODY_BYTES = MAX_INPUT_BYTES + 64 * 1024;

// POST multipart { file } → 201 { url, id, width, height, bytes }. Portal
// editors only; portal art may be larger than the app's usual 1600px.
export async function POST(request: NextRequest) {
  try {
    const access = await guard();
    if (access instanceof NextResponse) return access;
    const refused = requireSameOrigin(request);
    if (refused) return refused;

    const length = Number(request.headers.get('content-length'));
    if (!Number.isFinite(length) || length <= 0) {
      return fail('Informe o tamanho do envio.', 411);
    }
    if (length > MAX_BODY_BYTES) return fail('A imagem passa de 10 MB.', 413);

    let file: FormDataEntryValue | null;
    try {
      file = (await request.formData()).get('file');
    } catch {
      return fail('Envio inválido.', 400);
    }
    if (!(file instanceof File)) return fail('Nenhum arquivo enviado.', 400);

    await connectDB();
    const image = await createImage(
      Buffer.from(await file.arrayBuffer()),
      access.username,
      { maxSide: 2400 }
    );
    return NextResponse.json(
      { url: `/api/images/${image.id}`, ...image },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof ImageUploadError) {
      return fail(error.message, error.status);
    }
    console.error('Portal image error:', error);
    return fail('Não foi possível salvar a imagem.', 500);
  }
}
