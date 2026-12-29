'use client';

import SummonWorkspace from '@/components/SummonWorkspace';
import SummonsProvider from '@/app/context/SummonsContext';
import { TabProvider } from '@/app/context/TabContext';
import type { ISummon, ISummonView } from '@/db/summons/summon';

interface IProps {
  initialSummons?: ISummonView[];
}

export default function SummonsPageClient({ initialSummons }: IProps) {
  return (
    <main>
      <SummonsProvider initialSummons={initialSummons}>
        <TabProvider<ISummon>>
          <SummonWorkspace />
        </TabProvider>
      </SummonsProvider>
    </main>
  );
}
