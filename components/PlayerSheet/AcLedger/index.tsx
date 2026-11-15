'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { signed, type IAcGroup, type IArmorClass } from '@/lib/combatMath';
import AcLedgerHandles from './handles';

interface IProps {
  ac: IArmorClass;
  /** Uma coluna só (celular, popover): sem a linha corrida e sem os "+". */
  stacked?: boolean;
}

const termLine = (group: IAcGroup, i: number) => {
  const part = group.parts[i];
  if (part.term === 'base') {
    return group.key === 'base'
      ? `Sem armadura ${part.value}`
      : `${group.name} ${part.value}`;
  }
  if (part.source === 'ability' && part.label.startsWith('DES')) {
    return `DES ${signed(part.value)}${part.label.slice(3)}`;
  }
  if (part.source === 'adjustment') return `ajuste ${signed(part.value)}`;
  if (group.key.startsWith('effect:') || group.key === 'shield') {
    return `${group.name} ${signed(part.value)}`;
  }
  if (part.term.startsWith('nível')) {
    return `${group.name} ${part.term.replace('nível', 'nv')} ${signed(part.value)}`;
  }
  return `${part.term} ${signed(part.value)}`;
};

/**
 * A conta da CA agrupada por origem (armadura, escudo, efeitos, classe,
 * ajustes), com o total e o que não soma. Com a CA fixada pela staff a conta
 * continua aqui, riscada, e a fixada aparece embaixo com o motivo.
 */
const AcLedger = ({ ac, stacked = false }: IProps) => {
  const handles = useCssHandles(AcLedgerHandles);
  if (ac.mode === 'legacy') return null;

  const struck = ac.override !== null;
  const calculated = ac.calculated ?? 0;
  const oneLine = `${ac.groups
    .flatMap((g) => g.parts.map((_, i) => termLine(g, i)))
    .join(' · ')} = `;

  return (
    <div
      className={`${handles.sheetLedger}${stacked ? ` ${applyModifiers(handles.sheetLedger, 'stacked')}` : ''}`}
    >
      {!stacked && ac.groups.length > 0 && (
        <p className={handles.sheetLedgerLine} aria-hidden="true">
          {oneLine}
          <b>{calculated}</b>
        </p>
      )}
      {ac.groups.length > 0 && (
        <div
          className={`${handles.sheetLedgerTape}${struck ? ` ${applyModifiers(handles.sheetLedgerTape, 'struck')}` : ''}`}
        >
          <ul className={handles.sheetLedgerList} aria-label="Soma da CA">
            {ac.groups.map((group, i) => (
              <li key={group.key} className={handles.sheetLedgerItem}>
                {i > 0 && (
                  <span className={handles.sheetLedgerPlus} aria-hidden="true">
                    +
                  </span>
                )}
                <div
                  className={`${handles.sheetLedgerGroup}${group.adjustment ? ` ${applyModifiers(handles.sheetLedgerGroup, 'adj')}` : ''}`}
                >
                  <span className={handles.sheetLedgerKind}>{group.kind}</span>
                  <h4 className={handles.sheetLedgerName}>
                    {group.name}
                    <span>
                      {group.absolute ? group.subtotal : signed(group.subtotal)}
                    </span>
                  </h4>
                  {(group.parts.length > 1 ||
                    group.adjustment ||
                    group.parts[0].note) && (
                    <ul className={handles.sheetLedgerTerms}>
                      {group.parts.map((part, j) => (
                        <li key={`${part.term}-${j}`}>
                          <span>
                            {group.adjustment ? part.label : part.term}
                            {part.note && <small> ({part.note})</small>}
                          </span>
                          <b>
                            {part.term === 'base' && group.absolute
                              ? part.value
                              : signed(part.value)}
                          </b>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </li>
            ))}
            <li className={handles.sheetLedgerItem}>
              <span className={handles.sheetLedgerPlus} aria-hidden="true">
                =
              </span>
              <div className={handles.sheetLedgerTotal}>
                <span>{struck ? 'Calculada' : 'CA'}</span>
                <b>{calculated}</b>
              </div>
            </li>
          </ul>
        </div>
      )}
      {ac.override && (
        <div className={handles.sheetLedgerFixed}>
          <span>Fixada pela staff</span>
          <b>{ac.override.value}</b>
          <p>{ac.override.reason}</p>
          <small>Vence o cálculo e os ajustes.</small>
        </div>
      )}
      {ac.skipped.length > 0 && (
        <p className={handles.sheetLedgerOff}>
          Não somam:{' '}
          {ac.skipped.map((skip, i) => (
            <span key={skip.reason + skip.names.join()}>
              {i > 0 && ' · '}
              <b>{skip.names.join(', ')}</b>: {skip.reason}
            </span>
          ))}
          .
        </p>
      )}
    </div>
  );
};

export default AcLedger;
