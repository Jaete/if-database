'use client';

import type { ReactNode } from 'react';
import type { IFeatureTable } from '@/db/classes/class.d';
import { withLooseTables } from '@/lib/classKitEdits/tables';
import { useCssHandles } from '@/hooks/useCssHandles';
import DescriptionHandles from './handles';
import '@/styles/components/classDescription.scss';

interface IProps {
  text?: string;
  tables?: IFeatureTable[];
  /** Turns a line of text into nodes (links between abilities). */
  renderText?: (text: string) => ReactNode;
}

/**
 * Convenção de escrita das descrições.
 *
 * Linhas iniciadas por "-" viram uma lista; linhas seguidas formam a mesma
 * lista. É a notação que as pessoas já usam ao escrever, e que antes saía como
 * texto corrido com traços soltos no meio.
 *
 * As tabelas entram por um marcador `[[tabela:N]]` deixado pelo parser na
 * posição original — há descrições com texto antes e depois da tabela, e
 * empurrá-la para o fim mudaria o sentido. Tabela sem marcador vai para o fim.
 */

// "-" abre um item; cada traço a mais desce um nível ("--" é sub-item de "-").
// "*" e "•" valem como um traço, porque é o que as pessoas já digitam.
const LIST_ITEM = /^(-{1,4}|[*•])\s+(.*)$/;

interface IListNode {
  text: string;
  children: IListNode[];
}

/**
 * Monta a árvore da lista a partir da profundidade de cada linha.
 *
 * Um item mais fundo que o anterior vira filho dele; um item mais raso fecha
 * os níveis abertos até encontrar o pai certo. Uma linha "--" sem nenhum "-"
 * antes não é erro: ela simplesmente nasce na raiz.
 */
function buildList(items: { depth: number; text: string }[]): IListNode[] {
  const roots: IListNode[] = [];
  const open: { depth: number; node: IListNode }[] = [];

  for (const item of items) {
    const node: IListNode = { text: item.text, children: [] };
    while (open.length > 0 && open[open.length - 1].depth >= item.depth) {
      open.pop();
    }
    if (open.length === 0) roots.push(node);
    else open[open.length - 1].node.children.push(node);
    open.push({ depth: item.depth, node });
  }

  return roots;
}

const ClassDescription = ({ text, tables, renderText }: IProps) => {
  const handles = useCssHandles(DescriptionHandles);
  const full = withLooseTables(text ?? '', tables?.length ?? 0);
  if (!full) return null;

  const renderList = (nodes: IListNode[], key: string): ReactNode => (
    <ul key={key} className={handles.clsDescBullets}>
      {nodes.map((node, i) => (
        <li key={i}>
          {renderText ? renderText(node.text) : node.text}
          {node.children.length > 0 && renderList(node.children, `${key}-${i}`)}
        </li>
      ))}
    </ul>
  );

  const renderParagraphs = (chunk: string) => {
    const out: ReactNode[] = [];
    let items: { depth: number; text: string }[] = [];

    const flushList = () => {
      if (items.length === 0) return;
      out.push(renderList(buildList(items), `l${out.length}`));
      items = [];
    };

    for (const line of chunk.split('\n')) {
      const item = LIST_ITEM.exec(line.trim());
      if (item) {
        const marker = item[1];
        items.push({
          depth: marker.startsWith('-') ? marker.length : 1,
          text: item[2].trim(),
        });
        continue;
      }
      flushList();
      if (line.trim()) {
        out.push(
          <p key={`p${out.length}`} className={handles.clsDescText}>
            {renderText ? renderText(line.trim()) : line.trim()}
          </p>
        );
      }
    }
    flushList();
    return out;
  };

  const parts = full.split(/\[\[tabela:(\d+)\]\]/g);

  return (
    <>
      {parts.map((part, i) => {
        // Os índices ímpares são os números capturados pelo grupo da regex.
        if (i % 2 === 1) {
          const table = tables?.[Number(part)];
          if (!table) return null;
          const head = table.headers ?? [];
          // Too many columns to read side by side: one fold per row.
          if (head.length > 4) {
            return (
              <div key={`t${i}`} className={handles.clsDescWide}>
                {table.rows.map((row, j) => (
                  <details key={j}>
                    <summary>{row[0]}</summary>
                    <dl>
                      {head.slice(1).map((label, c) => (
                        <div key={c}>
                          <dt>{label}</dt>
                          <dd>{row[c + 1]}</dd>
                        </div>
                      ))}
                    </dl>
                  </details>
                ))}
              </div>
            );
          }
          return (
            <table key={`t${i}`} className={handles.clsDescTable}>
              {table.headers && (
                <thead>
                  <tr>
                    {table.headers.map((header, j) => (
                      <th key={j}>{header}</th>
                    ))}
                  </tr>
                </thead>
              )}
              <tbody>
                {table.rows.map((row, j) => (
                  <tr key={j}>
                    {row.map((cell, c) => (
                      <td key={c}>{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          );
        }
        return <div key={i}>{renderParagraphs(part)}</div>;
      })}
    </>
  );
};

export default ClassDescription;
