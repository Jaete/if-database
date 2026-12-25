import type { Metadata, Viewport } from 'next';
import {
  getDiceSfx,
  getDiceVoices,
  getTavernMusic,
} from '@/lib/tavernAudioFiles';
import TavernEmbed from '@/components/TavernEmbed';
import DiceSfxPreload from '@/components/DiceSfxPreload';
import TavernMusic from '@/components/TavernMusic';

export const metadata: Metadata = { title: 'Taverna' };

export const viewport: Viewport = {
  colorScheme: 'dark light',
  viewportFit: 'cover',
};

export default async function EmbedTavernLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const [tracks, diceSfx, voices] = await Promise.all([
    getTavernMusic(),
    getDiceSfx(),
    getDiceVoices(),
  ]);

  return (
    <TavernEmbed forumOrigin={process.env.FORUM_ORIGIN ?? ''}>
      <TavernMusic tracks={tracks} />
      <DiceSfxPreload files={diceSfx} voices={voices} />
      {children}
    </TavernEmbed>
  );
}
