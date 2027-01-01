import { connectDB } from '@/lib/db';
import { deityArt } from '@/lib/pantheon/art';
import { DEITY_ROSTER } from '@/lib/pantheon/roster';
import { getDeityCards } from '@/services/deity.service';
import { deitySlug } from '@/services/deityTopic.service';
import PantheonIndex from '@/components/PantheonIndex';
import type { IPantheonGroup } from '@/components/PantheonIndex';

export const dynamic = 'force-dynamic';

export default async function PantheonPage() {
  await connectDB();
  const deities = await getDeityCards();
  const bySlug = new Map(deities.map((deity) => [deity.slug, deity]));

  const groups: IPantheonGroup[] = DEITY_ROSTER.map((group) => ({
    ...group,
    deities: group.deities.map((entry) => {
      const slug = deitySlug(entry.name);
      const deity = bySlug.get(slug);
      return {
        ...entry,
        slug,
        page: deity && {
          image: deityArt(slug, deity),
          keywords: [
            ...deity.titles,
            ...deity.portfolio,
            ...deity.domains.map((domain) => domain.label),
            deity.orderName,
          ].join(' '),
        },
      };
    }),
  }));

  return (
    <main>
      <PantheonIndex groups={groups} />
    </main>
  );
}
