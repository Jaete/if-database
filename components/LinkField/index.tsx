'use client';

import { useId } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { normalizePortalHref } from '@/lib/portalValidate';
import FieldFrame from '../FieldFrame';
import { fieldAria } from '../FieldFrame/aria';
import { AlertIcon, AnchorIcon, ExternalLinkIcon, LinkIcon } from '../Icons';
import LinkFieldHandles from './handles';
import '@/styles/components/linkField.scss';

interface IProps {
  id: string;
  label: string;
  /** `null` só com `nullable`: "ainda não cadastrado". */
  value: string | null;
  onChange: (next: string | null) => void;
  /** Mostra a opção "Ainda não cadastrado" (o link vira `null`). */
  nullable?: boolean;
  /** Deixa passar `#qualquer-seção` (itens do menu que abrem um diálogo). */
  anyHash?: boolean;
  /** Âncoras sugeridas ao digitar (com rótulo opcional, ex.: "Notícias 2"). */
  suggestions?: readonly (string | { value: string; label?: string })[];
  hint?: string;
  /** Erro de validação (local ou do servidor); só aparece depois de tocar. */
  error?: string | null;
  optional?: boolean;
}

const DEFAULT_HINT = '#seção da home, /caminho do fórum ou https://';
const INVALID = 'Link inválido. Use #seção, /caminho do fórum ou https://.';

const kindOf = (value: string, anyHash: boolean) => {
  const text = value.trim();
  if (!text) return null;
  if (normalizePortalHref(text, { anyHash }) === null) return 'invalid';
  if (text.startsWith('#')) return 'anchor';
  if (text.startsWith('/')) return 'forum';
  return 'external';
};

const KINDS = {
  anchor: { label: 'Seção da home', Icon: AnchorIcon },
  forum: { label: 'Fórum', Icon: LinkIcon },
  external: { label: 'Nova aba', Icon: ExternalLinkIcon },
  invalid: { label: 'Inválido', Icon: AlertIcon },
} as const;

/** Link do portal (âncora, caminho do fórum ou https) com o tipo à vista. */
const LinkField = ({
  id,
  label,
  value,
  onChange,
  nullable = false,
  anyHash = false,
  suggestions,
  hint = DEFAULT_HINT,
  error,
  optional,
}: IProps) => {
  const handles = useCssHandles(LinkFieldHandles);
  const listId = useId();
  const unset = nullable && value === null;
  const text = value ?? '';
  const kind = unset ? null : kindOf(text, anyHash);
  const shown = error && kind === 'invalid' ? INVALID : error;
  const aria = fieldAria(id, { hasHint: true, error: shown });
  const Kind = kind ? KINDS[kind] : null;

  return (
    <FieldFrame
      id={id}
      label={label}
      optional={optional}
      hint={hint}
      error={shown}
    >
      <div
        className={`${handles.linkFieldBox}${
          shown ? ` ${applyModifiers(handles.linkFieldBox, 'invalid')}` : ''
        }`}
      >
        <input
          id={id}
          className={handles.linkFieldInput}
          type="text"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          value={text}
          disabled={unset}
          placeholder="#aventuras, /t123-topico ou https://"
          list={suggestions ? listId : undefined}
          onChange={(event) => onChange(event.target.value)}
          {...aria}
        />
        {Kind && (
          <span
            className={`${handles.linkFieldKind}${
              kind === 'invalid'
                ? ` ${applyModifiers(handles.linkFieldKind, 'invalid')}`
                : ''
            }`}
          >
            <Kind.Icon />
            {Kind.label}
          </span>
        )}
      </div>
      {nullable && (
        <label className={handles.linkFieldUnset}>
          <input
            type="checkbox"
            className={handles.linkFieldUnsetBox}
            checked={unset}
            onChange={(event) => onChange(event.target.checked ? null : '')}
          />
          Ainda não cadastrado (o botão avisa “em breve”)
        </label>
      )}
      {suggestions && (
        <datalist id={listId}>
          {suggestions.map((anchor) =>
            typeof anchor === 'string' ? (
              <option key={anchor} value={anchor} />
            ) : (
              <option key={anchor.value} value={anchor.value}>
                {anchor.label}
              </option>
            )
          )}
        </datalist>
      )}
    </FieldFrame>
  );
};

export default LinkField;
