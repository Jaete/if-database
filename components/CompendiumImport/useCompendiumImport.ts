'use client';

import { useRef, useState } from 'react';
import type { TCompendiumKind } from '@/lib/compendiumBatch';

export interface ICompendiumPreview {
  create: string[];
  update: { slug: string; fields: string[] }[];
  unchanged: number;
  errors: string[];
  applied: boolean;
}

/** Reads the file, asks the server for the preview, then for the write. */
export const useCompendiumImport = (
  kind: TCompendiumKind,
  onDone: () => void
) => {
  const [preview, setPreview] = useState<ICompendiumPreview | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const source = useRef('');

  const send = async (apply: boolean) => {
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/compendium/${kind}/import`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: source.current, apply }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error);
      setPreview(body);
      if (body.applied) onDone();
    } catch (failure) {
      setError(
        (failure instanceof Error && failure.message) ||
          'Não consegui importar.'
      );
    } finally {
      setBusy(false);
    }
  };

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setPreview(null);
    source.current = await file.text();
    await send(false);
  };

  return { preview, error, busy, pick, apply: () => send(true) };
};
