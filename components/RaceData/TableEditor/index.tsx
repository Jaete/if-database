'use client';

import type { CSSProperties } from 'react';
import type { IRaceTraitTable } from '@/db/races/race.d';
import { useCssHandles } from '@/hooks/useCssHandles';
import { TrashIcon } from '../../Icons';
import RaceButton from '../../RaceButton';
import RaceFieldHandles from '../../RaceField/handles';
import RaceIconButton from '../../RaceIconButton';
import TableEditorHandles from './handles';

interface IProps {
  /** Sem tabela: só o botão que cria a primeira. */
  table: IRaceTraitTable | undefined;
  onChange: (table: IRaceTraitTable | undefined) => void;
  /** Para os rótulos de acessibilidade ("Tabela da opção 2"). */
  label?: string;
}

/**
 * Preenche as linhas curtas com células vazias, sem perder nenhuma. Uma
 * tabela gravada com linha torta aparece alinhada e o cabeçalho vazio é
 * pedido na validação.
 */
export function normalizeTable(table: IRaceTraitTable): IRaceTraitTable {
  const cols = Math.max(table.head.length, ...table.rows.map((r) => r.length));
  const pad = (cells: string[]) => [
    ...cells,
    ...Array<string>(cols - cells.length).fill(''),
  ];
  return { head: pad(table.head), rows: table.rows.map(pad) };
}

/** Mensagem de erro da tabela, ou `null` quando ela está íntegra. */
export function tableError(table: IRaceTraitTable | undefined, where: string) {
  if (!table) return null;
  if (table.head.length === 0) return `${where}: a tabela precisa de colunas.`;
  const blank = table.head.findIndex((h) => !h.trim());
  if (blank >= 0) {
    return `${where}: dê um título à coluna ${blank + 1} da tabela.`;
  }
  const crooked = table.rows.findIndex((r) => r.length !== table.head.length);
  if (crooked >= 0) {
    return `${where}: a linha ${crooked + 1} da tabela tem ${table.rows[crooked].length} colunas, o cabeçalho tem ${table.head.length}.`;
  }
  return null;
}

/** Cabeçalho e linhas de uma tabela de habilidade, com colunas e linhas ajustáveis. */
const TableEditor = ({ table, onChange, label = 'Tabela' }: IProps) => {
  const handles = useCssHandles(TableEditorHandles);
  const fld = useCssHandles(RaceFieldHandles);

  if (!table) {
    return (
      <RaceButton
        small
        onClick={() =>
          onChange({ head: ['Coluna 1', 'Coluna 2'], rows: [['', '']] })
        }
      >
        Adicionar tabela
      </RaceButton>
    );
  }

  const { head, rows } = normalizeTable(table);
  const emit = (next: IRaceTraitTable) => onChange(next);

  const setHead = (c: number, value: string) =>
    emit({ head: head.map((h, i) => (i === c ? value : h)), rows });
  const setCell = (r: number, c: number, value: string) =>
    emit({
      head,
      rows: rows.map((row, i) =>
        i === r ? row.map((cell, j) => (j === c ? value : cell)) : row
      ),
    });
  const addColumn = () =>
    emit({
      head: [...head, `Coluna ${head.length + 1}`],
      rows: rows.map((row) => [...row, '']),
    });
  const removeColumn = (c: number) =>
    emit({
      head: head.filter((_, i) => i !== c),
      rows: rows.map((row) => row.filter((_, i) => i !== c)),
    });
  const addRow = () => emit({ head, rows: [...rows, head.map(() => '')] });
  const removeRow = (r: number) =>
    emit({ head, rows: rows.filter((_, i) => i !== r) });

  return (
    <div className={handles.raceTblEd}>
      <div className={handles.raceTblScroll}>
        <div
          className={handles.raceTblGrid}
          style={{ '--race-tbl-cols': head.length } as CSSProperties}
        >
          {head.map((h, c) => (
            <input
              key={`h${c}`}
              className={fld.raceInp}
              aria-label={`${label}: título da coluna ${c + 1}`}
              value={h}
              onChange={(e) => setHead(c, e.target.value)}
            />
          ))}
          <span />
          {head.map((_, c) => (
            <span key={`x${c}`}>
              <RaceIconButton
                small
                danger
                off={head.length === 1}
                label={`${label}: remover coluna ${c + 1}`}
                icon={<TrashIcon />}
                onClick={() => head.length > 1 && removeColumn(c)}
              />
            </span>
          ))}
          <span />
          {rows.map((row, r) =>
            row
              .map((cell, c) => (
                <input
                  key={`c${r}-${c}`}
                  className={fld.raceInp}
                  aria-label={`${label}: linha ${r + 1}, ${head[c] || `coluna ${c + 1}`}`}
                  value={cell}
                  onChange={(e) => setCell(r, c, e.target.value)}
                />
              ))
              .concat(
                <span key={`d${r}`}>
                  <RaceIconButton
                    small
                    danger
                    label={`${label}: remover linha ${r + 1}`}
                    icon={<TrashIcon />}
                    onClick={() => removeRow(r)}
                  />
                </span>
              )
          )}
        </div>
      </div>
      <div className={handles.raceTblTools}>
        <RaceButton small onClick={addRow}>
          Adicionar linha
        </RaceButton>
        <RaceButton small onClick={addColumn}>
          Adicionar coluna
        </RaceButton>
        <RaceButton
          small
          variant="danger"
          icon={<TrashIcon />}
          onClick={() => onChange(undefined)}
        >
          Remover tabela
        </RaceButton>
      </div>
    </div>
  );
};

export default TableEditor;
