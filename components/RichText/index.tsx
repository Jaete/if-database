'use client';

import type { ReactNode } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { parseRich, type IInline } from '@/lib/bbcodeText';
import RichTextHandles from './handles';
import '@/styles/components/richText.scss';

interface IProps {
  text: string;
  className?: string;
}

const inlineOf = (parts: IInline[]): ReactNode[] =>
  parts.map((part, i) => {
    let node: ReactNode = part.text;
    if (part.bold) node = <strong>{node}</strong>;
    if (part.italic) node = <em>{node}</em>;
    if (part.underline) node = <u>{node}</u>;
    return <span key={i}>{node}</span>;
  });

/** Descrição do fórum: parágrafos, listas com marcadores e negrito/itálico. */
const RichText = ({ text, className }: IProps) => {
  const handles = useCssHandles(RichTextHandles);
  return (
    <div className={`${handles.richText}${className ? ` ${className}` : ''}`}>
      {parseRich(text).map((block, i) => {
        if (block.type === 'p') {
          return (
            <p key={i} className={handles.richTextPara}>
              {inlineOf(block.inline)}
            </p>
          );
        }
        const Tag = block.ordered ? 'ol' : 'ul';
        return (
          <Tag
            key={i}
            className={`${handles.richTextList}${block.ordered ? ` ${applyModifiers(handles.richTextList, 'ordered')}` : ''}`}
          >
            {block.items.map((item, j) => (
              <li key={j}>{inlineOf(item)}</li>
            ))}
          </Tag>
        );
      })}
    </div>
  );
};

export default RichText;
