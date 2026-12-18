'use client';

import { useState } from 'react';
import type { ItemSlot } from '@/db/items/item.d';
import {
  extraColumnsOf,
  fixedColumnsOf,
  type ICategoryView,
  type IColumnImpact,
} from '@/lib/itemCatalog';
import { api, categoryUrl } from '../api';

interface IOptions {
  category: ICategoryView;
  onSaved: (message: string) => void | Promise<void>;
  onClose: () => void;
  onReleased: () => void | Promise<void>;
}

export const useCategoryEditor = ({
  category,
  onSaved,
  onClose,
  onReleased,
}: IOptions) => {
  // Com colunas próprias gravadas, `columns` deixa de ser editável aqui.
  const columnsLocked = category.hasStoredColumnDefs;
  const fixed = fixedColumnsOf(category);
  const [name, setName] = useState(category.name);
  const [description, setDescription] = useState(category.description);
  const [banner, setBanner] = useState(category.banner ?? '');
  const [properties, setProperties] = useState<string[]>(category.properties);
  const [slots, setSlots] = useState<ItemSlot[]>(category.defaultSlots);
  const [twoHanded, setTwoHanded] = useState(category.twoHanded);
  const [extras, setExtras] = useState<string[]>(
    extraColumnsOf(category).map((c) => c.label)
  );
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  // Colunas com dados que somem: a staff confirma antes de aplicar.
  const [impact, setImpact] = useState<IColumnImpact[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [curated, setCurated] = useState<string[]>(
    category.curatedFields ?? []
  );

  const errors: Record<string, string> = {};
  if (!name.trim()) errors.name = 'Dê um nome à categoria.';
  const labels = extras.map((e) => e.trim());
  if (columnsLocked) {
    // Nada a validar: as colunas não são editadas aqui.
  } else if (labels.some((l) => !l))
    errors.columns = 'Toda coluna precisa de um rótulo.';
  else if (new Set(labels.map((l) => l.toLowerCase())).size !== labels.length) {
    errors.columns = 'Duas colunas têm o mesmo rótulo.';
  }

  const same = (a: unknown, b: unknown) =>
    JSON.stringify(a) === JSON.stringify(b);

  const send = async (confirmColumns: boolean) => {
    setTried(true);
    setSubmitError(null);
    if (Object.keys(errors).length) return;
    setSaving(true);
    const body: Record<string, unknown> = {};
    if (name.trim() !== category.name) body.name = name.trim();
    if (description.trim() !== category.description)
      body.description = description.trim();
    if (banner.trim() !== (category.banner ?? '')) body.banner = banner.trim();
    if (!same(properties, category.properties)) body.properties = properties;
    if (!same(slots, category.defaultSlots)) body.defaultSlots = slots;
    if (twoHanded !== category.twoHanded) body.twoHanded = twoHanded;
    const columns = [...fixed, ...labels];
    if (!columnsLocked && !same(columns, category.columns))
      body.columns = columns;
    if (confirmColumns) body.confirmColumns = true;
    const res = await api<{ details?: { impact?: IColumnImpact[] } }>(
      'PUT',
      categoryUrl(category.key),
      body
    );
    setSaving(false);
    if (res.status === 409 && res.data.details?.impact) {
      setImpact(res.data.details.impact);
      return;
    }
    if (!res.ok) {
      setSubmitError(res.error);
      return;
    }
    onClose();
    await onSaved('Categoria salva. Slots padrão valem só para itens novos.');
  };

  const release = async (field: string) => {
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

  return {
    columnsLocked,
    fixed,
    name,
    setName,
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
    extras,
    setExtras,
    errors,
    tried,
    saving,
    submitError,
    impact,
    clearImpact: () => setImpact(null),
    notice,
    save: () => void send(false),
    saveConfirmed: () => void send(true),
    release,
    isCurated: (field: string) => !category.isApp && curated.includes(field),
  };
};
