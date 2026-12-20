'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { shopOf, type ICategoryView, type IShopView } from '@/lib/itemCatalog';
import Notice from '../../Notice';
import Pill from '../../Pill';
import {
  tableColumns,
  warningGroupsOf,
  type CsvReport,
  type ISingleRow,
} from '../../csvFlow';
import type { CsvBanner } from '../../useCsvImport';
import CsvOneHandles from './handles';

interface IProps {
  report: CsvReport;
  category: ICategoryView | null;
  shops: IShopView[];
  row: ISingleRow | null;
  banner: CsvBanner;
}

/** Revisar de um item: uma tela só, o item como vai ficar e o que fica de fora. */
const One = ({ report, category, shops, row, banner }: IProps) => {
  const handles = useCssHandles(CsvOneHandles);
  const cat = report.categories[0];
  const item = cat?.items[0];
  if (!cat || !item) return null;
  const columns = tableColumns(cat, category?.columnDefs ?? []);
  const exists = item.status !== 'created';
  const off = cat.columns.filter((c) => c.status === 'unmapped');
  const warnings = warningGroupsOf(report);
  const valueOf = (header: string) => {
    const at = row?.headers.indexOf(header) ?? -1;
    return at >= 0 ? (row?.row[at] ?? '') : '';
  };

  return (
    <div className={handles.itemCsvOne}>
      {banner === 'expired' && (
        <Notice tone="info" title="A prévia expirou e foi refeita">
          <p>
            Com o mesmo arquivo e as mesmas escolhas. Confira se algo mudou
            antes de continuar.
          </p>
        </Notice>
      )}
      {banner === 'changed' && (
        <Notice title="O catálogo mudou desde a prévia">
          <p>
            Alguém editou a categoria enquanto você revisava, então nada foi
            gravado. Esta já é a prévia nova: confira e aplique de novo.
          </p>
        </Notice>
      )}

      <div className={handles.itemImpBox}>
        <div className={handles.itemImpBoxHead}>
          <h4>
            {item.status === 'created'
              ? `Entra em ${cat.name}`
              : item.status === 'skipped'
                ? `Já existe em ${cat.name}`
                : item.status === 'unchanged'
                  ? `Sem mudança em ${cat.name}`
                  : `Muda em ${cat.name}`}
          </h4>
          <span>{shopOf(cat.shop, shops).label}</span>
        </div>
        <div className={handles.itemImpScroll}>
          {exists ? (
            <table className={handles.itemImpTable}>
              <tbody>
                <tr>
                  <td>
                    <Pill tone={item.status === 'updated' ? 'info' : undefined}>
                      {item.status === 'updated'
                        ? 'atualiza'
                        : item.status === 'skipped'
                          ? 'pulado'
                          : 'igual'}
                    </Pill>
                  </td>
                  <td>
                    <b>{item.name}</b>
                  </td>
                  <td className={handles.itemImpChanges}>
                    {item.changes.length === 0 && (
                      <span>
                        {item.status === 'skipped'
                          ? 'Já existe: fica como está.'
                          : 'Sem mudanças.'}
                      </span>
                    )}
                    {item.changes.map((c) => (
                      <div key={c.field} className={handles.itemImpChange}>
                        <span className={handles.itemImpChangeKey}>
                          {c.label}
                        </span>
                        <span>
                          <del>{c.before}</del>
                          <span aria-hidden="true"> → </span>
                          <span className={handles.itemImpSr}>para</span>
                          <ins>{c.after}</ins>
                        </span>
                      </div>
                    ))}
                  </td>
                </tr>
              </tbody>
            </table>
          ) : (
            <table className={handles.itemImpMatrix}>
              <thead>
                <tr>
                  <th scope="col" className={handles.itemImpMatrixName}>
                    Nome
                  </th>
                  {columns.map((c) => (
                    <th key={c.id} scope="col">
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className={handles.itemImpMatrixName}>{item.name}</td>
                  {columns.map((c) => (
                    <td key={c.id} className={handles.itemImpMatrixMono}>
                      {item.cells[c.id] || '—'}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          )}
        </div>
      </div>

      {off.length > 0 && (
        <div className={handles.itemImpBox}>
          <div className={handles.itemImpBoxHead}>
            <h4>Fica de fora</h4>
            <span>{cat.name} não tem estas colunas</span>
          </div>
          <ul className={handles.itemImpWarnList}>
            {off.map((c) => (
              <li key={c.header}>
                <b>{c.header}</b>
                <span>{valueOf(c.header)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {warnings.total > 0 && (
        <Notice title="Avisos">
          <ul>
            {[
              ...warnings.cells,
              ...warnings.rows,
              ...(warnings.sheet.length
                ? [{ group: '', entries: warnings.sheet }]
                : []),
            ].flatMap((b) =>
              b.entries.map((w, i) => (
                <li key={`${b.group}-${i}`}>{w.message}</li>
              ))
            )}
          </ul>
        </Notice>
      )}
    </div>
  );
};

export default One;
