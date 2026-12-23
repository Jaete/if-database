'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { ORIGIN_TABLE, type Sex } from '@/lib/originCities';
import LevelUpDetail from '../../../LevelUpDetail';
import OriginTableHandles from './handles';

interface IProps {
  sex: Sex | null;
  /** The face that came out, if any. */
  face?: number;
}

/** The ten origins, readable before the die is rolled. */
const OriginTable = ({ sex, face }: IProps) => {
  const handles = useCssHandles(OriginTableHandles);
  return (
    <LevelUpDetail kind="1d10" title="As dez origens">
      <ol
        className={handles.crOriginTable}
        data-rolled={face ? true : undefined}
      >
        {ORIGIN_TABLE.map((row) => (
          <li key={row.face} aria-current={row.face === face || undefined}>
            <b>{row.face}</b>
            <span>
              {row.F.slug === row.M.slug ? (
                row.F.name
              ) : sex === 'M' ? (
                `${row.M.name}, sem reino fixo`
              ) : sex === 'F' ? (
                row.F.name
              ) : (
                <em>Depende do sexo</em>
              )}
            </span>
          </li>
        ))}
      </ol>
    </LevelUpDetail>
  );
};

export default OriginTable;
