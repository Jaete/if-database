'use client';

import { useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { planMove } from '@/lib/itemBulk';
import type { ICatalog } from '@/lib/itemCatalog';
import { plural } from '@/lib/plural';
import { CloseIcon, MoveIcon, TrashIcon } from '../../Icons';
import ConfirmModal from '../../ConfirmModal';
import ItemButton from '../../ItemButton';
import { api } from '../api';
import ItemBulkBarHandles from './handles';

interface IProps {
  catalog: ICatalog;
  slugs: string[];
  onClear: () => void;
  onDone: (message: string) => void | Promise<void>;
}

/** Barra das ações em massa: mover os itens marcados ou excluí-los. */
const BulkBar = ({ catalog, slugs, onClear, onDone }: IProps) => {
  const handles = useCssHandles(ItemBulkBarHandles);
  const [targetId, setTargetId] = useState('');
  const [confirm, setConfirm] = useState<'move' | 'delete' | null>(null);
  const [busy, setBusy] = useState(false);

  const target = catalog.categories.find((c) => c._id === targetId) ?? null;
  const picked = catalog.items.filter((i) => slugs.includes(i.slug));
  const moving = picked.filter((i) => i.categoryId !== targetId);
  const newColumns = target
    ? planMove(
        new Map(catalog.categories.map((c) => [c._id, c])),
        moving,
        target
      ).newColumns.map((c) => c.label)
    : [];

  const run = async (body: Record<string, unknown>, fallback: string) => {
    setBusy(true);
    const res = await api<{
      moved?: number;
      deleted?: number;
      hidden?: number;
      newColumns?: string[];
    }>('POST', '/api/items/bulk', body);
    setBusy(false);
    setConfirm(null);
    if (!res.ok) {
      await onDone(res.error ?? fallback);
      return;
    }
    onClear();
    if (body.action === 'move') {
      const cols = res.data.newColumns ?? [];
      await onDone(
        `${plural(res.data.moved ?? 0, 'item movido', 'itens movidos')} para “${target?.name}”.` +
          (cols.length
            ? ` ${plural(cols.length, 'coluna criada', 'colunas criadas')}: ${cols.join(', ')}.`
            : '')
      );
    } else {
      const total = (res.data.deleted ?? 0) + (res.data.hidden ?? 0);
      await onDone(
        `${plural(total, 'item saiu', 'itens saíram')} do catálogo. As fichas que os têm mantêm a cópia.`
      );
    }
  };

  const moveMessage =
    `${plural(moving.length, 'item será movido', 'itens serão movidos')} para “${target?.name ?? ''}”.` +
    (newColumns.length
      ? ` O destino não tem ${newColumns.length === 1 ? 'a coluna' : 'as colunas'} ${newColumns.join(', ')}; ${newColumns.length === 1 ? 'ela será criada' : 'elas serão criadas'} automaticamente.`
      : '');

  return (
    <div className={handles.itemBulk} role="region" aria-label="Ações em massa">
      <span className={handles.itemBulkCount}>
        {plural(slugs.length, 'item selecionado', 'itens selecionados')}
      </span>
      <div className={handles.itemBulkActs}>
        <select
          className={handles.itemBulkSelect}
          aria-label="Categoria de destino"
          value={targetId}
          onChange={(e) => setTargetId(e.target.value)}
        >
          <option value="">Mover para…</option>
          {catalog.categories.map((c) => (
            <option key={c._id} value={c._id}>
              {c.name}
            </option>
          ))}
        </select>
        <ItemButton
          small
          icon={<MoveIcon />}
          disabled={!target || moving.length === 0 || busy}
          onClick={() => setConfirm('move')}
        >
          Mover
        </ItemButton>
        <ItemButton
          small
          variant="danger"
          icon={<TrashIcon />}
          disabled={busy}
          onClick={() => setConfirm('delete')}
        >
          Excluir
        </ItemButton>
        <ItemButton
          small
          variant="ghost"
          icon={<CloseIcon />}
          onClick={onClear}
        >
          Limpar seleção
        </ItemButton>
      </div>
      <ConfirmModal
        isOpen={confirm === 'move'}
        variant="primary"
        title="Mover itens?"
        message={moveMessage}
        confirmLabel="Mover"
        onConfirm={() =>
          void run(
            { action: 'move', slugs, categoryId: targetId },
            'Não foi possível mover.'
          )
        }
        onClose={() => setConfirm(null)}
      />
      <ConfirmModal
        isOpen={confirm === 'delete'}
        title={`Excluir ${plural(slugs.length, 'item', 'itens')}?`}
        message="Os itens criados pela staff são apagados; os do fórum saem do catálogo e a importação não os traz de volta. As fichas que os têm mantêm a cópia."
        confirmLabel="Excluir"
        onConfirm={() =>
          void run({ action: 'delete', slugs }, 'Não foi possível excluir.')
        }
        onClose={() => setConfirm(null)}
      />
    </div>
  );
};

export default BulkBar;
