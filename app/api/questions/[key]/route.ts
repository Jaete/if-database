import { NextRequest, NextResponse } from 'next/server';
import { getAuthorizedSession } from '@/services/auth.service';
import {
  QuestionConflictError,
  QuestionNotFoundError,
  QuestionStateError,
  getQuestion,
  updateQuestion,
} from '@/services/question.service';
import { canUseQuestions } from '@/lib/questionAccess';
import { isSameOrigin } from '@/lib/embedRequest';
import { stripUnsafeKeys } from '@/lib/sanitize';
import {
  QUESTION_ANSWER_MAX,
  QUESTION_STATUSES,
  type IQuestionPatch,
} from '@/lib/questionState';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ key: string }> };

// Devolve a resposta de recusa (401/403) ou a sessão liberada.
async function guard() {
  const session = await getAuthorizedSession();
  if (!session) {
    return NextResponse.json({ error: 'Não autenticado' }, { status: 401 });
  }
  if (!canUseQuestions(session)) {
    return NextResponse.json({ error: 'Sem acesso' }, { status: 403 });
  }
  return session;
}

const failure = (error: unknown) => {
  console.error('Question error:', error);
  return NextResponse.json(
    { error: 'Erro interno do servidor' },
    { status: 500 }
  );
};

export async function GET(_request: NextRequest, { params }: Ctx) {
  try {
    const access = await guard();
    if (access instanceof NextResponse) return access;
    const { key } = await params;
    const question = await getQuestion(key);
    if (!question) {
      return NextResponse.json(
        { error: 'Dúvida não encontrada.' },
        { status: 404 }
      );
    }
    return NextResponse.json({ question });
  } catch (error) {
    return failure(error);
  }
}

// PATCH { answer?, status?, rev } → { question }. Só a resposta e o status
// entram; qualquer outro campo é ignorado.
export async function PATCH(request: NextRequest, { params }: Ctx) {
  try {
    const access = await guard();
    if (access instanceof NextResponse) return access;
    // O app autentica por cookie ambiente; a origem barra o CSRF.
    if (!isSameOrigin(request)) {
      return NextResponse.json({ error: 'Origem inválida' }, { status: 403 });
    }
    const raw = stripUnsafeKeys(
      (await request.json().catch(() => null)) as unknown
    );
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return NextResponse.json({ error: 'Pedido inválido.' }, { status: 400 });
    }
    const body = raw as Record<string, unknown>;
    if (typeof body.rev !== 'number' || !Number.isInteger(body.rev)) {
      return NextResponse.json({ error: 'Pedido inválido.' }, { status: 400 });
    }
    const patch: IQuestionPatch = {};
    if (body.answer !== undefined) {
      if (typeof body.answer !== 'string') {
        return NextResponse.json(
          { error: 'A resposta precisa ser um texto.' },
          { status: 400 }
        );
      }
      if (body.answer.trim().length > QUESTION_ANSWER_MAX) {
        return NextResponse.json(
          { error: `A resposta passa de ${QUESTION_ANSWER_MAX} caracteres.` },
          { status: 400 }
        );
      }
      patch.answer = body.answer;
    }
    if (body.status !== undefined) {
      if (
        typeof body.status !== 'string' ||
        !(QUESTION_STATUSES as readonly string[]).includes(body.status)
      ) {
        return NextResponse.json(
          { error: 'Status inválido.' },
          { status: 400 }
        );
      }
      patch.status = body.status as IQuestionPatch['status'];
    }

    const { key } = await params;
    const question = await updateQuestion(
      key,
      patch,
      { username: access.username },
      body.rev,
      'web'
    );
    return NextResponse.json({ question });
  } catch (error) {
    if (error instanceof QuestionNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    if (error instanceof QuestionConflictError) {
      return NextResponse.json(
        { error: error.message, current: error.current },
        { status: 409 }
      );
    }
    if (error instanceof QuestionStateError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.code === 'too-long' ? 400 : 422 }
      );
    }
    return failure(error);
  }
}
