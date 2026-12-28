'use client';

import { useEffect, type ReactNode } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { isImageUrl, isUploadedImageUrl } from '@/lib/imageUrl';
import { LoadingIcon, UploadIcon } from '../Icons';
import PromptModalHandles from '@/components/PromptModal/handles';
import ImageFieldHandles from './handles';
import { useImageField } from './useImageField';
import '@/styles/components/imageField.scss';

interface IProps {
  value: string;
  onChange: (next: string) => void;
  /** Forma da miniatura: retrato 3:4 (classes) ou paisagem 16:9 (magias). */
  aspect?: 'portrait' | 'landscape' | 'square' | 'wide';
  /** Dica sob o campo. */
  hint?: string;
  /**
   * `false` esconde o campo de URL: só o envio de arquivo preenche o valor, e
   * a miniatura aceita também as artes do próprio app (caminhos com `/`).
   */
  allowExternal?: boolean;
  /** Rota que recebe o arquivo. */
  uploadUrl?: string;
  /** Id do botão de envio (alvo de foco e de rótulo). */
  id?: string;
  describedBy?: string;
  /**
   * Avisa quando um envio começa e termina (também se o campo sair da tela no
   * meio). Precisa ser uma função estável.
   */
  onUploadingChange?: (uploading: boolean) => void;
  /** Desenho próprio no lugar da miniatura (e do nome do arquivo). */
  thumb?: ReactNode;
  /** Do que é a imagem, quando há vários campos iguais na tela. */
  subject?: string;
}

const isUrl = (value: string) => isImageUrl(value.trim());

const PLACEHOLDERS = {
  portrait: 'https://… (retrato vertical, ~3:4)',
  landscape: 'https://… (paisagem, ~16:9)',
  square: 'https://… (quadrada, 1:1)',
  wide: 'https://… (faixa larga, ~12:5)',
} as const;

// Nome mostrado no lugar do campo de URL quando só o envio é aceito.
const fileName = (value: string) =>
  isUploadedImageUrl(value) ? 'Imagem enviada' : value.split('/').pop() || '';

/**
 * A URL de uma arte, com uma miniatura do que ela carrega. Aceita colar um
 * link, escolher um arquivo ou soltá-lo no campo: o arquivo vai para o app e a
 * URL devolvida preenche o valor.
 */
const ImageField = ({
  value,
  onChange,
  aspect = 'portrait',
  hint,
  allowExternal = true,
  uploadUrl,
  id,
  describedBy,
  onUploadingChange,
  thumb,
  subject,
}: IProps) => {
  const handles = useCssHandles(ImageFieldHandles);
  const prompt = useCssHandles(PromptModalHandles);
  const {
    inputRef,
    openPicker,
    onPick,
    dropProps,
    dragging,
    uploading,
    error,
  } = useImageField(onChange, uploadUrl);

  useEffect(() => {
    if (!uploading) return;
    onUploadingChange?.(true);
    return () => onUploadingChange?.(false);
  }, [uploading, onUploadingChange]);

  const action = () => {
    if (uploading) return 'Enviando…';
    return shown ? 'Substituir imagem' : 'Enviar imagem';
  };
  const shown = allowExternal ? isUrl(value) : value.trim().startsWith('/');

  return (
    <>
      <span
        className={`${handles.imageField}${
          dragging ? ` ${applyModifiers(handles.imageField, 'dragging')}` : ''
        }`}
        {...dropProps}
      >
        {thumb ?? (
          <span
            className={`${handles.imageThumb} ${applyModifiers(
              handles.imageThumb,
              aspect
            )}`}
            style={
              shown
                ? { backgroundImage: `url(${JSON.stringify(value.trim())})` }
                : undefined
            }
            aria-hidden="true"
          />
        )}
        <span className={handles.imageBody}>
          {allowExternal ? (
            <input
              className={prompt.promptInput}
              type="text"
              inputMode="url"
              value={value}
              placeholder={PLACEHOLDERS[aspect]}
              aria-label="Imagem (URL)"
              onChange={(event) => onChange(event.target.value)}
              // O Escape é do modal e as setas não devem vazar para a página atrás.
              onKeyDown={(event) => event.stopPropagation()}
            />
          ) : (
            shown &&
            !thumb && (
              <span className={handles.imageName}>
                {fileName(value.trim())}
              </span>
            )
          )}
          <span className={handles.imageActions}>
            <button
              type="button"
              id={id}
              className={handles.imageUpload}
              aria-describedby={describedBy}
              aria-label={subject ? `${action()}: ${subject}` : undefined}
              disabled={uploading}
              onClick={openPicker}
            >
              {uploading ? (
                <LoadingIcon
                  className={`${handles.imageUploadIcon} ${applyModifiers(handles.imageUploadIcon, 'busy')}`}
                />
              ) : (
                <UploadIcon className={handles.imageUploadIcon} />
              )}
              {action()}
            </button>
            <span className={handles.imageHint}>ou solte um arquivo aqui</span>
          </span>
          {allowExternal && isUploadedImageUrl(value.trim()) && (
            <span className={handles.imageHint}>
              A imagem atual é substituída ao salvar.
            </span>
          )}
          {error && (
            <span className={handles.imageError} role="alert">
              {error}
            </span>
          )}
          <input
            ref={inputRef}
            className={handles.imageFile}
            type="file"
            accept="image/*"
            tabIndex={-1}
            aria-hidden="true"
            onChange={onPick}
          />
        </span>
      </span>
      {hint && <span className={handles.imageHint}>{hint}</span>}
    </>
  );
};

export default ImageField;
