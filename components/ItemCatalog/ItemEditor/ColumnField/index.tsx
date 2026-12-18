'use client';

import { useId } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { MAX_LONGTEXT, MAX_TEXT, type IColumnDef } from '@/lib/itemColumns';
import ItemField from '../../../ItemField';
import ItemColumnFieldHandles from './handles';

interface IProps {
  def: IColumnDef;
  value: string;
  error: string | null;
  curated: boolean;
  onRelease: () => void;
  onChange: (next: string) => void;
}

// Até aqui a lista cabe em botões de escolha; acima, vira menu.
const MAX_CHOICES = 4;

/**
 * O campo de uma coluna personalizada no editor de item, pelo tipo: texto
 * (ou endereço, se for link), texto longo com contador, número e gil com
 * sufixo, lista (botões de escolha até 4 opções, menu acima) e sim/não.
 */
const ColumnField = ({
  def,
  value,
  error,
  curated,
  onRelease,
  onChange,
}: IProps) => {
  const handles = useCssHandles(ItemColumnFieldHandles);
  const id = `item-ed-x-${useId()}`;
  const common = { curated, onRelease, error, required: def.required };

  if (def.type === 'select') {
    // Valor gravado que saiu da lista continua visível.
    const options = [
      ...(def.options ?? []),
      ...(value && !def.options?.includes(value) ? [value] : []),
    ];
    if (options.length <= MAX_CHOICES) {
      return (
        <ItemField label={def.label} {...common}>
          <div
            className={handles.itemEdCfChoices}
            role="radiogroup"
            aria-label={def.label}
          >
            {options.map((option) => (
              <label
                key={option}
                className={`${handles.itemEdCfChoice}${
                  value === option
                    ? ` ${applyModifiers(handles.itemEdCfChoice, 'on')}`
                    : ''
                }`}
              >
                <input
                  type="radio"
                  name={id}
                  value={option}
                  checked={value === option}
                  onChange={() => onChange(option)}
                />
                {option}
              </label>
            ))}
            {!def.required && (
              <label
                className={`${handles.itemEdCfChoice}${
                  value === ''
                    ? ` ${applyModifiers(handles.itemEdCfChoice, 'on')}`
                    : ''
                }`}
              >
                <input
                  type="radio"
                  name={id}
                  value=""
                  checked={value === ''}
                  onChange={() => onChange('')}
                />
                Sem valor
              </label>
            )}
          </div>
        </ItemField>
      );
    }
    return (
      <ItemField label={def.label} htmlFor={id} {...common}>
        <select
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="" />
          {options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </ItemField>
    );
  }

  if (def.type === 'bool') {
    return (
      <ItemField label={def.label} {...common}>
        <label className={handles.itemEdCfSwitch}>
          <input
            type="checkbox"
            checked={value === 'true'}
            onChange={(e) => onChange(e.target.checked ? 'true' : 'false')}
          />
          {value === 'true' ? 'Sim' : 'Não'}
        </label>
      </ItemField>
    );
  }

  if (def.type === 'longtext') {
    return (
      <ItemField label={def.label} htmlFor={id} {...common}>
        <textarea
          id={id}
          value={value}
          maxLength={MAX_LONGTEXT}
          onChange={(e) => onChange(e.target.value)}
        />
        <span className={handles.itemEdCfCounter}>
          {value.length} / {MAX_LONGTEXT.toLocaleString('pt-BR')}
        </span>
      </ItemField>
    );
  }

  if (def.type === 'number' || def.type === 'gil') {
    const suffix = def.type === 'gil' ? 'gil' : def.unit;
    return (
      <ItemField label={def.label} htmlFor={id} {...common}>
        <span className={handles.itemEdCfSuffix}>
          <input
            id={id}
            inputMode="decimal"
            value={value}
            onChange={(e) => onChange(e.target.value)}
          />
          {suffix && <span>{suffix}</span>}
        </span>
      </ItemField>
    );
  }

  return (
    <ItemField
      label={def.label}
      htmlFor={id}
      hint={
        def.asLink ? 'Aparece como link na tabela e no detalhe.' : undefined
      }
      {...common}
    >
      <input
        id={id}
        type={def.asLink ? 'url' : 'text'}
        inputMode={def.asLink ? 'url' : undefined}
        placeholder={def.asLink ? 'https://' : undefined}
        maxLength={MAX_TEXT}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </ItemField>
  );
};

export default ColumnField;
