import type { Metadata, Viewport } from 'next';
import TavernEmbed from '@/components/TavernEmbed';

export const metadata: Metadata = { title: 'Taverna' };

export const viewport: Viewport = {
  colorScheme: 'dark light',
  viewportFit: 'cover',
};

export default function EmbedTavernLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <TavernEmbed forumOrigin={process.env.FORUM_ORIGIN ?? ''}>
      {children}
    </TavernEmbed>
  );
}
