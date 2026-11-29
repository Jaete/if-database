import type { Metadata } from 'next';
import { connectDB } from '@/lib/db';
import { canUseQuestions } from '@/lib/questionAccess';
import { getAuthorizedSession } from '@/services/auth.service';
import { listQuestions } from '@/services/question.service';
import type { IQuestionView } from '@/lib/questionView';
import QuestionBoard from '@/components/QuestionBoard';

// Dinâmica: a lista só existe para quem tem acesso e muda a cada resposta.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Dúvidas · Bestiário de Terralém',
  robots: { index: false, follow: false },
};

export default async function QuestionsPage() {
  // Nada é buscado antes de checar o acesso: a página renderiza mesmo sem
  // login (o AuthGate só esconde o conteúdo no navegador), e tudo o que for
  // passado ao componente vai junto no payload.
  const session = await getAuthorizedSession();
  if (!session) {
    return (
      <main>
        <QuestionBoard initialQuestions={null} access="anonymous" />
      </main>
    );
  }
  if (!canUseQuestions(session)) {
    return (
      <main>
        <QuestionBoard initialQuestions={null} access="denied" />
      </main>
    );
  }

  let questions: IQuestionView[] | null = null;
  try {
    await connectDB();
    questions = JSON.parse(JSON.stringify(await listQuestions()));
  } catch (error) {
    console.error('Failed to load questions:', error);
  }

  return (
    <main>
      <QuestionBoard initialQuestions={questions} access="ok" />
    </main>
  );
}
