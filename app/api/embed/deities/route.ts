import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { getDevotionDeities } from '@/services/deity.service';

export const dynamic = 'force-dynamic';

// Public: names and Divine Traits, as the forum pantheon topic shows them.
export async function GET() {
  try {
    await connectDB();
    return NextResponse.json(await getDevotionDeities());
  } catch (error) {
    console.error('Devotion deities error:', error);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}
