'use client';

import type { ReactNode } from 'react';
import type {
  IQuestionInline,
  IQuestionTable,
  QuestionBlock,
} from '@/lib/questionBody';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import QuestionBodyHandles from './handles';
import '@/styles/components/questionBody.scss';

interface IProps {
  body: QuestionBlock[];
  table?: IQuestionTable;
}

/** Corpo da dúvida: a árvore vira elementos React, nunca HTML cru. */
const QuestionBody = ({ body, table }: IProps) => {
  const handles = useCssHandles(QuestionBodyHandles);

  const renderInline = (inline: IQuestionInline[]): ReactNode =>
    inline.map((part, index) => {
      let node: ReactNode = part.text;
      if (part.bold) node = <b className={handles.questionBodyBold}>{node}</b>;
      if (part.italic) {
        node = <i className={handles.questionBodyItalic}>{node}</i>;
      }
      if (part.tag === 'rec') {
        node = <em className={handles.questionBodyRec}>{node}</em>;
      }
      return <span key={index}>{node}</span>;
    });

  return (
    <div className={handles.questionBody}>
      {body.map((block, index) => {
        if (block.type === 'heading') {
          return (
            <h5 key={index} className={handles.questionBodyHeading}>
              {block.text}
            </h5>
          );
        }
        if (block.type === 'text') {
          return (
            <p key={index} className={handles.questionBodyText}>
              {renderInline(block.inline)}
            </p>
          );
        }
        const listClass = `${handles.questionBodyList} ${applyModifiers(
          handles.questionBodyList,
          block.variant
        )}`;
        if (block.variant === 'pairs') {
          return (
            <ul key={index} className={listClass}>
              {block.items.map(([left, sep, right], itemIndex) => (
                <li key={itemIndex} className={handles.questionBodyItem}>
                  <span className={handles.questionBodyPairSide}>
                    {renderInline(left)}
                  </span>
                  <span className={handles.questionBodyPairSep}>
                    {renderInline(sep)}
                  </span>
                  <span className={handles.questionBodyPairSide}>
                    {renderInline(right)}
                  </span>
                </li>
              ))}
            </ul>
          );
        }
        return (
          <ul key={index} className={listClass}>
            {block.items.map((item, itemIndex) => (
              <li key={itemIndex} className={handles.questionBodyItem}>
                {renderInline(item)}
              </li>
            ))}
          </ul>
        );
      })}
      {table && (
        <>
          <div
            className={handles.questionTable}
            role="region"
            tabIndex={0}
            aria-label="Tabela da dúvida"
          >
            <table>
              <thead>
                <tr>
                  {table.head.map((cell, index) => (
                    <th key={index} scope="col">
                      {cell}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((row, rowIndex) => (
                  <tr key={rowIndex}>
                    {row.map((cell, cellIndex) => (
                      <td key={cellIndex}>{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {table.note && (
            <p className={handles.questionTableNote}>{table.note}</p>
          )}
        </>
      )}
    </div>
  );
};

export default QuestionBody;
