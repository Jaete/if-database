'use client';

import { useId } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import {
  COLUMN_ROLE_WHY,
  flagBlockedReason,
  type ColumnFlag,
} from '@/lib/itemColumnLabels';
import {
  MAX_LONGTEXT,
  MAX_OPTION,
  MAX_OPTIONS,
  MAX_TEXT,
  MAX_UNIT,
  type IColumnDef,
} from '@/lib/itemColumns';
import { setColumnFlag } from '@/lib/itemColumnsEdit';
import {
  ChevronDownIcon,
  ChevronUpIcon,
  LockIcon,
  PlusIcon,
  TrashIcon,
} from '../../../../Icons';
import ItemButton from '../../../../ItemButton';
import ItemIconButton from '../../../../ItemButton/IconButton';
import ItemColumnDetailHandles from './handles';

interface IProps {
  id: string;
  def: IColumnDef;
  onChange: (def: IColumnDef) => void;
}

const FLAGS: { flag: ColumnFlag; label: string }[] = [
  { flag: 'sortable', label: 'Ordenável' },
  { flag: 'filterable', label: 'Filtrável' },
  { flag: 'searchable', label: 'Buscável' },
  { flag: 'required', label: 'Obrigatória' },
];

/**
 * A parte aberta de uma coluna: ordenável, filtrável, buscável, obrigatória,
 * link, unidade e opções. A opção que o tipo não comporta fica desligada, com
 * o motivo escrito ao lado (não só no balão).
 */
const ColumnDetail = ({ id, def, onChange }: IProps) => {
  const handles = useCssHandles(ItemColumnDetailHandles);
  const base = useId();
  const options = def.options ?? [];
  const setOptions = (next: string[]) => onChange({ ...def, options: next });
  const moveOption = (i: number, dir: -1 | 1) => {
    const next = [...options];
    [next[i], next[i + dir]] = [next[i + dir], next[i]];
    setOptions(next);
  };

  return (
    <div className={handles.itemColDet} id={id}>
      {def.role && (
        <p className={handles.itemColWhy}>
          <LockIcon />
          <span>
            {COLUMN_ROLE_WHY[def.role]} O tipo é definido pelo papel. Dá para
            renomear e esconder da tabela, mas não remover.
          </span>
        </p>
      )}

      <div
        className={handles.itemColFlags}
        role="group"
        aria-label={`Comportamento da coluna ${def.label}`}
      >
        {FLAGS.map(({ flag, label }) => {
          const why = flagBlockedReason(def, flag);
          const checked =
            flag === 'required' && def.role === 'name'
              ? true
              : why
                ? false
                : def[flag];
          return (
            <label
              key={flag}
              className={`${handles.itemColFlag}${
                why ? ` ${applyModifiers(handles.itemColFlag, 'off')}` : ''
              }`}
            >
              <input
                type="checkbox"
                checked={checked}
                disabled={!!why}
                onChange={(e) =>
                  onChange(setColumnFlag(def, flag, e.target.checked))
                }
              />
              {label}
              {why && <small className={handles.itemColFlagWhy}>{why}</small>}
            </label>
          );
        })}
        {def.type === 'text' && def.role === null && (
          <label className={handles.itemColFlag}>
            <input
              type="checkbox"
              checked={!!def.asLink}
              onChange={(e) => {
                const next = { ...def };
                if (e.target.checked) next.asLink = true;
                else delete next.asLink;
                onChange(next);
              }}
            />
            Mostrar como link
          </label>
        )}
      </div>

      {def.type === 'number' && (
        <div className={handles.itemColUnit}>
          <label htmlFor={`${base}-unit`}>Unidade (opcional)</label>
          <input
            id={`${base}-unit`}
            value={def.unit ?? ''}
            maxLength={MAX_UNIT}
            placeholder="turnos, kg, metros"
            onChange={(e) => {
              const next = { ...def };
              if (e.target.value.trim()) next.unit = e.target.value;
              else delete next.unit;
              onChange(next);
            }}
          />
        </div>
      )}
      {(def.type === 'text' || def.type === 'longtext') && (
        <p className={handles.itemColHelp}>
          Até{' '}
          {(def.type === 'text' ? MAX_TEXT : MAX_LONGTEXT).toLocaleString(
            'pt-BR'
          )}{' '}
          caracteres por item.
          {def.type === 'longtext' &&
            ' Na tabela aparece cortado; o detalhe mostra tudo.'}
        </p>
      )}

      {def.type === 'select' && (
        <div className={handles.itemColOpts}>
          <span className={handles.itemColHelp}>
            Opções (a ordem vale para ordenar) · {options.length} de{' '}
            {MAX_OPTIONS}
          </span>
          <ul>
            {options.map((option, i) => (
              <li key={i} className={handles.itemColOpt}>
                <input
                  value={option}
                  maxLength={MAX_OPTION}
                  aria-label={`Opção ${i + 1}`}
                  onChange={(e) =>
                    setOptions(
                      options.map((o, n) => (n === i ? e.target.value : o))
                    )
                  }
                />
                <ItemIconButton
                  label={`Subir opção ${option || i + 1}`}
                  disabled={i === 0}
                  onClick={() => moveOption(i, -1)}
                >
                  <ChevronUpIcon />
                </ItemIconButton>
                <ItemIconButton
                  label={`Descer opção ${option || i + 1}`}
                  disabled={i === options.length - 1}
                  onClick={() => moveOption(i, 1)}
                >
                  <ChevronDownIcon />
                </ItemIconButton>
                <ItemIconButton
                  danger
                  label={`Remover opção ${option || i + 1}`}
                  onClick={() => setOptions(options.filter((_, n) => n !== i))}
                >
                  <TrashIcon />
                </ItemIconButton>
              </li>
            ))}
          </ul>
          <div>
            <ItemButton
              small
              variant="ghost"
              icon={<PlusIcon />}
              disabled={options.length >= MAX_OPTIONS}
              onClick={() => setOptions([...options, ''])}
            >
              Adicionar opção
            </ItemButton>
          </div>
        </div>
      )}
    </div>
  );
};

export default ColumnDetail;
