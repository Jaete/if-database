import { after, NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { getPantheonGroups } from '@/services/pantheon.service';
import { warmPantheon } from '@/services/pantheonWarm.service';

export const dynamic = 'force-dynamic';

// Public, like the Pantheon index.
export async function GET() {
  try {
    await connectDB();
    after(warmPantheon);
    return NextResponse.json(await getPantheonGroups());
  } catch (error) {
    console.error('Pantheon index error:', error);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}
