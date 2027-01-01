'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { useDevotionDeities } from '@/hooks/useDevotionDeities';
import { findDevotionDeity } from '@/lib/pantheon/devotion';
import DivineTrait from '../../DivineTrait';
import InfoRow from '../../InfoRow';
import DevotionHandles from './handles';

interface IProps {
  value: string;
}

/** The "Adoração" row, linked to the Panteão when the text names a deity. */
const Devotion = ({ value }: IProps) => {
  const handles = useCssHandles(DevotionHandles);
  const { deities } = useDevotionDeities(true);
  const deity = findDevotionDeity(value, deities);

  return (
    <>
      <InfoRow label="Adoração: ">
        {deity ? (
          <>
            <a
              className={handles.citizenDevotionLink}
              href={`/pantheon/${deity.slug}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              {deity.name}
            </a>
            {value !== deity.name && ` (na ficha: ${value})`}
          </>
        ) : (
          value
        )}
      </InfoRow>
      {deity?.divineTrait && <DivineTrait trait={deity.divineTrait} />}
    </>
  );
};

export default Devotion;
