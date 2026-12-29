'use client';

import { useState } from 'react';
import { useSummons } from '@/app/context/SummonsContext';
import { useCssHandles } from '@/hooks/useCssHandles';
import { formatModifier, type AttributeKey } from '@/lib/stats';
import type { IInvokerContext } from '@/lib/summon/formula';
import { ChevronDownIcon } from '../../Icons';
import Cell from './Cell';
import TestPanelHandles from './handles';

interface IProps {
  value: IInvokerContext;
  onChange: (next: IInvokerContext) => void;
}

const ATTRIBUTES: [AttributeKey, string][] = [
  ['str', 'FOR'],
  ['dex', 'DES'],
  ['con', 'CON'],
  ['int', 'INT'],
  ['wis', 'SAB'],
  ['cha', 'CAR'],
];

/** An imaginary summoner to check the formulas with. Never saved. */
const TestPanel = ({ value, onChange }: IProps) => {
  const handles = useCssHandles(TestPanelHandles);
  const [open, setOpen] = useState(false);
  const { use } = useSummons();
  const { level, proficiency, mods } = value;
  const signed = (n: number | undefined) =>
    n === undefined ? '?' : formatModifier(n);

  return (
    <div className={handles.smfTest} role="group" aria-label="Testar com">
      <button
        type="button"
        className={handles.smfTestToggle}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className={handles.smfTestSummary}>
          <b>Testar com</b>
          nível {level ?? '?'}, prof. {signed(proficiency)}, SAB{' '}
          {signed(mods.wis)}
        </span>
        <ChevronDownIcon />
      </button>
      {open && (
        <div className={handles.smfTestBody}>
          <div className={handles.smfTestGrid}>
            <Cell
              label="Nível"
              value={level}
              onChange={(next) => onChange({ ...value, level: next })}
            />
            <Cell
              label="Prof."
              value={proficiency}
              onChange={(next) => onChange({ ...value, proficiency: next })}
            />
            {ATTRIBUTES.map(([key, label]) => (
              <Cell
                key={key}
                label={label}
                value={mods[key]}
                onChange={(next) =>
                  onChange({ ...value, mods: { ...mods, [key]: next } })
                }
              />
            ))}
          </div>
          <p className={handles.smfTestHint}>
            Modificadores de um {use === 'animal' ? 'responsável' : 'invocador'}{' '}
            imaginário, só para conferir as contas. Não são gravados.
          </p>
        </div>
      )}
    </div>
  );
};

export default TestPanel;
