'use client';

import { useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { plural } from '@/lib/plural';
import { shopOf, type ICategoryView, type IShopView } from '@/lib/itemCatalog';
import { AlertIcon, ChevronRightIcon } from '../../../../Icons';
import ItemButton from '../../../../ItemButton';
import Pill, { type PillTone } from '../../Pill';
import {
  tableColumns,
  type CsvCategoryReport,
  type CsvItem,
} from '../../csvFlow';
import CsvItemsHandles from './handles';

interface IProps {
  categories: CsvCategoryReport[];
  // As categorias do catálogo (para os papéis das colunas).
  catalog: ICategoryView[];
  shops: IShopView[];
  showUnchanged: boolean;
  onShowUnchanged: (show: boolean) => void;
}

const STATUS: Record<CsvItem['status'], { label: string; tone?: PillTone }> = {
  created: { label: 'novo', tone: 'ok' },
  updated: { label: 'muda', tone: 'info' },
  unchanged: { label: 'igual' },
  skipped: { label: 'pulado', tone: 'acc' },
};

const PAGE = 6;
const OPEN_AT_FIRST = 3;

interface IGroupProps {
  category: CsvCategoryReport;
  catalog: ICategoryView[];
  shops: IShopView[];
  showUnchanged: boolean;
  open: boolean;
}

const Group = ({
  category,
  catalog,
  shops,
  showUnchanged,
  open,
}: IGroupProps) => {
  const handles = useCssHandles(CsvItemsHandles);
  const [all, setAll] = useState(false);
  const fresh = category.items.filter((i) => i.status === 'created');
  const rest = category.items.filter(
    (i) => i.status !== 'created' && (showUnchanged || i.status !== 'unchanged')
  );
  const defs = catalog.find((c) => c.key === category.key)?.columnDefs ?? [];
  const columns = tableColumns(category, defs);
  const shown = all ? fresh : fresh.slice(0, PAGE);
  const flagged = fresh.filter((i) => i.warnings.length > 0).length;

  const summary = [
    category.created && plural(category.created, 'novo', 'novos'),
    category.updated && plural(category.updated, 'atualizado', 'atualizados'),
    category.skipped && plural(category.skipped, 'pulado', 'pulados'),
    category.unchanged && plural(category.unchanged, 'igual', 'iguais'),
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <details className={handles.itemImpGroup} open={open}>
      <summary className={handles.itemImpGroupHead}>
        <ChevronRightIcon aria-hidden="true" />
        <h4 className={handles.itemImpGroupName}>{category.name}</h4>
        {category.isNew && <Pill tone="info">nova</Pill>}
        <span>
          {summary} · {shopOf(category.shop, shops).label}
        </span>
        {flagged > 0 && <Pill tone="warn">{flagged} com aviso</Pill>}
      </summary>
      <div className={handles.itemImpGroupBody}>
        {fresh.length > 0 && (
          <>
            {rest.length > 0 && (
              <p className={handles.itemImpSub}>
                Novos, nas colunas da categoria
              </p>
            )}
            <div className={handles.itemImpScroll}>
              <table className={handles.itemImpMatrix}>
                <thead>
                  <tr>
                    <th scope="col" className={handles.itemImpMatrixName}>
                      Nome
                    </th>
                    {columns.map((col) => (
                      <th key={col.id} scope="col">
                        {col.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {shown.map((item) => (
                    <tr key={`${item.line}-${item.key}`}>
                      <td className={handles.itemImpMatrixName}>
                        {item.name}
                        {item.warnings.length > 0 && (
                          <span className={handles.itemImpFlag}>
                            <AlertIcon aria-hidden="true" />
                            entra com aviso
                          </span>
                        )}
                      </td>
                      {columns.map((col) => (
                        <td key={col.id} className={handles.itemImpMatrixMono}>
                          {item.cells[col.id] || '—'}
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
                  {rest.map((item) => (
                    <tr key={`${item.line}-${item.key}`}>
                      <td>
                        <Pill tone={STATUS[item.status].tone}>
                          {STATUS[item.status].label}
                        </Pill>
                      </td>
                      <td className={handles.itemImpName}>{item.name}</td>
                      <td className={handles.itemImpChanges}>
                        {item.status === 'unchanged' && (
                          <span>Sem mudanças.</span>
                        )}
                        {item.status === 'skipped' && (
                          <span>Já existe: fica como está.</span>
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
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {fresh.length === 0 && rest.length === 0 && (
          <p className={handles.itemImpEmpty}>Nada a mostrar aqui.</p>
        )}
      </div>
    </details>
  );
};

/** Revisar · Itens (vários): por categoria, novos em tabela e o resto como diff. */
const Items = ({
  categories,
  catalog,
  shops,
  showUnchanged,
  onShowUnchanged,
}: IProps) => {
  const handles = useCssHandles(CsvItemsHandles);
  const unchanged = categories.reduce((n, c) => n + c.unchanged, 0);
  return (
    <div className={handles.itemImpItems}>
      <div className={handles.itemImpBar}>
        <span>{plural(categories.length, 'categoria', 'categorias')}</span>
        <label className={handles.itemImpCheck}>
          <input
            type="checkbox"
            checked={showUnchanged}
            onChange={(e) => onShowUnchanged(e.target.checked)}
          />
          Mostrar iguais ({unchanged})
        </label>
      </div>
      {categories.map((category, i) => (
        <Group
          // O filtro entra na chave: ao trocar, os grupos reabrem do zero.
          key={`${category.key}-${showUnchanged}`}
          category={category}
          catalog={catalog}
          shops={shops}
          showUnchanged={showUnchanged}
          open={i < OPEN_AT_FIRST}
        />
      ))}
    </div>
  );
};

export default Items;
