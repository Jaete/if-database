import type { Metadata } from 'next';
import { connectDB } from '@/lib/db';
import {
  artSlugsOf,
  toCardArtMap,
  toCardFamilies,
  type TCardArtMap,
} from '@/lib/cardArt';
import { CARDS } from '@/lib/cardGame/cards/placeholder';
import { displayFamily } from '@/lib/cardGame/deck/family';
import { getTavernAudio } from '@/lib/tavernAudioFiles';
import { getMonsterArt } from '@/services/monster.service';
import CardGame from '@/components/CardGame';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Cartas da Taverna | Bestiário de Terralém',
  description: 'Um duelo de cartas na mesa da taverna.',
};

export default async function TavernaCartasPage() {
  let art: TCardArtMap = {};
  let families: Record<string, string> = {};
  try {
    await connectDB();
    const rows = await getMonsterArt(artSlugsOf(CARDS));
    art = toCardArtMap(rows, CARDS);
    families = Object.fromEntries(
      Object.entries(toCardFamilies(rows, CARDS)).map(([id, family]) => [
        id,
        displayFamily(family),
      ])
    );
  } catch (error) {
    // The match still works with fallback art.
    console.error('Failed to load card art:', error);
  }

  const audio = await getTavernAudio();

  return (
    <main>
      <CardGame art={art} families={families} audio={audio} />
    </main>
  );
}
