'use client';

import { useState } from 'react';
import {
  draftError,
  draftOf,
  effectOfDraft,
  type EffectDraft,
  type ICatalog,
  type IEffectView,
} from '@/lib/itemCatalog';
import { api, effectUrl } from '../api';

interface IOptions {
  effect: IEffectView | null;
  catalog: ICatalog;
  onSaved: (message: string) => void | Promise<void>;
  onClose: () => void;
  onReleased: () => void | Promise<void>;
}

export const useEffectEditor = ({
  effect,
  onSaved,
  onClose,
  onReleased,
}: IOptions) => {
  const [name, setName] = useState(effect?.name ?? '');
  const [scope, setScope] = useState<string>(effect?.scope ?? '');
  const [description, setDescription] = useState(effect?.description ?? '');
  const [mechanics, setMechanics] = useState<EffectDraft[]>(() =>
    (effect?.mechanics ?? []).map(draftOf)
  );
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [curated, setCurated] = useState<string[]>(effect?.curatedFields ?? []);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const errors: Record<string, string> = {};
  if (!name.trim()) errors.name = 'Dê um nome ao efeito.';
  if (!effect && !scope) errors.scope = 'Escolha o escopo do efeito.';
  if (!description.trim()) errors.description = 'Escreva o texto da regra.';
  mechanics.forEach((m, i) => {
    const error = draftError(m, i);
    if (error) errors[`fx${i}`] = error;
  });
  const errorCount = Object.keys(errors).length;

  const save = async () => {
    setTried(true);
    setSubmitError(null);
    if (errorCount) return;
    setSaving(true);
    const cleaned = mechanics.map((m, i) => effectOfDraft(m, i));
    let body: Record<string, unknown>;
    if (effect) {
      body = {};
      if (name.trim() !== effect.name) body.name = name.trim();
      if (description.trim() !== effect.description)
        body.description = description.trim();
      if (JSON.stringify(cleaned) !== JSON.stringify(effect.mechanics))
        body.mechanics = cleaned;
    } else {
      body = {
        name: name.trim(),
        scope,
        description: description.trim(),
        mechanics: cleaned,
      };
    }
    const res = effect
      ? await api('PUT', effectUrl(effect.key), body)
      : await api('POST', '/api/item-effects', body);
    setSaving(false);
    if (!res.ok) {
      setSubmitError(res.error);
      return;
    }
    onClose();
    await onSaved(effect ? 'Efeito salvo.' : 'Efeito criado.');
  };

  const release = async (field: string) => {
    if (!effect) return;
    const res = await api('POST', `${effectUrl(effect.key)}/release`, {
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

  /** Em uso: recusa na hora com a contagem; senão pede confirmação. */
  const askDelete = () => {
    if (!effect) return;
    if (effect.usedBy.length) {
      const n = effect.usedBy.length;
      const names = effect.usedBy
        .slice(0, 4)
        .map((u) => u.name)
        .join(', ');
      setSubmitError(
        `Este efeito é usado por ${n} ${n === 1 ? 'item' : 'itens'} (${names}${
          n > 4 ? ` e mais ${n - 4}` : ''
        }). Remova-o dos itens antes de excluir.`
      );
      return;
    }
    setConfirmDelete(true);
  };

  const remove = async () => {
    if (!effect) return;
    const res = await api('DELETE', effectUrl(effect.key));
    if (!res.ok) {
      setSubmitError(res.error);
      return;
    }
    onClose();
    await onSaved('Efeito excluído.');
  };

  return {
    name,
    setName,
    scope,
    setScope,
    description,
    setDescription,
    mechanics,
    setMechanics,
    errors,
    errorCount,
    tried,
    saving,
    submitError,
    notice,
    curated,
    save,
    release,
    askDelete,
    remove,
    confirmDelete,
    setConfirmDelete,
    isCurated: (field: string) =>
      !!effect && !effect.isApp && curated.includes(field),
  };
};
