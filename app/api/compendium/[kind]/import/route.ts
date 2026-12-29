import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { getAuthorizedSession } from '@/services/auth.service';
import { canEditCatalog } from '@/lib/roles';
import { parseCompendiumDoc } from '@/lib/compendiumDoc';
import { runImport } from '@/services/compendium.service';

const MAX_CHARS = 2_000_000;

/** Markdown batch: the preview, or the write with `apply`. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ kind: string }> }
) {
  try {
    const session = await getAuthorizedSession();
    if (!session || !canEditCatalog(session.role)) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 403 });
    }
    const { kind } = await params;
    if (kind !== 'spells' && kind !== 'talents') {
      return NextResponse.json({ error: 'Não encontrado' }, { status: 404 });
    }
    const { text, apply } = await request.json();
    if (typeof text !== 'string' || !text.trim()) {
      return NextResponse.json({ error: 'Arquivo vazio.' }, { status: 400 });
    }
    if (text.length > MAX_CHARS) {
      return NextResponse.json(
        { error: 'Arquivo grande demais: divida em partes.' },
        { status: 400 }
      );
    }

    await connectDB();
    const doc = parseCompendiumDoc(kind, text);
    const plan = await runImport(
      kind,
      doc.entries,
      apply === true && doc.errors.length === 0
    );
    return NextResponse.json({
      create: plan.create.map((d) => String(d.name)),
      update: plan.update.map((u) => ({
        slug: u.slug,
        fields: Object.keys(u.set),
      })),
      unchanged: plan.unchanged,
      errors: [...doc.errors, ...plan.errors],
      applied: plan.applied,
    });
  } catch (error) {
    console.error('Compendium import error:', error);
    const message = error instanceof Error ? error.message : 'Erro ao importar';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
