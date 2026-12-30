'use client';

import type { ReactNode } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { PortalEditorApi } from './usePortalEditor';
import { portalAnchorSuggestions } from './sections';
import { getIn, portalFieldId } from './paths';
import LinkField from '../LinkField';
import SymbolField from '../SymbolField';
import TextField from '../TextField';
import UploadImageField from '../UploadImageField';
import SectionFormHandles from './SectionForm/handles';

type Aspect = 'portrait' | 'landscape' | 'square' | 'wide';

const IMAGE_FORMATS = 'PNG, JPG ou WEBP, até 10 MB. O app converte e reduz.';
const IMAGE_SHAPES: Record<Aspect, string> = {
  portrait: 'Retrato 3:4.',
  landscape: 'Paisagem 16:9.',
  square: 'Quadrada 1:1.',
  wide: 'Paisagem larga 12:5.',
};

interface ITextOptions {
  multiline?: boolean;
  rows?: number;
  hint?: string;
  placeholder?: string;
}

/**
 * Field builders bound to the editor: each takes the content path and wires
 * value, change, error and DOM id, so a section reads as a list of fields.
 */
export const useSectionFields = (editor: PortalEditorApi) => {
  const handles = useCssHandles(SectionFormHandles);
  const content = editor.content!;
  const read = (path: string) => getIn(content, path);
  const str = (path: string) => (read(path) as string | undefined) ?? '';

  return {
    /** Spans the whole row of the grid. */
    full: (node: ReactNode) => (
      <div className={handles.portalEditorFull}>{node}</div>
    ),
    text: (
      path: string,
      label: string,
      max: number,
      options: ITextOptions = {}
    ) => (
      <TextField
        id={portalFieldId(path)}
        label={label}
        max={max}
        value={str(path)}
        onChange={(value) => editor.edit(path, value)}
        error={editor.errorOf(path)}
        {...options}
      />
    ),
    symbol: (
      path: string,
      label = 'Símbolo',
      options: { brands?: boolean } = {}
    ) => (
      <SymbolField
        brands={options.brands}
        id={portalFieldId(path)}
        label={label}
        value={str(path)}
        onChange={(value) => editor.edit(path, value)}
        error={editor.errorOf(path)}
      />
    ),
    link: (
      path: string,
      label: string,
      options: { nullable?: boolean } = {}
    ) => (
      <LinkField
        id={portalFieldId(path)}
        label={label}
        nullable={options.nullable}
        suggestions={portalAnchorSuggestions(content)}
        value={options.nullable ? (read(path) as string | null) : str(path)}
        onChange={(value) => editor.edit(path, value)}
        error={editor.errorOf(path)}
      />
    ),
    image: (path: string, label: string, aspect: Aspect) => (
      <UploadImageField
        id={portalFieldId(path)}
        label={label}
        aspect={aspect}
        hint={`${IMAGE_SHAPES[aspect]} ${IMAGE_FORMATS}`}
        value={str(path)}
        onChange={(value) => editor.edit(path, value)}
        error={editor.errorOf(path)}
      />
    ),
  };
};
