'use client';

import { useId, type KeyboardEvent } from 'react';
import type { TTextAction } from '@/lib/gameText/edit';
import { asSaved } from '@/lib/gameText/normalize';
import { useCssHandles } from '@/hooks/useCssHandles';
import GameText from '../GameText';
import Segmented from '../Segmented';
import { useGameTextField } from './useGameTextField';
import GameTextFieldHandles from './handles';
import '@/styles/components/gameTextField.scss';

interface IProps {
  value: string;
  onChange: (next: string) => void;
  /** Names the textarea; a visible label is the owner's. */
  label: string;
  placeholder?: string;
  /** The server's limit for the field. */
  max?: number;
  /** Stored as a list of paragraphs: the preview joins them the same way. */
  paragraphs?: boolean;
  /** Tables of the ability, for `[[tabela:N]]` in the preview. */
  tables?: { head: string[]; rows: string[][] }[];
  onKeyDown?: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  autoFocus?: boolean;
}

const TOOLS: { action: TTextAction; text: string; label: string }[] = [
  { action: 'heading', text: 'Título', label: 'Título ou subtítulo' },
  { action: 'bold', text: 'Negrito', label: 'Negrito' },
  { action: 'italic', text: 'Itálico', label: 'Itálico' },
  { action: 'list', text: 'Lista', label: 'Lista' },
  { action: 'table', text: 'Tabela', label: 'Inserir tabela' },
];

/** A textarea for game text: toolbar, clean paste and the player's view. */
const GameTextField = ({
  value,
  onChange,
  label,
  placeholder,
  max = 20000,
  paragraphs,
  tables,
  onKeyDown,
  autoFocus,
}: IProps) => {
  const handles = useCssHandles(GameTextFieldHandles);
  const id = useId();
  const { ref, mode, setMode, run, onPaste } = useGameTextField(
    value,
    onChange,
    max
  );
  const preview = mode === 'preview';
  const saved = preview ? asSaved(value, paragraphs) : '';

  return (
    <div className={handles.gtf}>
      <div className={handles.gtfBar}>
        <div
          className={handles.gtfTools}
          role="toolbar"
          aria-label="Formatação"
          aria-controls={id}
        >
          {TOOLS.map((tool) => (
            <button
              key={tool.action}
              type="button"
              className={`${handles.gtfTool} ${handles.gtfTool}--${tool.action}`}
              aria-label={tool.label}
              title={tool.label}
              disabled={preview}
              onClick={() => run(tool.action)}
            >
              {tool.text}
            </button>
          ))}
        </div>
        <Segmented
          label="Modo do texto"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'write', label: 'Escrever' },
            { value: 'preview', label: 'Prévia' },
          ]}
        />
      </div>

      {/* Hidden rather than removed: the caret and the undo history stay. */}
      <textarea
        id={id}
        ref={ref}
        className={handles.gtfInput}
        hidden={preview}
        value={value}
        placeholder={placeholder}
        maxLength={max}
        rows={8}
        autoFocus={autoFocus}
        aria-label={label}
        onChange={(event) => onChange(event.target.value)}
        onPaste={onPaste}
        onKeyDown={(event) => {
          // Typing must not reach the keyboard navigation behind the modal.
          event.stopPropagation();
          onKeyDown?.(event);
        }}
      />
      {preview && (
        <div className={handles.gtfPreview} role="region" aria-label="Prévia">
          {saved ? (
            <GameText
              text={saved}
              tables={tables?.map((t) => ({ headers: t.head, rows: t.rows }))}
              staff
            />
          ) : (
            <p className={handles.gtfEmpty}>
              Sem texto: o jogador não vê este bloco.
            </p>
          )}
        </div>
      )}
    </div>
  );
};

export default GameTextField;
