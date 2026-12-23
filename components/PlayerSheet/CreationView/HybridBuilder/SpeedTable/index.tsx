'use client';

import { useId } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { hybridSpeed } from '@/lib/hybrid/sheet';
import type { IHybridResult } from '@/lib/hybrid/rules';
import { SPEED_MODES } from '@/lib/staffSpeed';
import Note from '../Note';
import HybridBuilderHandles from '../handles';
import type { THybridBuilder } from '../useHybridBuilder';

interface IProps {
  builder: THybridBuilder;
  result: IHybridResult;
}

const NAMES = {
  walk: 'Terra',
  fly: 'Voo',
  swim: 'Natação',
  climb: 'Escalada',
  burrow: 'Escavação',
} as const;

const meters = (value: number) => `${String(value).replace('.', ',')} m`;

/** The speed the staff sets over the calculated one, mode by mode. */
const SpeedTable = ({ builder, result }: IProps) => {
  const handles = useCssHandles(HybridBuilderHandles);
  const id = useId();
  const { book, staffSpeed, speedTyped, speedInvalid, setSpeed } = builder;
  const computed = hybridSpeed(result, book!.rows);
  const final = hybridSpeed(result, book!.rows, staffSpeed);
  const dominant = result.origins.some((o) => o.dominant);

  return (
    <section className={handles.crMixGroup}>
      <h4 className={handles.crMixGroupHead}>Deslocamento</h4>
      <table className={handles.crMixSpeed}>
        <thead>
          <tr>
            <th scope="col">Modo</th>
            <th scope="col">Calculado</th>
            <th scope="col">Definido pela staff</th>
            <th scope="col">Vale na ficha</th>
          </tr>
        </thead>
        <tbody>
          {SPEED_MODES.map((mode) => {
            const bad = speedInvalid.includes(mode);
            const stored = staffSpeed?.[mode];
            const text =
              speedTyped[mode] ??
              (stored === undefined ? '' : String(stored).replace('.', ','));
            return (
              <tr key={mode}>
                <th scope="row">
                  <label htmlFor={`${id}-${mode}`}>{NAMES[mode]}</label>
                </th>
                <td>
                  {computed[mode] !== undefined ? meters(computed[mode]) : '—'}
                </td>
                <td>
                  <input
                    id={`${id}-${mode}`}
                    inputMode="decimal"
                    value={text}
                    disabled={!builder.canEdit}
                    aria-label={`${NAMES[mode]} em metros, definido pela staff`}
                    aria-invalid={bad || undefined}
                    onChange={(e) => setSpeed(mode, e.target.value)}
                  />{' '}
                  m{bad && <small role="alert">De 0 a 1000.</small>}
                </td>
                <td>{final[mode] !== undefined ? meters(final[mode]) : '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className={handles.crMixText}>
        Vazio usa o calculado. 0 tira o modo da ficha.
      </p>
      {dominant && final.walk === undefined && speedInvalid.length === 0 && (
        <Note level="warning">
          {staffSpeed?.walk === 0
            ? 'O deslocamento em terra foi tirado.'
            : 'Sem valor calculado em terra.'}{' '}
          Até a staff preencher, a ficha mostra “A staff confirma”.
        </Note>
      )}
    </section>
  );
};

export default SpeedTable;
