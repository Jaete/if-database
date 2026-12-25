import { TAVERN_GAMES } from '@/lib/tavernGames';
import TavernHub from '@/components/TavernHub';

export default function EmbedTavernPage() {
  return (
    <main>
      <TavernHub games={TAVERN_GAMES} />
    </main>
  );
}
