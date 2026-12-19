'use client';

import { useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { plural } from '@/lib/plural';
import { AlertIcon, ChevronRightIcon } from '../../../Icons';
import ItemButton from '../../../ItemButton';
import Pill, { type PillTone } from '../Pill';
import type { ICategoryColumnsReport } from '@/lib/itemImportColumns';
import type { IImportRow } from '../flow';
import type { IImportGroup, ImportFilter } from '../useImportModal';
import ItemImportItemsHandles from './handles';

interface IProps {
  groups: IImportGroup[];
  filter: ImportFilter;
  showUnchanged: boolean;
  unchangedCount: number;
  // Nomes de item com aviso: o item novo entra marcado.
  withWarning: Set<string>;
  // Colunas planejadas por categoria (formato novo): a tabela de novos as usa.
  columns: ICategoryColumnsReport[];
  onShowUnchanged: (show: boolean) => void;
  onClearFilter: () => void;
}

const STATUS: Record<IImportRow['status'], { label: string; tone?: PillTone }> =
  {
    created: { label: 'novo', tone: 'ok' },
    updated: { label: 'muda', tone: 'info' },
    protected: { label: 'protegido', tone: 'acc' },
    offShop: { label: 'saiu da loja', tone: 'err' },
    unchanged: { label: 'igual' },
  };

// Novos aparecem como linhas de uma tabela; o resto, como diff.
const PAGE = 6;
const OPEN_AT_FIRST = 3;

interface IGroupProps {
  group: IImportGroup;
  open: boolean;
  withWarning: Set<string>;
  columns: ICategoryColumnsReport[];
}

// Chave do aviso de um item: a categoria e o nome (nomes repetem entre lojas).
const warnKey = (row: IImportRow) => `${row.group}:${row.name}`;

const Group = ({ group, open, withWarning, columns: plans }: IGroupProps) => {
  const handles = useCssHandles(ItemImportItemsHandles);
  const [all, setAll] = useState(false);
  const fresh = group.rows.filter((r) => r.status === 'created');
  const rest = group.rows.filter((r) => r.status !== 'created');

  // Colunas da tabela de novos. Categoria do formato novo: as colunas reais
  // dela, na ordem do plano. Formato antigo: a união dos campos fixos.
  const plan = plans.find((p) => p.key === fresh[0]?.categoryKey);
  const columns: { field: string; label: string }[] = [];
  if (plan && fresh.every((r) => r.cells)) {
    // O nome já é a primeira coluna; a imagem vira o ícone, não uma célula.
    for (const c of plan.columns) {
      if (c.role === 'name' || c.role === 'image') continue;
      columns.push({ field: c.id, label: c.label });
    }
  } else {
    for (const row of fresh) {
      for (const c of row.changes) {
        if (c.field === 'name' || c.field === 'categoryName') continue;
        if (!columns.some((col) => col.field === c.field)) {
          columns.push({ field: c.field, label: c.label });
        }
      }
    }
  }
  const cellOf = (row: IImportRow, field: string) =>
    row.cells
      ? (row.cells[field] ?? '—')
      : (row.changes.find((c) => c.field === field)?.after ?? '—');
  const shown = all ? fresh : fresh.slice(0, PAGE);

  const count = (status: IImportRow['status']) =>
    group.rows.filter((r) => r.status === status).length;
  const summary = [
    count('created') && plural(count('created'), 'novo', 'novos'),
    count('updated') && plural(count('updated'), 'alterado', 'alterados'),
    count('protected') && plural(count('protected'), 'protegido', 'protegidos'),
    count('offShop') &&
      `${count('offShop')} ${count('offShop') === 1 ? 'saiu' : 'saíram'} da loja`,
    count('unchanged') && plural(count('unchanged'), 'igual', 'iguais'),
  ]
    .filter(Boolean)
    .join(' · ');
  const flagged = fresh.filter((r) => withWarning.has(warnKey(r))).length;

  return (
    <details className={handles.itemImpGroup} open={open}>
      <summary className={handles.itemImpGroupHead}>
        <ChevronRightIcon aria-hidden="true" />
        <h4 className={handles.itemImpGroupName}>{group.label}</h4>
        <span>{summary}</span>
        {flagged > 0 && (
          <Pill tone="warn">{plural(flagged, 'com aviso', 'com aviso')}</Pill>
        )}
      </summary>
      <div className={handles.itemImpGroupBody}>
        {fresh.length > 0 && (
          <>
            {rest.length > 0 && <p className={handles.itemImpSub}>Novos</p>}
            <div className={handles.itemImpScroll}>
              <table className={handles.itemImpMatrix}>
                <thead>
                  <tr>
                    <th scope="col" className={handles.itemImpMatrixName}>
                      Nome
                    </th>
                    {columns.map((col) => (
                      <th key={col.field} scope="col">
                        {col.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {shown.map((row) => (
                    <tr key={row.key}>
                      <td className={handles.itemImpMatrixName}>
                        {row.name}
                        {withWarning.has(warnKey(row)) && (
                          <span className={handles.itemImpFlag}>
                            <AlertIcon aria-hidden="true" />
                            entra com aviso
                          </span>
                        )}
                      </td>
                      {columns.map((col) => (
                        <td
                          key={col.field}
                          className={handles.itemImpMatrixMono}
                        >
                          {cellOf(row, col.field)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {fresh.length > PAGE && (
              <div className={handles.itemImpMore}>
                <ItemButton variant="ghost" small onClick={() => setAll(!all)}>
                  {all
                    ? 'Mostrar menos'
                    : `Mostrar mais ${fresh.length - PAGE}`}
                </ItemButton>
              </div>
            )}
          </>
        )}
        {rest.length > 0 && (
          <>
            {fresh.length > 0 && <p className={handles.itemImpSub}>Outros</p>}
            <div className={handles.itemImpScroll}>
              <table className={handles.itemImpTable}>
                <thead>
                  <tr>
                    <th scope="col">Situação</th>
                    <th scope="col">Nome</th>
                    <th scope="col">Mudanças</th>
                  </tr>
                </thead>
                <tbody>
                  {rest.map((row) => (
                    <tr key={`${row.entity}-${row.key}`}>
                      <td>
                        <Pill tone={STATUS[row.status].tone}>
                          {STATUS[row.status].label}
                        </Pill>
                      </td>
                      <td className={handles.itemImpName}>{row.name}</td>
                      <td className={handles.itemImpChanges}>
                        {row.status === 'unchanged' && (
                          <span>Sem mudanças.</span>
                        )}
                        {row.status === 'offShop' && (
                          <span>
                            Não está mais no fórum. Sai do catálogo; as fichas
                            mantêm a cópia.
                          </span>
                        )}
                        {row.changes.map((c) => (
                          <div key={c.field} className={handles.itemImpChange}>
                            <span className={handles.itemImpChangeKey}>
                              {c.label}
                            </span>
                            <span>
                              {c.protected ? (
                                <>
                                  <Pill tone="acc">protegido</Pill>
                                  <span className={handles.itemImpKeep}>
                                    Editado no app: mantém <b>{c.before}</b>. O
                                    fórum diz <b>{c.after}</b>.
                                  </span>
                                </>
                              ) : (
                                <>
                                  <del>{c.before}</del>
                                  <span aria-hidden="true"> → </span>
                                  <span className={handles.itemImpSr}>
                                    para
                                  </span>
                                  <ins>{c.after}</ins>
                                </>
                              )}
                            </span>
                          </div>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </details>
  );
};

/** Revisar · Itens: por categoria, novos em tabela e o resto como diff. */
const Items = ({
  groups,
  filter,
  showUnchanged,
  unchangedCount,
  withWarning,
  columns,
  onShowUnchanged,
  onClearFilter,
}: IProps) => {
  const handles = useCssHandles(ItemImportItemsHandles);
  return (
    <div className={handles.itemImpItems}>
      <div className={handles.itemImpBar}>
        <span>{plural(groups.length, 'categoria', 'categorias')}</span>
        {filter === 'all' ? (
          <label className={handles.itemImpCheck}>
            <input
              type="checkbox"
              checked={showUnchanged}
              onChange={(e) => onShowUnchanged(e.target.checked)}
            />
            Mostrar inalterados ({unchangedCount})
          </label>
        ) : (
          <button
            type="button"
            className={handles.itemImpLink}
            onClick={onClearFilter}
          >
            Ver tudo
          </button>
        )}
      </div>
      {groups.length === 0 && (
        <p className={handles.itemImpEmpty}>Nada nesta situação.</p>
      )}
      {groups.map((group, i) => (
        // O filtro entra na chave: ao trocar, os grupos reabrem do zero.
        <Group
          key={`${filter}-${showUnchanged}-${group.label}`}
          group={group}
          open={filter !== 'all' || i < OPEN_AT_FIRST}
          withWarning={withWarning}
          columns={columns}
        />
      ))}
    </div>
  );
};

export default Items;
