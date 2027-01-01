'use client';

import { Fragment, useContext, type ReactNode } from 'react';
import type { IFeatureTable } from '@/db/classes/class.d';
import {
  parse,
  parseInline,
  type IListBlock,
  type TBlock,
  type TLine,
} from '@/lib/gameText/parse';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { glossaryNodes } from '../GlossaryText';
import { TextLinkContext, type TTextLink } from './textLink';
import GameTextHandles from './handles';
import '@/styles/components/gameText.scss';

interface IProps {
  text?: string;
  /** Tables registered on the ability, placed by `[[tabela:N]]`. */
  tables?: IFeatureTable[];
  /** Blocks already parsed (an excerpt); `text` is then ignored. */
  blocks?: TBlock[];
  /**
   * Turns a run of plain text into nodes (links between abilities). `rest`
   * renders what is not turned into anything.
   */
  renderText?: (text: string, rest: (text: string) => ReactNode) => ReactNode;
  /** Staff are told about a marker that points at no table. */
  staff?: boolean;
  /** An extra handle of the owner. */
  className?: string;
}

/** Above this, columns do not fit side by side: each row becomes a card. */
const MAX_COLUMNS = 4;

/**
 * The text of classes, archetypes, abilities and spells, in the game text
 * format. Only React elements are built: HTML is never interpreted.
 */
const GameText = ({
  text,
  tables,
  blocks: given,
  renderText: ownRenderText,
  staff,
  className,
}: IProps) => {
  const handles = useCssHandles(GameTextHandles);
  const pageLink = useContext(TextLinkContext);
  const renderText: TTextLink | undefined = pageLink
    ? (text, rest) =>
        pageLink(text, (part) =>
          ownRenderText ? ownRenderText(part, rest) : rest(part)
        )
    : ownRenderText;
  const blocks = (given ?? parse(text ?? '', tables?.length ?? 0)).filter(
    (b) => b.type !== 'tableRef' || staff || !!tables?.[b.index]
  );
  if (!blocks.length) return null;

  // `seen` belongs to one block: each term is explained once in it.
  const inline = (
    line: TLine,
    seen?: Set<string>,
    linkify?: IProps['renderText']
  ) =>
    line.map((part, i) => {
      let node: ReactNode = part.text;
      if (part.href) {
        node = (
          <a
            className={handles.gtLink}
            href={part.href}
            target="_blank"
            rel="noopener noreferrer"
          >
            {part.text}
          </a>
        );
      } else if (part.code) {
        node = <code className={handles.gtCode}>{part.text}</code>;
      } else if (seen) {
        const explain = (text: string) => glossaryNodes(text, seen);
        node = linkify ? linkify(part.text, explain) : explain(part.text);
      } else if (linkify) {
        node = linkify(part.text, (text) => text);
      }
      if (part.italic) node = <em>{node}</em>;
      if (part.bold) node = <strong>{node}</strong>;
      return <Fragment key={i}>{node}</Fragment>;
    });

  const lines = (list: TLine[], linkify?: IProps['renderText']) => {
    const seen = new Set<string>();
    return list.map((line, i) => (
      <Fragment key={i}>
        {i > 0 && <br />}
        {inline(line, seen, linkify)}
      </Fragment>
    ));
  };

  const list = (block: IListBlock, key: number) => {
    const Tag = block.ordered ? 'ol' : 'ul';
    return (
      <Tag key={key} className={handles.gtList} start={block.start}>
        {block.items.map((item, i) => (
          <li
            key={i}
            value={item.value}
            className={item.checked === undefined ? undefined : handles.gtCheck}
          >
            {item.checked !== undefined && (
              <input
                type="checkbox"
                checked={item.checked}
                disabled
                readOnly
                aria-label={item.checked ? 'Marcado' : 'Não marcado'}
              />
            )}
            {lines(item.lines, renderText)}
            {item.sublists?.map(list)}
          </li>
        ))}
      </Tag>
    );
  };

  const table = (head: TLine[], rows: TLine[][], key: number) => {
    const labelled = head.some((cell) => cell.length > 0);
    const inHead = new Set<string>();
    return (
      <div key={key} className={handles.gtTableBox}>
        <table
          className={`${handles.gtTable}${
            head.length > MAX_COLUMNS
              ? ` ${applyModifiers(handles.gtTable, 'cards')}`
              : ''
          }`}
        >
          {labelled && (
            <thead>
              <tr>
                {head.map((cell, i) => (
                  <th key={i} scope="col">
                    {inline(cell, inHead)}
                  </th>
                ))}
              </tr>
            </thead>
          )}
          <tbody>
            {rows.map((row, i) => {
              const seen = new Set<string>();
              return (
                <tr key={i}>
                  {row.map((cell, c) => (
                    <td key={c}>
                      {labelled && head[c]?.length > 0 && (
                        <span className={handles.gtLabel}>
                          {inline(head[c])}
                        </span>
                      )}
                      <span className={handles.gtValue}>
                        {inline(cell, seen)}
                      </span>
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  const cells = (row: readonly string[]) =>
    row.map((value) =>
      String(value ?? '')
        .split('\n')
        .flatMap((line, i) =>
          i ? [{ text: ' ' }, ...parseInline(line)] : parseInline(line)
        )
    );

  const render = (block: TBlock, key: number) => {
    switch (block.type) {
      case 'p':
        return (
          <p key={key} className={handles.gtText}>
            {lines(block.lines, renderText)}
          </p>
        );
      case 'h2':
        return (
          <h4 key={key} className={handles.gtHeading}>
            {inline(block.inline)}
          </h4>
        );
      case 'h3':
        return (
          <h5 key={key} className={handles.gtSubheading}>
            {inline(block.inline)}
          </h5>
        );
      case 'list':
        return list(block, key);
      case 'table':
        return table(block.head, block.rows, key);
      case 'tableRef': {
        const found = tables?.[block.index];
        return found ? (
          table(cells(found.headers ?? []), (found.rows ?? []).map(cells), key)
        ) : (
          <p key={key} className={handles.gtMissing}>
            [[tabela:{block.index}]]: não há tabela cadastrada com este número.
            Só a staff vê este aviso.
          </p>
        );
      }
    }
  };

  return (
    <div className={className ? `${handles.gt} ${className}` : handles.gt}>
      {blocks.map(render)}
    </div>
  );
};

export default GameText;
