import type { Metadata } from 'next';
import { connectDB } from '@/lib/db';
import { isImageUrl } from '@/lib/imageUrl';
import PlayerModel from '@/db/players/players';
import { getAuthorizedSession } from '@/services/auth.service';
import DiceGame from '@/components/DiceGame';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Seis Ossos | Bestiário de Terralém',
  description: 'Um jogo de dados na mesa da taverna.',
};

/** Name and photo of the account's latest sheet. Read only. */
async function loadPlayer(): Promise<{ name: string; image?: string }> {
  const fallback = { name: 'Você' };
  try {
    await connectDB();
    const session = await getAuthorizedSession();
    // Never query with an undefined owner: it would match ownerless sheets.
    if (typeof session?.forumUserId !== 'number') return fallback;
    const sheet = await PlayerModel.findOne({
      ownerForumUserId: session.forumUserId,
    })
      .select('name image')
      .sort({ updatedAt: -1 })
      .lean<{ name?: string; image?: string } | null>();
    if (!sheet?.name) return fallback;
    // Without a usable photo the portrait shows the silhouette, name kept.
    const image =
      sheet.image && isImageUrl(sheet.image) ? sheet.image : undefined;
    return image ? { name: sheet.name, image } : { name: sheet.name };
  } catch (error) {
    console.error('Failed to load the dice player:', error);
    return fallback;
  }
}

export default async function TavernaDadosPage() {
  const player = await loadPlayer();

  return (
    <main>
      <DiceGame player={player} />
    </main>
  );
}
