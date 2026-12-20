'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { plural } from '@/lib/plural';
import { shopOf, type IShopView } from '@/lib/itemCatalog';
import { COLUMN_ROLE_LABELS, COLUMN_TYPE_LABELS } from '@/lib/itemColumnLabels';
import type { ColumnType } from '@/lib/itemColumns';
import Pill from '../../Pill';
import { roleKind } from '../../flow';
import type { CsvCategoryReport } from '../../csvFlow';
import CsvColumnsHandles from './handles';

interface IProps {
  categories: CsvCategoryReport[];
  shops: IShopView[];
}

/** Revisar · Colunas (vários): como cada coluna da planilha cai na categoria. */
const Columns = ({ categories, shops }: IProps) => {
  const handles = useCssHandles(CsvColumnsHandles);
  return (
    <div className={handles.itemImpCols}>
      <p className={handles.itemImpColLead}>
        A coluna de categoria escolhe o destino de cada linha e não é gravada.
      </p>
      {categories.map((cat) => {
        const out = cat.columns.filter(
          (c) => c.status === 'unmapped' || c.status === 'empty'
        ).length;
        return (
          <article key={cat.key} className={handles.itemImpColCard}>
            <div className={handles.itemImpColHead}>
              <h4>{cat.name}</h4>
              <span className={handles.itemImpColSub}>
                {shopOf(cat.shop, shops).label} ·{' '}
                {plural(cat.items.length, 'item', 'itens')}
              </span>
              {cat.isNew && <Pill tone="ok">nova</Pill>}
              {out > 0 && <Pill tone="warn">{`${out} de fora`}</Pill>}
            </div>
            <table className={handles.itemCsvColTbl}>
              <thead>
                <tr>
                  <th scope="col">Coluna da planilha</th>
                  <th scope="col">Vai para</th>
                  <th scope="col">Papel</th>
                  <th scope="col">Preenchimento</th>
                </tr>
              </thead>
              <tbody>
                {cat.columns.map((c, i) => {
                  const off = c.status === 'unmapped' || c.status === 'empty';
                  const kind = roleKind(c.role);
                  const ratio = c.total
                    ? Math.round(((c.filled ?? 0) / c.total) * 100)
                    : 0;
                  return (
                    <tr
                      key={`${c.header}-${i}`}
                      data-off={off ? '' : undefined}
                    >
                      <td className={handles.itemCsvColSrc}>{c.header}</td>
                      <td>
                        {c.status === 'unmapped' ? (
                          <Pill tone="warn">fica de fora</Pill>
                        ) : c.status === 'empty' ? (
                          <Pill>vazia: não é criada</Pill>
                        ) : (
                          <>
                            <b>{c.label}</b>
                            {c.status === 'new' && (
                              <>
                                {' '}
                                <Pill tone="ok">nova</Pill>
                              </>
                            )}
                          </>
                        )}
                      </td>
                      <td data-l="Papel" className={handles.itemCsvColRole}>
                        {c.status === 'unmapped' ? (
                          <span className={handles.itemCsvColOff}>
                            a categoria não tem esta coluna
                          </span>
                        ) : off ? null : c.role === null ? (
                          'coluna própria'
                        ) : (
                          <>
                            {kind === 'sheet'
                              ? 'ligada à ficha: '
                              : 'campo do sistema: '}
                            <b>{COLUMN_ROLE_LABELS[c.role]}</b>
                          </>
                        )}
                        {c.type && c.status === 'new' && (
                          <>
                            {' '}
                            ·{' '}
                            {COLUMN_TYPE_LABELS[c.type as ColumnType] ?? c.type}
                          </>
                        )}
                      </td>
                      <td data-l="Preenchimento">
                        {c.total ? (
                          <span className={handles.itemImpColFill}>
                            {c.filled ?? 0}/{c.total}
                            <span
                              className={handles.itemImpBarMeter}
                              role="img"
                              aria-label={`${ratio}% preenchido`}
                            >
                              <i style={{ width: `${ratio}%` }} />
                            </span>
                          </span>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </article>
        );
      })}
    </div>
  );
};

export default Columns;
