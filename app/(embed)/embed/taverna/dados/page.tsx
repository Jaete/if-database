import type { Metadata } from 'next';
import DiceTable from '@/components/TavernEmbed/DiceTable';
import WhenIdentified from '@/components/TavernEmbed/WhenIdentified';

export const metadata: Metadata = { title: 'Seis Ossos' };

export default function EmbedTavernDicePage() {
  return (
    <main>
      <WhenIdentified>
        <DiceTable />
      </WhenIdentified>
    </main>
  );
}
