'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import FieldFrame from '../FieldFrame';
import { fieldAria } from '../FieldFrame/aria';
import FieldFrameHandles from '../FieldFrame/handles';
import SymbolFieldHandles from './handles';
import '@/styles/components/symbolField.scss';

interface IProps {
  id: string;
  label: string;
  value: string;
  onChange: (next: string) => void;
  error?: string | null;
  optional?: boolean;
  suggestions?: readonly string[];
}

const SUGGESTIONS = [
  '⚔',
  '✧',
  '♜',
  '♞',
  '❧',
  '◇',
  '▤',
  '◎',
  '♙',
  '▦',
  '⚖',
  '⌂',
  '◈',
] as const;

const graphemes = (text: string): string[] => {
  try {
    return Array.from(
      new Intl.Segmenter('pt-BR').segment(text),
      (part) => part.segment
    );
  } catch {
    return Array.from(text);
  }
};

/** Um único caractere (ícone ou símbolo), com sugestões para escolher. */
const SymbolField = ({
  id,
  label,
  value,
  onChange,
  error,
  optional,
  suggestions = SUGGESTIONS,
}: IProps) => {
  const handles = useCssHandles(SymbolFieldHandles);
  const frame = useCssHandles(FieldFrameHandles);

  // Digitar sobre um símbolo já preenchido deixa dois: vale o mais novo.
  const handleChange = (next: string) => {
    const parts = graphemes(next);
    onChange(parts.length > 1 ? parts[parts.length - 1] : next);
  };

  return (
    <FieldFrame
      id={id}
      label={label}
      optional={optional}
      hint="Um caractere. Escolha um abaixo ou digite o seu."
      error={error}
    >
      <div className={handles.symbolFieldRow}>
        <input
          id={id}
          className={`${frame.fieldFrameInput} ${handles.symbolFieldInput}`}
          type="text"
          autoComplete="off"
          value={value}
          onChange={(event) => handleChange(event.target.value)}
          {...fieldAria(id, { hasHint: true, error })}
        />
        <div
          className={handles.symbolFieldPicks}
          role="group"
          aria-label="Sugestões"
        >
          {suggestions.map((symbol) => (
            <button
              key={symbol}
              type="button"
              className={handles.symbolFieldPick}
              aria-label={`Usar ${symbol}`}
              onClick={() => onChange(symbol)}
            >
              {symbol}
            </button>
          ))}
        </div>
      </div>
    </FieldFrame>
  );
};

export default SymbolField;
