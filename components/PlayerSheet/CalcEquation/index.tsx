'use client';

import { Fragment, type ReactNode } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { IAcPart, IDamageLine, IPart } from '@/lib/combatMath';
import CalcEquationHandles from './handles';

export interface ICalcTerm {
  key: string;
  /** O nome da parcela ("FOR", "refino"); sem ele só o número aparece. */
  label?: string;
  value: number;
  /** Com `hint` o número vira uma sigla explicada ("bônus da arma"). */
  hint?: string;
}

interface IProps {
  /** O primeiro termo, antes dos outros: os dados ("1d12") ou a base. */
  lead?: string;
  terms: ICalcTerm[];
  /** O resultado depois do "=": "1d12+11". */
  result: string;
}

const text = (n: number) => (n < 0 ? `−${Math.abs(n)}` : String(n));

const BONUS_HINT = 'bônus da arma, já na fórmula da loja';

/** O dano como soma: "1d12 + DES 3 + 6 + refino 2 = 1d12+11". */
export function damageTerms(line: IDamageLine): {
  lead: string;
  terms: ICalcTerm[];
} {
  const parts = line.parts;
  const fixed = line.flat - parts.reduce((sum, p) => sum + p.value, 0);
  return {
    lead: line.dice ?? String(fixed),
    terms: parts.map((p) =>
      p.label === 'bônus'
        ? { key: p.label, value: p.value, hint: BONUS_HINT }
        : { key: p.label, label: p.label, value: p.value }
    ),
  };
}

/** O acerto como soma: "FOR 3 + prof. 2 + refino 1 = +6". */
export function attackTerms(parts: IPart[]): ICalcTerm[] {
  return parts.map((p) => {
    if (p.source === 'proficiency') {
      return { key: p.label, label: 'prof.', value: p.value };
    }
    if (p.source === 'tier') {
      return { key: p.label, value: p.value, hint: BONUS_HINT };
    }
    return {
      key: p.label,
      label: p.source === 'refine' ? 'refino' : p.label,
      value: p.value,
    };
  });
}

/** Um grupo da CA como soma: "base 16 + DES 2 + refino 1 = 19". */
export function groupTerms(parts: IAcPart[]): ICalcTerm[] {
  return parts.map((p) => ({
    key: `${p.term}-${p.label}`,
    ...(p.term === 'base' ? {} : { label: p.term }),
    value: p.value,
  }));
}

/** Uma conta de soma, com o nome de cada parcela em letra pequena. */
const CalcEquation = ({ lead, terms, result }: IProps) => {
  const handles = useCssHandles(CalcEquationHandles);
  const items: { key: string; node: ReactNode }[] = [];
  if (lead !== undefined) items.push({ key: 'lead', node: lead });
  for (const term of terms) {
    items.push({
      key: term.key,
      node: term.hint ? (
        <abbr title={term.hint}>{text(term.value)}</abbr>
      ) : (
        <>
          {term.label && (
            <span className={handles.sheetEqKey}>{term.label}</span>
          )}{' '}
          {text(term.value)}
        </>
      ),
    });
  }
  return (
    <span className={handles.sheetEq}>
      {items.map((item, i) => (
        <Fragment key={`${item.key}-${i}`}>
          {i > 0 && <span className={handles.sheetEqOp}> + </span>}
          {item.node}
        </Fragment>
      ))}
      <span className={handles.sheetEqOp}> = </span>
      <span className={handles.sheetEqSum}>{result}</span>
    </span>
  );
};

export default CalcEquation;
