import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { getDeityPage } from '@/services/pantheon.service';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ slug: string }> };

// Public, like the deity page.
export async function GET(_request: Request, { params }: Context) {
  const { slug } = await params;
  try {
    await connectDB();
    const data = await getDeityPage(slug);
    return data
      ? NextResponse.json(data)
      : NextResponse.json(
          { error: 'Divindade não encontrada' },
          { status: 404 }
        );
  } catch (error) {
    console.error('Deity page error:', error);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}
