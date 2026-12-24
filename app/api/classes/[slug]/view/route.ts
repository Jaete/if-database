import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { getClassView } from '@/services/classView.service';

/**
 * The class as the current reader may see it, for the screens that open a
 * class on the client (the pickers). Who is staff comes from the session.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    await connectDB();
    const { slug } = await params;
    const view = await getClassView(slug);
    return view
      ? NextResponse.json(view)
      : NextResponse.json({ error: 'Classe não encontrada' }, { status: 404 });
  } catch (error) {
    console.error('Class view error:', error);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}
