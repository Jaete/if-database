'use client';

import type { ReactNode } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import RaceTableHandles from './handles';
import '@/styles/components/raceTable.scss';

export interface IRaceTableRow {
  key: string;
  /** A primeira célula é o cabeçalho da linha (`<th scope="row">`). */
  cells: ReactNode[];
  /** Linha da sub-raça em exibição: fundo próprio e a etiqueta "Em exibição". */
  current?: boolean;
  /** Origem do campo numa comparação: herdado, modificado, exclusivo ou ausente. */
  tone?: 'inh' | 'mod' | 'excl' | 'none';
}

interface IProps {
  head: string[];
  rows: IRaceTableRow[];
  /** Colunas numéricas (alinhadas à direita, mono, em destaque). */
  num?: number[];
  /** Colunas com chips: ocupam a linha toda quando a tabela empilha. */
  chipCols?: number[];
  /** Colunas exclusivas de um tamanho de tela (as demais valem para os dois). */
  only?: ('desktop' | 'phone' | undefined)[];
  /** Larguras das colunas (`colgroup`). */
  widths?: (string | undefined)[];
  caption?: ReactNode;
  /** Nome acessível da tabela. */
  label?: string;
  /** Linha de total, depois do corpo. */
  foot?: ReactNode[];
  /** No celular vira um bloco por linha, sem rolagem lateral. */
  stack?: boolean;
}

/**
 * A tabela única das páginas de raça: habilidades, aptidões, quadro,
 * linhagens e opções. Cabeçalho próprio, só separadores horizontais e, no
 * celular, um bloco por linha; os papéis ARIA preservam a leitura de tabela
 * quando o `display` muda.
 */
const RaceTable = ({
  head,
  rows,
  num = [],
  chipCols = [],
  widths,
  only,
  caption,
  label,
  foot,
  stack = true,
}: IProps) => {
  const handles = useCssHandles(RaceTableHandles);
  const role = (r: string) => (stack ? r : undefined);
  const numClass = (i: number) =>
    num.includes(i) ? handles.raceTableNum : undefined;
  const onlyClass = (i: number) =>
    only?.[i] === 'desktop'
      ? handles.raceTableDesk
      : only?.[i] === 'phone'
        ? handles.raceTablePhone
        : '';
  const cellClass = (i: number) =>
    [
      numClass(i),
      chipCols.includes(i) ? handles.raceTableChipCell : '',
      onlyClass(i),
    ]
      .filter(Boolean)
      .join(' ') || undefined;

  return (
    <div
      className={`${handles.raceTableWrap}${
        stack ? ` ${applyModifiers(handles.raceTableWrap, 'stack')}` : ''
      }`}
    >
      <table
        className={handles.raceTable}
        role={role('table')}
        aria-label={label}
      >
        {caption && (
          <caption className={handles.raceTableCaption}>{caption}</caption>
        )}
        {widths && (
          <colgroup>
            {widths.map((w, i) => (
              <col key={i} style={w ? { width: w } : undefined} />
            ))}
          </colgroup>
        )}
        <thead role={role('rowgroup')}>
          <tr role={role('row')}>
            {head.map((h, i) => (
              <th
                key={`${i}-${h}`}
                scope="col"
                role={role('columnheader')}
                className={
                  [numClass(i), onlyClass(i)].filter(Boolean).join(' ') ||
                  undefined
                }
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role={role('rowgroup')}>
          {rows.map((row) => (
            <tr
              key={row.key}
              role={role('row')}
              className={`${handles.raceTableRow}${
                row.current
                  ? ` ${applyModifiers(handles.raceTableRow, 'cur')}`
                  : ''
              }${
                row.tone
                  ? ` ${applyModifiers(handles.raceTableRow, row.tone)}`
                  : ''
              }`}
            >
              {row.cells.map((cell, i) =>
                i === 0 ? (
                  <th
                    key={i}
                    scope="row"
                    role={role('rowheader')}
                    className={numClass(i)}
                  >
                    {cell}
                    {row.current && (
                      <span className={handles.raceTableCurTag}>
                        Em exibição
                      </span>
                    )}
                  </th>
                ) : (
                  <td
                    key={i}
                    role={role('cell')}
                    className={cellClass(i)}
                    data-label={head[i]}
                  >
                    {cell}
                  </td>
                )
              )}
            </tr>
          ))}
        </tbody>
        {foot && (
          <tfoot role={role('rowgroup')}>
            <tr role={role('row')}>
              {foot.map((cell, i) =>
                i === 0 ? (
                  <th key={i} scope="row" role={role('rowheader')}>
                    {cell}
                  </th>
                ) : (
                  <td
                    key={i}
                    role={role('cell')}
                    className={numClass(i)}
                    data-label={head[i]}
                  >
                    {cell}
                  </td>
                )
              )}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
};

export default RaceTable;
