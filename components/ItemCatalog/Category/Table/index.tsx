'use client';

import type { KeyboardEvent } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import {
  customColumnsOf,
  ownExtra,
  formatCell,
  hasEffect,
  isRoleHidden,
  statOf,
  type ICategoryView,
  type IItemView,
} from '@/lib/itemCatalog';
import type { ColumnRole } from '@/lib/itemColumns';
import { effectText } from '@/lib/itemFormat';
import { AlertIcon, PencilIcon, TrashIcon } from '../../../Icons';
import ItemIcon from '../../../ItemIcon';
import ItemIconButton from '../../../ItemButton/IconButton';
import ItemTier from '../../../ItemTier';
import CellValue from '../../CellValue';
import ItemTableHandles from './handles';

interface IProps {
  category: ICategoryView;
  items: IItemView[];
  // Todos os itens da categoria: decidem quais colunas existem.
  all: IItemView[];
  canEdit: boolean;
  selected: string | null;
  onOpen: (slug: string) => void;
  onEdit: (slug: string) => void;
  onDelete: (slug: string) => void;
}

const gil = (value: number | null) =>
  value === null ? '—' : value.toLocaleString('pt-BR');

/** Armas e armaduras em tabela, com as colunas da própria categoria. */
const Table = ({
  category,
  items,
  all,
  canEdit,
  selected,
  onOpen,
  onEdit,
  onDelete,
}: IProps) => {
  const handles = useCssHandles(ItemTableHandles);
  const extras = customColumnsOf(category).filter((c) => c.def.table);
  // Categoria do app com colunas próprias: o papel decide quais colunas
  // existem. As demais seguem pelos dados. Em qualquer uma, o olho do
  // construtor (`table: false`) esconde a coluna do papel.
  const own = !!category.isApp && category.hasStoredColumnDefs;
  const roleShown = (role: ColumnRole) =>
    category.columnDefs.some((d) => d.role === role && d.table);
  const hidden = (...roles: ColumnRole[]) => isRoleHidden(category, ...roles);
  const showTier = !hidden('tier') && (!own || roleShown('tier'));
  const showCost = !hidden('price') && (!own || roleShown('price'));
  const showAvailability =
    !hidden('availability') &&
    (own
      ? roleShown('availability')
      : all.some((i) => i.availability !== null));
  const showStat =
    !hidden('damage', 'ac') && (!own || roleShown('damage') || roleShown('ac'));
  const showEffect =
    !hidden('effects') && (own ? roleShown('effects') : all.some(hasEffect));
  const statLabel =
    all.map((i) => statOf(i)).find(Boolean)?.label ??
    (own
      ? roleShown('damage')
        ? 'Dano'
        : 'CA'
      : category.kind === 'weapon'
        ? 'Dano'
        : 'CA');

  const keyOpen = (event: KeyboardEvent, slug: string) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onOpen(slug);
    }
  };

  // `extra.<id>` also counts as curated when the whole `extra` is frozen (legacy).
  const curated = (item: IItemView, field: string) =>
    canEdit &&
    (item.curatedFields?.includes(field) ||
      (field.startsWith('extra.') && item.curatedFields?.includes('extra')));
  const curatedProps = (on: boolean | undefined) =>
    on
      ? {
          className: `${handles.itemMono} ${handles.itemCurated}`,
          title: 'Editado no app: a importação do fórum não o sobrescreve.',
        }
      : { className: handles.itemMono };

  return (
    <div className={handles.itemTableWrap}>
      <table className={handles.itemTable}>
        <thead>
          <tr>
            {showTier && <th scope="col">Tier</th>}
            <th scope="col">Item</th>
            {showCost && <th scope="col">Custo</th>}
            {showAvailability && <th scope="col">Dispon.</th>}
            {showStat && <th scope="col">{statLabel}</th>}
            {showEffect && <th scope="col">Efeito</th>}
            {extras.map((column) => (
              <th key={column.key} scope="col">
                {column.label}
              </th>
            ))}
            {canEdit && (
              <th scope="col">
                <span className={handles.itemRowActs}>Ações</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const stat = statOf(item);
            const statField = item.weapon ? 'weapon' : 'armor';
            const [first, ...rest] = item.effects;
            const flagged = canEdit && (item.warnings?.length ?? 0) > 0;
            return (
              <tr
                key={item.slug}
                className={handles.itemRow}
                tabIndex={0}
                aria-current={selected === item.slug ? 'true' : undefined}
                onClick={() => onOpen(item.slug)}
                onKeyDown={(e) => keyOpen(e, item.slug)}
              >
                {showTier && (
                  <td className={handles.itemCellTier}>
                    <ItemTier tier={item.tier} />
                  </td>
                )}
                <td className={handles.itemCellName}>
                  <span className={handles.itemName}>
                    <ItemIcon
                      icon={item.icon}
                      fallback={category.banner}
                      size="sm"
                    />
                    <b>{item.name}</b>
                    {flagged && (
                      <span
                        className={handles.itemFlag}
                        title={item.warnings?.map((w) => w.message).join('\n')}
                      >
                        <AlertIcon />
                        revisar
                      </span>
                    )}
                  </span>
                </td>
                {showCost && (
                  <td className={handles.itemCellCost}>
                    <span {...curatedProps(curated(item, 'price'))}>
                      {gil(item.price)}
                    </span>
                  </td>
                )}
                {showAvailability && (
                  <td className={handles.itemCellAvail}>
                    <span
                      className={`${handles.itemMono} ${handles.itemMuted}`}
                    >
                      {item.availability === null
                        ? '—'
                        : `${item.availability}%`}
                    </span>
                  </td>
                )}
                {showStat && (
                  <td className={handles.itemCellX} data-label={statLabel}>
                    {stat ? (
                      <span {...curatedProps(curated(item, statField))}>
                        {stat.value}
                      </span>
                    ) : (
                      <span className={handles.itemDash}>—</span>
                    )}
                  </td>
                )}
                {showEffect && (
                  <td
                    className={`${handles.itemCellX}${
                      first
                        ? ''
                        : ` ${applyModifiers(handles.itemCellX, 'empty')}`
                    }`}
                    data-label="Efeito"
                  >
                    {first ? (
                      <span className={handles.itemFxName}>
                        {effectText(first)}
                        {rest.length > 0 && ` +${rest.length}`}
                      </span>
                    ) : (
                      <span className={handles.itemDash}>—</span>
                    )}
                  </td>
                )}
                {extras.map((column) => {
                  const value = formatCell(
                    column.def,
                    ownExtra(item.extra, column.key)
                  );
                  return (
                    <td
                      key={column.key}
                      className={`${handles.itemCellX}${
                        value !== null
                          ? ''
                          : ` ${applyModifiers(handles.itemCellX, 'empty')}`
                      }`}
                      data-label={column.label}
                    >
                      {value !== null ? (
                        <CellValue
                          def={column.def}
                          value={ownExtra(item.extra, column.key)}
                          className={
                            curated(item, `extra.${column.key}`)
                              ? `${handles.itemMono} ${handles.itemCurated}`
                              : handles.itemMono
                          }
                        />
                      ) : (
                        <span className={handles.itemDash}>—</span>
                      )}
                    </td>
                  );
                })}
                {canEdit && (
                  <td
                    className={handles.itemCellAct}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <span className={handles.itemRowActs}>
                      <ItemIconButton
                        label={`Editar ${item.name}`}
                        onClick={() => onEdit(item.slug)}
                      >
                        <PencilIcon />
                      </ItemIconButton>
                      <ItemIconButton
                        danger
                        label={`Excluir ${item.name}`}
                        onClick={() => onDelete(item.slug)}
                      >
                        <TrashIcon />
                      </ItemIconButton>
                    </span>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

export default Table;
