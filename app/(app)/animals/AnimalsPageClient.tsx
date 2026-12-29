'use client';

import SummonWorkspace from '@/components/SummonWorkspace';
import SummonsProvider from '@/app/context/SummonsContext';
import { TabProvider } from '@/app/context/TabContext';
import type { ISummon, ISummonView } from '@/db/summons/summon';

interface IProps {
  initialAnimals?: ISummonView[];
}

export default function AnimalsPageClient({ initialAnimals }: IProps) {
  return (
    <main>
      <SummonsProvider use="animal" initialSummons={initialAnimals}>
        <TabProvider<ISummon>>
          <SummonWorkspace />
        </TabProvider>
      </SummonsProvider>
    </main>
  );
}
