import { NextRequest, NextResponse } from 'next/server';
import { getAuthorizedSession } from '@/services/auth.service';
import {
  listQuestions,
  type IQuestionFilters,
} from '@/services/question.service';
import { canUseQuestions } from '@/lib/questionAccess';
import { QUESTION_STATUSES } from '@/lib/questionState';

export const dynamic = 'force-dynamic';

const BANDS = ['upTo10', 'above10', 'noLevel'];
const KINDS = ['decide', 'missingText', 'verify'];

const text = (value: string | null) =>
  value ? value.slice(0, 100) : undefined;

// GET /api/questions?status=&sectionKey=&classSlug=&band=&kind=
// Sem CORS de propósito: só o próprio app lê.
export async function GET(request: NextRequest) {
  try {
    const session = await getAuthorizedSession();
    if (!session) {
      return NextResponse.json({ error: 'Não autenticado' }, { status: 401 });
    }
    if (!canUseQuestions(session)) {
      return NextResponse.json({ error: 'Sem acesso' }, { status: 403 });
    }
    const params = request.nextUrl.searchParams;
    const filters: IQuestionFilters = {};
    const status = params.get('status');
    if (status && (QUESTION_STATUSES as readonly string[]).includes(status)) {
      filters.status = status as IQuestionFilters['status'];
    }
    const band = params.get('band');
    if (band && BANDS.includes(band)) {
      filters.band = band as IQuestionFilters['band'];
    }
    const kind = params.get('kind');
    if (kind && KINDS.includes(kind)) {
      filters.kind = kind as IQuestionFilters['kind'];
    }
    filters.sectionKey = text(params.get('sectionKey'));
    filters.classSlug = text(params.get('classSlug'));
    return NextResponse.json({ questions: await listQuestions(filters) });
  } catch (error) {
    console.error('Questions list error:', error);
    return NextResponse.json(
      { error: 'Erro interno do servidor' },
      { status: 500 }
    );
  }
}
