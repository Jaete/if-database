import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { getCrossEvolutions } from '@/services/crossEvolution.service';

export const dynamic = 'force-dynamic';

// The same public content the race pages show (never the trigger).
export async function GET() {
  try {
    await connectDB();
    return NextResponse.json(await getCrossEvolutions());
  } catch (error) {
    console.error('Cross evolutions error:', error);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}
