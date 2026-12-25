import type { Metadata } from 'next';
import { loadCardTable } from '@/services/tavernCards.service';
import CardGame from '@/components/CardGame';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Cartas da Taverna | Bestiário de Terralém',
  description: 'Um duelo de cartas na mesa da taverna.',
};

export default async function TavernaCartasPage() {
  const { art, families, audio } = await loadCardTable();

  return (
    <main>
      <CardGame art={art} families={families} audio={audio} />
    </main>
  );
}
