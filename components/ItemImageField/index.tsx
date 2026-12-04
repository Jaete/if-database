'use client';

import { useRef } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { useImageUpload } from '@/hooks/useImageUpload';
import { isImageUrl } from '@/lib/imageUrl';
import { UploadIcon } from '../Icons';
import ItemButton from '../ItemButton';
import ItemImageFieldHandles from './handles';
import '@/styles/components/itemImageField.scss';

interface IProps {
  value: string;
  onChange: (next: string) => void;
  // Imagem que vale quando o campo está vazio (a arte da categoria).
  fallback?: string | null;
  aspect?: 'square' | 'portrait';
  hint?: string;
  label: string;
}

/**
 * Imagem do item ou da categoria: miniatura, envio de arquivo (vira WebP no
 * servidor) e, se preferir, um link. Vazio usa o fallback.
 */
const ItemImageField = ({
  value,
  onChange,
  fallback = null,
  aspect = 'square',
  hint,
  label,
}: IProps) => {
  const handles = useCssHandles(ItemImageFieldHandles);
  const fileRef = useRef<HTMLInputElement>(null);
  const { upload, uploading, error } = useImageUpload(onChange);
  const own = value.trim() && isImageUrl(value.trim()) ? value.trim() : null;
  const shown = own ?? (fallback && isImageUrl(fallback) ? fallback : null);

  return (
    <div className={handles.itemImage}>
      <span
        className={`${handles.itemImageThumb} ${applyModifiers(handles.itemImageThumb, aspect)}`}
        style={
          shown
            ? { backgroundImage: `url(${JSON.stringify(shown)})` }
            : undefined
        }
        aria-hidden="true"
      />
      <div className={handles.itemImageBody}>
        <input
          type="text"
          inputMode="url"
          value={value}
          placeholder="https://… ou envie um arquivo"
          aria-label={label}
          onChange={(event) => onChange(event.target.value)}
        />
        <div className={handles.itemImageActions}>
          <ItemButton
            small
            icon={<UploadIcon />}
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
          >
            {uploading ? 'Enviando…' : own ? 'Trocar imagem' : 'Enviar imagem'}
          </ItemButton>
          {own && (
            <ItemButton small variant="ghost" onClick={() => onChange('')}>
              Remover
            </ItemButton>
          )}
        </div>
        {!own && fallback && (
          <span className={handles.itemImageHint}>
            Sem imagem própria: mostrando a arte da categoria.
          </span>
        )}
        {hint && <span className={handles.itemImageHint}>{hint}</span>}
        {error && (
          <span className={handles.itemImageError} role="alert">
            {error}
          </span>
        )}
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void upload(file);
          }}
        />
      </div>
    </div>
  );
};

export default ItemImageField;
