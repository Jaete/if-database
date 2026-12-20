'use client';

import { useState } from 'react';
import { api } from '../ItemCatalog/api';
import type { IShopView } from '@/lib/itemCatalog';

interface IOptions {
  shops: IShopView[];
  onChanged: () => void | Promise<void>;
  onCreated?: (shop: IShopView) => void;
}

export function useShopManager({ shops, onChanged, onCreated }: IOptions) {
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [renamingKey, setRenamingKey] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renameSaving, setRenameSaving] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);

  const [deletingKey, setDeletingKey] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const customShops = shops.filter((s) => s.custom);

  const startRename = (shop: IShopView) => {
    setRenamingKey(shop.id);
    setRenameValue(shop.name);
    setRenameError(null);
  };

  const cancelRename = () => {
    setRenamingKey(null);
    setRenameValue('');
    setRenameError(null);
  };

  const saveRename = async () => {
    if (!renamingKey) return;
    setRenameSaving(true);
    setRenameError(null);
    const res = await api(
      'PUT',
      `/api/item-shops/${encodeURIComponent(renamingKey)}`,
      { name: renameValue }
    );
    setRenameSaving(false);
    if (!res.ok) {
      setRenameError(res.error);
      return;
    }
    setRenamingKey(null);
    await onChanged();
  };

  const startDelete = (key: string) => {
    setDeletingKey(key);
    setDeleteError(null);
  };

  const cancelDelete = () => {
    setDeletingKey(null);
    setDeleteError(null);
  };

  const confirmDelete = async () => {
    if (!deletingKey) return;
    setDeleteError(null);
    const res = await api(
      'DELETE',
      `/api/item-shops/${encodeURIComponent(deletingKey)}`
    );
    if (!res.ok) {
      setDeleteError(res.error);
      return;
    }
    setDeletingKey(null);
    await onChanged();
  };

  const submitCreate = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!newName.trim()) {
      setCreateError('Dê um nome à seção.');
      return;
    }
    setCreating(true);
    setCreateError(null);
    const res = await api<{ key: string; name: string; label: string }>(
      'POST',
      '/api/item-shops',
      { name: newName }
    );
    setCreating(false);
    if (!res.ok) {
      setCreateError(res.error);
      return;
    }
    setNewName('');
    const created: IShopView = {
      id: res.data.key,
      name: res.data.name,
      label: res.data.label,
      custom: true,
    };
    onCreated?.(created);
    await onChanged();
  };

  return {
    customShops,
    newName,
    setNewName,
    creating,
    createError,
    submitCreate,

    renamingKey,
    renameValue,
    setRenameValue,
    renameSaving,
    renameError,
    startRename,
    cancelRename,
    saveRename,

    deletingKey,
    deleteError,
    startDelete,
    cancelDelete,
    confirmDelete,
  };
}
