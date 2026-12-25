// What the card table needs from the server.
import {
  artSlugsOf,
  toCardArtMap,
  toCardFamilies,
  type TCardArtMap,
} from '../lib/cardArt';
import { CARDS } from '../lib/cardGame/cards/placeholder';
import { displayFamily } from '../lib/cardGame/deck/family';
import { connectDB } from '../lib/db';
import { getTavernAudio } from '../lib/tavernAudioFiles';
import { getMonsterArt } from './monster.service';

export async function loadCardTable() {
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

  return { art, families, audio };
}
