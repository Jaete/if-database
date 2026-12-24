import type { Metadata } from 'next';
import { TAVERN_GAMES } from '@/lib/tavernGames';
import TavernHub from '@/components/TavernHub';

export const metadata: Metadata = {
  title: 'Taverna | Bestiário de Terralém',
  description: 'Os jogos da taverna.',
};

export default function TavernaPage() {
  return (
    <main>
      <TavernHub games={TAVERN_GAMES} />
    </main>
  );
}
