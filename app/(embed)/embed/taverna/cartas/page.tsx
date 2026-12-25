import type { Metadata } from 'next';
import { loadCardTable } from '@/services/tavernCards.service';
import CardGame from '@/components/CardGame';
import WhenIdentified from '@/components/TavernEmbed/WhenIdentified';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Cartas da Taverna' };

export default async function EmbedTavernCardsPage() {
  const { art, families, audio } = await loadCardTable();

  return (
    <main>
      <WhenIdentified>
        <CardGame art={art} families={families} audio={audio} />
      </WhenIdentified>
    </main>
  );
}
