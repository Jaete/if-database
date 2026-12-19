'use client';

import { useEffect, useRef, useState } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import {
  COLUMN_ROLE_LABELS,
  COLUMN_ROLE_WHY,
  COLUMN_TYPE_LABELS,
  roleDefaultType,
} from '@/lib/itemColumnLabels';
import {
  BUILDER_ROLES,
  COLUMN_TYPES,
  MAX_COLUMNS,
  MAX_LABEL,
  type ColumnRole,
  type ColumnType,
  type IColumnDef,
} from '@/lib/itemColumns';
import {
  canAddColumn,
  freeRoles,
  isColumnRemovable,
  moveColumn,
} from '@/lib/itemColumnsEdit';
import {
  AlertIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  EyeIcon,
  EyeOffIcon,
  GripIcon,
  LockIcon,
  PlusIcon,
  TrashIcon,
} from '../../../Icons';
import ItemButton from '../../../ItemButton';
import ItemIconButton from '../../../ItemButton/IconButton';
import ColumnDetail from './Detail';
import ItemColumnListHandles from './handles';
import '@/styles/components/itemColumns.scss';

interface IProps {
  defs: IColumnDef[];
  // Erro de cada coluna, pelo id.
  errors: Record<string, string>;
  // Ids que a categoria já tinha ao abrir o editor: só os novos saem livres.
  savedIds: ReadonlySet<string>;
  // Quantos itens têm valor em cada coluna (pelo id).
  withData: Record<string, number>;
  onChange: (defs: IColumnDef[]) => void;
  onAdd: () => void;
  onAddRole: (role: ColumnRole) => void;
  // Passam pela confirmação de perda de dados, quando há.
  onRequestRemove: (id: string) => void;
  onRequestType: (id: string, type: ColumnType) => void;
}

/**
 * A lista de colunas do construtor: reordenável por arrasto (alça) e pelas
 * setas ↑ ↓ (teclado e celular), uma linha compacta por coluna e a parte
 * aberta com as opções. Coluna ligada a papel não muda de tipo e, depois de
 * salva, não se remove (só se esconde); antes de salvar, sai como as outras.
 */
const ColumnList = ({
  defs,
  errors,
  savedIds,
  withData,
  onChange,
  onAdd,
  onAddRole,
  onRequestRemove,
  onRequestType,
}: IProps) => {
  const handles = useCssHandles(ItemColumnListHandles);
  const [open, setOpen] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  // Depois de mover pelo teclado, o foco volta ao botão que moveu.
  const refocus = useRef<{ id: string; kind: string } | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const full = !canAddColumn(defs);
  const roles = freeRoles(defs, BUILDER_ROLES);

  useEffect(() => {
    const target = refocus.current;
    if (!target) return;
    refocus.current = null;
    listRef.current
      ?.querySelector<HTMLElement>(
        `[data-col="${target.id}"] [data-move="${target.kind}"]`
      )
      ?.focus();
  });

  const update = (id: string, next: IColumnDef) =>
    onChange(defs.map((d) => (d.id === id ? next : d)));
  const move = (id: string, dir: -1 | 1, kind: string) => {
    const from = defs.findIndex((d) => d.id === id);
    refocus.current = { id, kind };
    onChange(moveColumn(defs, from, from + dir));
  };
  const endDrag = () => {
    setDragId(null);
    setOverId(null);
  };

  return (
    <div className={handles.itemCols}>
      <p className={handles.itemColHint}>
        <span className={handles.itemColHintGrip}>
          Arraste pela alça ou use as setas ↑ ↓ para mudar a ordem da tabela.
        </span>
        <span className={handles.itemColHintNoGrip}>
          Use as setas ↑ ↓ para mudar a ordem da tabela.
        </span>
      </p>
      <div className={handles.itemColHead}>
        <span
          className={`${handles.itemColCount}${
            full ? ` ${applyModifiers(handles.itemColCount, 'full')}` : ''
          }`}
          aria-live="polite"
        >
          {defs.length} de {MAX_COLUMNS} colunas
        </span>
      </div>
      {full && (
        <p className={handles.itemColNote} role="status">
          <AlertIcon />
          Limite de {MAX_COLUMNS} colunas atingido. Remova uma coluna
          personalizada para adicionar outra.
        </p>
      )}
      <ul className={handles.itemColList} ref={listRef}>
        {defs.map((def, i) => {
          // Papel fixa o tipo; só o que já foi salvo fica travado de vez.
          const hasRole = def.role !== null;
          const locked = hasRole && !isColumnRemovable(def, savedIds);
          const isName = def.role === 'name';
          const isOpen = open === def.id;
          const error = errors[def.id];
          const label = def.label || 'coluna sem rótulo';
          const detailId = `item-col-det-${def.id}`;
          const count = withData[def.id] ?? 0;
          return (
            <li
              key={def.id}
              data-col={def.id}
              className={[
                handles.itemCol,
                locked ? applyModifiers(handles.itemCol, 'locked') : '',
                error ? applyModifiers(handles.itemCol, 'bad') : '',
                dragId === def.id
                  ? applyModifiers(handles.itemCol, 'drag')
                  : '',
                overId === def.id && dragId !== def.id
                  ? applyModifiers(handles.itemCol, 'over')
                  : '',
              ]
                .filter(Boolean)
                .join(' ')}
              onDragOver={(e) => {
                if (!dragId) return;
                e.preventDefault();
                setOverId(def.id);
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (!dragId || dragId === def.id) return endDrag();
                onChange(
                  moveColumn(
                    defs,
                    defs.findIndex((d) => d.id === dragId),
                    i
                  )
                );
                endDrag();
              }}
            >
              <div className={handles.itemColRow}>
                <span
                  className={handles.itemColGrip}
                  title="Arraste para reordenar"
                  draggable
                  aria-hidden="true"
                  onDragStart={(e) => {
                    setDragId(def.id);
                    e.dataTransfer.effectAllowed = 'move';
                    const row = e.currentTarget.closest('li');
                    if (row) e.dataTransfer.setDragImage(row, 16, 16);
                  }}
                  onDragEnd={endDrag}
                >
                  <GripIcon />
                </span>
                <span className={handles.itemColMove}>
                  <ItemIconButton
                    label={`Mover ${label} para cima`}
                    data-move="up"
                    disabled={i === 0}
                    onClick={() => move(def.id, -1, 'up')}
                  >
                    <ChevronUpIcon />
                  </ItemIconButton>
                  <ItemIconButton
                    label={`Mover ${label} para baixo`}
                    data-move="down"
                    disabled={i === defs.length - 1}
                    onClick={() => move(def.id, 1, 'down')}
                  >
                    <ChevronDownIcon />
                  </ItemIconButton>
                </span>
                <span className={handles.itemColLabel}>
                  <input
                    value={def.label}
                    maxLength={MAX_LABEL}
                    placeholder="Rótulo"
                    aria-label={`Rótulo da coluna ${i + 1}`}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? `${detailId}-err` : undefined}
                    onChange={(e) =>
                      update(def.id, { ...def, label: e.target.value })
                    }
                  />
                </span>
                <span className={handles.itemColType}>
                  {hasRole ? (
                    <span
                      className={handles.itemColTyper}
                      title="Definido pelo papel"
                    >
                      <LockIcon />
                      {COLUMN_TYPE_LABELS[def.type]}
                    </span>
                  ) : (
                    <select
                      value={def.type}
                      aria-label={`Tipo da coluna ${label}`}
                      data-type
                      onChange={(e) =>
                        onRequestType(def.id, e.target.value as ColumnType)
                      }
                    >
                      {COLUMN_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {COLUMN_TYPE_LABELS[t]}
                        </option>
                      ))}
                    </select>
                  )}
                </span>
                <span
                  className={`${handles.itemColRole}${
                    hasRole
                      ? ''
                      : ` ${applyModifiers(handles.itemColRole, 'none')}`
                  }`}
                  title={def.role ? COLUMN_ROLE_WHY[def.role] : undefined}
                >
                  {def.role ? (
                    <>
                      {locked && <LockIcon />}
                      Papel: {COLUMN_ROLE_LABELS[def.role]}
                    </>
                  ) : (
                    <>
                      Personalizada
                      {count > 0 && ` · ${count} com valor`}
                    </>
                  )}
                </span>
                <span className={handles.itemColTog}>
                  <ItemIconButton
                    label={
                      isName
                        ? 'O nome sempre aparece na tabela.'
                        : def.table
                          ? `Esconder ${label} da tabela`
                          : `Mostrar ${label} na tabela`
                    }
                    disabled={isName}
                    aria-pressed={isName ? undefined : !def.table}
                    onClick={() =>
                      update(def.id, { ...def, table: !def.table })
                    }
                  >
                    {def.table || isName ? <EyeIcon /> : <EyeOffIcon />}
                  </ItemIconButton>
                  <ItemIconButton
                    label={`Opções de ${label}`}
                    aria-expanded={isOpen}
                    aria-controls={detailId}
                    onClick={() => setOpen(isOpen ? null : def.id)}
                  >
                    {isOpen ? <ChevronUpIcon /> : <ChevronDownIcon />}
                  </ItemIconButton>
                </span>
                <span className={handles.itemColDel}>
                  {locked ? (
                    <ItemIconButton
                      label={
                        isName
                          ? 'O nome é obrigatório: a coluna não pode ser removida.'
                          : `${label} não pode ser removida: ligada a um campo do sistema, só pode ser escondida`
                      }
                      disabled
                    >
                      <LockIcon />
                    </ItemIconButton>
                  ) : (
                    <ItemIconButton
                      danger
                      data-remove
                      label={`Remover coluna ${label}`}
                      onClick={() => onRequestRemove(def.id)}
                    >
                      <TrashIcon />
                    </ItemIconButton>
                  )}
                </span>
                {error && (
                  <span
                    className={handles.itemColErr}
                    id={`${detailId}-err`}
                    role="alert"
                  >
                    <AlertIcon />
                    {error}
                  </span>
                )}
              </div>
              {isOpen && (
                <ColumnDetail
                  id={detailId}
                  def={def}
                  onChange={(next) => update(def.id, next)}
                />
              )}
            </li>
          );
        })}
      </ul>
      <div className={handles.itemColAdd}>
        <ItemButton icon={<PlusIcon />} disabled={full} onClick={onAdd}>
          Adicionar coluna
        </ItemButton>
        <select
          aria-label="Ligar a um campo do sistema"
          value=""
          disabled={full || roles.length === 0}
          onChange={(e) => {
            if (e.target.value) onAddRole(e.target.value as ColumnRole);
          }}
        >
          <option value="">Ligar a um campo do sistema…</option>
          {roles.map((role) => (
            <option key={role} value={role}>
              {COLUMN_ROLE_LABELS[role]} (
              {COLUMN_TYPE_LABELS[roleDefaultType(role)]})
            </option>
          ))}
        </select>
      </div>
    </div>
  );
};

export default ColumnList;
