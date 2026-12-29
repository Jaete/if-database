'use client';

import { useId, useLayoutEffect, useRef, useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import {
  FORMULA_VARIABLES,
  formulaNumber,
  parseFormula,
  resolveFormula,
  variablesOf,
  type IFormulaContext,
  type IFormulaRules,
} from '@/lib/summon/formula';
import { AlertIcon, ChevronDownIcon } from '../Icons';
import FormulaFieldHandles from './handles';
import '@/styles/components/formulaField.scss';

interface IProps {
  label: string;
  value: string;
  onChange: (next: string) => void;
  /** The summoner and creature the result is tried with. */
  context: IFormulaContext;
  rules?: IFormulaRules;
  unit?: string;
  placeholder?: string;
  /** Empty is a normal state: no "write something" line. */
  optional?: boolean;
  /** From the last save; wins over what the field finds itself. */
  error?: string;
  /** Marks the field for the jump to an error. */
  path?: string;
}

const FUNCTIONS: [string, string, number][] = [
  ['menor valor', 'min(; )', 3],
  ['maior valor', 'max(; )', 3],
  ['arredondar para baixo', 'piso()', 1],
  ['arredondar para cima', 'teto()', 1],
];

/** A number or a formula, read back in words and tried on the spot. */
const FormulaField = ({
  label,
  value,
  onChange,
  context,
  rules,
  unit,
  placeholder,
  optional,
  error,
  path,
}: IProps) => {
  const handles = useCssHandles(FormulaFieldHandles);
  const id = useId();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  // Until the field is used, insertions go at the end.
  const used = useRef(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [value]);

  const empty = !value.trim();
  const result = empty ? null : resolveFormula(value, context, rules);
  const parsed = empty ? null : parseFormula(value, rules);
  const fixed = !!parsed?.ok && !variablesOf(parsed.ast).length;
  const problem =
    error ?? (result?.state === 'invalid' ? result.error : undefined);

  const insert = (text: string, back: number) => {
    const el = ref.current;
    if (!el) return;
    const start = used.current ? el.selectionStart : value.length;
    const end = used.current ? el.selectionEnd : value.length;
    onChange(value.slice(0, start) + text + value.slice(end));
    used.current = true;
    requestAnimationFrame(() => {
      el.focus();
      const at = start + text.length - back;
      el.setSelectionRange(at, at);
    });
  };

  const chip = (
    key: string,
    name: string,
    text: string,
    back: number,
    say: string
  ) => (
    <button
      key={key}
      type="button"
      className={handles.formulaFieldChip}
      title={text}
      aria-label={say}
      onClick={() => insert(text, back)}
    >
      {name}
    </button>
  );

  const group = (owner: 'invoker' | 'creature', name: string) => (
    <div
      className={handles.formulaFieldGroup}
      role="group"
      aria-label={`${name}: variáveis`}
    >
      <span className={handles.formulaFieldGroupName}>{name}</span>
      {FORMULA_VARIABLES.filter((v) => v.owner === owner).map((v) =>
        chip(
          v.name,
          v.chip,
          context.ownerLabel
            ? v.name.replace('_invocador', '_responsavel')
            : v.name,
          0,
          `Inserir ${v.words}`
        )
      )}
    </div>
  );

  return (
    <div className={handles.formulaField} data-path={path}>
      <div className={handles.formulaFieldTop}>
        <label className={handles.formulaFieldLabel} htmlFor={id}>
          {label}
        </label>
        <button
          type="button"
          className={handles.formulaFieldToggle}
          aria-expanded={open}
          aria-label={`Variáveis para ${label}`}
          onClick={() => setOpen(!open)}
        >
          Variáveis
          <ChevronDownIcon />
        </button>
      </div>
      <div className={handles.formulaFieldRow}>
        <textarea
          ref={ref}
          id={id}
          rows={1}
          className={handles.formulaFieldInput}
          value={value}
          placeholder={placeholder}
          maxLength={500}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          aria-invalid={problem ? true : undefined}
          aria-describedby={`${id}-read`}
          onFocus={() => (used.current = true)}
          onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
          onChange={(e) => onChange(e.target.value.replace(/\n/g, ' '))}
        />
        {unit && <span className={handles.formulaFieldUnit}>{unit}</span>}
      </div>
      {open && (
        <div className={handles.formulaFieldPalette}>
          {group('invoker', context.ownerLabel ? 'Responsável' : 'Invocador')}
          {rules?.variables !== 'invoker' && group('creature', 'Criatura')}
          <div
            className={handles.formulaFieldGroup}
            role="group"
            aria-label="Funções"
          >
            <span className={handles.formulaFieldGroupName}>Funções</span>
            {FUNCTIONS.map(([name, text, back]) =>
              chip(text, name, text, back, `Inserir ${name}`)
            )}
          </div>
        </div>
      )}
      <div id={`${id}-read`} aria-live="polite">
        {problem ? (
          <p className={handles.formulaFieldError}>
            <AlertIcon />
            {problem}
          </p>
        ) : !result ? (
          !optional && (
            <p className={handles.formulaFieldRead}>Número ou fórmula.</p>
          )
        ) : fixed || result.state === 'invalid' ? null : (
          <p className={handles.formulaFieldRead}>
            {result.text}.{' '}
            <b>
              {result.state === 'open'
                ? `No teste: falta ${result.missing.join(' e ')}`
                : `No teste: ${formulaNumber(result.value)}`}
            </b>
          </p>
        )}
      </div>
    </div>
  );
};

export default FormulaField;
