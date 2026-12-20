'use client';

import { useState } from 'react';
import type { ItemSlot } from '@/db/items/item.d';
import type { ItemKind } from '@/services/itemTopic.service';
import {
  EQUIPPABLE_KINDS,
  categorySupport,
  ownExtra,
  type ICatalog,
  type ICategoryView,
  shopIdOf,
} from '@/lib/itemCatalog';
import {
  columnChangeImpact,
  defaultNewCategoryDefs,
  type ColumnRole,
  type ColumnType,
  type IColumnChangeImpact,
  type IColumnDef,
} from '@/lib/itemColumns';
import {
  addColumn,
  addRoleColumn,
  finalizeIds,
  isColumnRemovable,
  mapServerColumnErrors,
  setColumnType,
  validateDefs,
} from '@/lib/itemColumnsEdit';
import { api, categoryUrl } from '../api';
import type { CategoryDialog } from '../CategoryConfirm';

interface IOptions {
  // `null`: categoria nova.
  category: ICategoryView | null;
  catalog: ICatalog;
  // Loja já escolhida pelo atalho da régua (só na categoria nova).
  initialShop: string | null;
  onSaved: (message: string) => void | Promise<void>;
  onClose: () => void;
  onReleased: () => void | Promise<void>;
  onCreated: (created: {
    _id: string;
    shop: string;
    name: string;
  }) => void | Promise<void>;
  onDeleted: (category: ICategoryView) => void | Promise<void>;
}

interface IErrorBody {
  _id?: string;
  code?: string;
  details?: {
    columnImpact?: IColumnChangeImpact;
    items?: number;
  };
}

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

const hasValue = (value: unknown) =>
  value !== undefined && value !== null && String(value).trim() !== '';

export const useCategoryEditor = ({
  category,
  catalog,
  initialShop,
  onSaved,
  onClose,
  onReleased,
  onCreated,
  onDeleted,
}: IOptions) => {
  const isNew = category === null;
  const items = category
    ? catalog.items.filter((i) => i.categoryId === category._id)
    : [];
  const originalDefs = category?.columnDefs ?? defaultNewCategoryDefs();
  const savedIds = new Set(
    category ? category.columnDefs.map((d) => d.id) : []
  );

  const [name, setName] = useState(category?.name ?? '');
  const [shop, setShop] = useState(category?.shop ?? initialShop ?? '');
  const [kind, setKind] = useState<ItemKind>(category?.kind ?? 'misc');
  const [description, setDescription] = useState(category?.description ?? '');
  const [banner, setBanner] = useState(category?.banner ?? '');
  const [properties, setProperties] = useState<string[]>(
    category?.properties ?? []
  );
  const [slots, setSlots] = useState<ItemSlot[]>(category?.defaultSlots ?? []);
  const [twoHanded, setTwoHanded] = useState(category?.twoHanded ?? false);
  const [defs, setDefs] = useState<IColumnDef[]>(originalDefs);
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [staleCategory, setStaleCategory] = useState(false);
  const [serverColErrors, setServerColErrors] = useState<
    Record<string, string>
  >({});
  const [dialog, setDialog] = useState<CategoryDialog | null>(null);
  const [dialogBusy, setDialogBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  // A staff já aceitou perder valores: o salvamento leva `confirm`.
  const [acknowledged, setAcknowledged] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [curated, setCurated] = useState<string[]>(
    category?.curatedFields ?? []
  );

  // Equipar exige coluna de dano ou CA; a categoria do fórum sem colunas
  // próprias segue o tipo dela.
  const equippable =
    EQUIPPABLE_KINDS.includes(kind) &&
    (!!category && !category.hasStoredColumnDefs
      ? true
      : categorySupport(defs).equip);

  const withData = Object.fromEntries(
    defs.map((def) => [
      def.id,
      def.role === null
        ? items.filter((i) => hasValue(ownExtra(i.extra, def.id))).length
        : 0,
    ])
  );
  const valuesOf = (id: string) =>
    items.flatMap((i) => {
      const value = ownExtra(i.extra, id);
      return hasValue(value) ? [String(value)] : [];
    });

  const colErrors = {
    ...(tried ? validateDefs(defs) : {}),
    ...serverColErrors,
  };
  const errors: Record<string, string> = {};
  if (!name.trim()) errors.name = 'Informe o nome da categoria.';
  if (isNew && !shop) errors.shop = 'Escolha em qual loja a categoria aparece.';
  const colErrorCount = Object.keys(validateDefs(defs)).length;
  const errorCount = Object.keys(errors).length + colErrorCount;

  // ── Colunas ──
  // O diálogo devolve o foco a quem o abriu; clicar num select ou botão nem
  // sempre o foca (Safari, teclado virtual), então põe o foco no controle antes.
  const focusControl = (id: string, selector: string) =>
    document
      .querySelector<HTMLElement>(`[data-col="${id}"] ${selector}`)
      ?.focus();
  const requestRemove = (id: string) => {
    const def = defs.find((d) => d.id === id);
    if (!def || !isColumnRemovable(def, savedIds)) return;
    const count = withData[id] ?? 0;
    if (!savedIds.has(id) || count === 0) {
      setDefs(defs.filter((d) => d.id !== id));
      return;
    }
    focusControl(id, '[data-remove]');
    setDialogError(null);
    setDialog({
      kind: 'remove',
      id,
      label: def.label || 'coluna sem rótulo',
      count,
      examples: items
        .filter((i) => hasValue(ownExtra(i.extra, id)))
        .slice(0, 3)
        .map((i) => `${i.name}: ${String(ownExtra(i.extra, id))}`),
    });
  };

  const requestType = (id: string, type: ColumnType) => {
    const def = defs.find((d) => d.id === id);
    if (!def || def.type === type) return;
    const next = setColumnType(def, type, valuesOf(id));
    const apply = () =>
      setDefs((current) => current.map((d) => (d.id === id ? next : d)));
    if (!savedIds.has(id) || !withData[id]) {
      apply();
      return;
    }
    const impact = columnChangeImpact(
      [def],
      [next],
      items.map((i) => i.extra)
    ).typeChanges[0];
    if (!impact || impact.converted + impact.lost === 0) {
      apply();
      return;
    }
    focusControl(id, '[data-type]');
    setDialogError(null);
    setDialog({
      kind: 'type',
      id,
      label: def.label || 'coluna sem rótulo',
      from: def.type,
      to: type,
      converted: impact.converted,
      lost: impact.lost,
      empty: impact.empty,
      examples: impact.examples,
    });
  };

  const confirmDialog = () => {
    if (!dialog) return;
    if (dialog.kind === 'remove') {
      setDefs(defs.filter((d) => d.id !== dialog.id));
      setAcknowledged(true);
      setDialog(null);
    } else if (dialog.kind === 'type') {
      setDefs(
        defs.map((d) =>
          d.id === dialog.id ? setColumnType(d, dialog.to, valuesOf(d.id)) : d
        )
      );
      if (dialog.lost > 0) setAcknowledged(true);
      setDialog(null);
    } else if (dialog.kind === 'saveLoss') {
      void send(true);
    } else if (dialog.kind === 'delete-ok') {
      void remove();
    }
  };

  const hideInstead = () => {
    if (dialog?.kind !== 'remove') return;
    setDefs(defs.map((d) => (d.id === dialog.id ? { ...d, table: false } : d)));
    setDialog(null);
  };

  // ── Gravação ──
  const send = async (confirm: boolean) => {
    setTried(true);
    setSubmitError(null);
    setStaleCategory(false);
    setServerColErrors({});
    if (errorCount) {
      setDialog(null);
      return;
    }
    setSaving(true);
    setDialogBusy(true);
    setDialogError(null);
    const finalDefs = finalizeIds(
      defs.map((d) => ({ ...d, label: d.label.trim() })),
      savedIds
    );
    const body: Record<string, unknown> = {};
    if (isNew) {
      body.name = name.trim();
      body.shop = shop;
      body.kind = kind;
      body.description = description.trim();
      if (banner.trim()) body.banner = banner.trim();
      body.columnDefs = finalDefs;
      if (equippable) {
        body.defaultSlots = slots;
        body.twoHanded = twoHanded;
      }
    } else {
      if (name.trim() !== category.name) body.name = name.trim();
      if (shop && shop !== shopIdOf(category)) body.shop = shop;
      if (description.trim() !== category.description)
        body.description = description.trim();
      if (banner.trim() !== (category.banner ?? ''))
        body.banner = banner.trim();
      if (!same(properties, category.properties)) body.properties = properties;
      if (!same(slots, category.defaultSlots)) body.defaultSlots = slots;
      if (twoHanded !== category.twoHanded) body.twoHanded = twoHanded;
      if (!same(finalDefs, category.columnDefs)) {
        body.columnDefs = finalDefs;
        if (confirm || acknowledged) body.confirm = true;
      }
      if (category.updatedAt) body.expectedUpdatedAt = category.updatedAt;
    }
    const res = isNew
      ? await api<IErrorBody>('POST', '/api/item-categories', body)
      : await api<IErrorBody>('PUT', categoryUrl(category.key), body);
    setSaving(false);
    setDialogBusy(false);

    if (!res.ok) {
      if (res.status === 409 && res.data.code === 'column-defs-data') {
        setDialogError(null);
        setDialog({ kind: 'saveLoss', message: res.error ?? '' });
        return;
      }
      setDialog(null);
      if (res.status === 409 && res.data.code === 'category-changed') {
        setStaleCategory(true);
        setSubmitError(
          'A categoria mudou desde que você a abriu. Recarregue e tente de novo.'
        );
        return;
      }
      if (res.status === 400 && res.error) {
        const mapped = mapServerColumnErrors(res.error, finalDefs);
        // As mensagens são das colunas finais; a lista em edição usa os ids
        // provisórios, então casa pela posição.
        const byEditing: Record<string, string> = {};
        for (const [id, message] of Object.entries(mapped.byColumn)) {
          const at = finalDefs.findIndex((d) => d.id === id);
          if (defs[at]) byEditing[defs[at].id] = message;
        }
        setServerColErrors(byEditing);
        setSubmitError(mapped.general);
        return;
      }
      setSubmitError(res.error);
      return;
    }
    setDialog(null);
    onClose();
    if (isNew) {
      await onCreated({
        _id: String(res.data._id ?? ''),
        shop,
        name: name.trim(),
      });
    } else {
      await onSaved('Categoria salva. Slots padrão valem só para itens novos.');
    }
  };

  // ── Excluir categoria ──
  const requestDelete = () => {
    if (!category) return;
    setDialogError(null);
    if (!category.isApp) {
      setDialog({
        kind: 'delete-forum',
        name: category.name,
        items: items.length,
      });
    } else if (items.length > 0) {
      setDialog({
        kind: 'delete-has-items',
        name: category.name,
        items: items.length,
      });
    } else {
      setDialog({
        kind: 'delete-ok',
        name: category.name,
        columns: category.columnDefs.length,
      });
    }
  };

  const remove = async () => {
    if (!category) return;
    setDialogBusy(true);
    setDialogError(null);
    const res = await api<IErrorBody>('DELETE', categoryUrl(category.key));
    setDialogBusy(false);
    if (!res.ok) {
      // O servidor sabe de itens que a tela não vê (os fora da loja).
      if (res.status === 409 && res.data.code === 'category-has-items') {
        setDialog({
          kind: 'delete-has-items',
          name: category.name,
          items: res.data.details?.items ?? 0,
        });
        return;
      }
      setDialogError(res.error);
      return;
    }
    setDialog(null);
    onClose();
    await onDeleted(category);
  };

  const release = async (field: string) => {
    if (!category) return;
    const res = await api('POST', `${categoryUrl(category.key)}/release`, {
      field,
    });
    if (!res.ok) {
      setSubmitError(res.error);
      return;
    }
    setCurated((current) => current.filter((f) => f !== field));
    setNotice('Campo devolvido: volta a seguir o fórum na próxima importação.');
    await onReleased();
  };

  const changeKind = (next: ItemKind) => {
    setKind(next);
    if (!EQUIPPABLE_KINDS.includes(next)) {
      setSlots([]);
      setTwoHanded(false);
    } else if (next !== 'weapon') setTwoHanded(false);
  };

  return {
    isNew,
    itemCount: items.length,
    name,
    setName,
    shop,
    setShop,
    kind,
    changeKind,
    equippable,
    description,
    setDescription,
    banner,
    setBanner,
    properties,
    setProperties,
    slots,
    setSlots,
    twoHanded,
    setTwoHanded,
    defs,
    setDefs,
    savedIds,
    withData,
    addColumn: () => setDefs((current) => addColumn(current)),
    addRoleColumn: (role: ColumnRole) =>
      setDefs((current) => addRoleColumn(current, role)),
    requestRemove,
    requestType,
    errors,
    colErrors,
    errorCount,
    tried,
    saving,
    submitError,
    staleCategory,
    dialog,
    dialogBusy,
    dialogError,
    closeDialog: () => setDialog(null),
    confirmDialog,
    hideInstead,
    requestDelete,
    notice,
    save: () => void send(false),
    release,
    isCurated: (field: string) =>
      !!category && !category.isApp && curated.includes(field),
  };
};
