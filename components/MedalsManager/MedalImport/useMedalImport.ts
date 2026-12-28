'use client';

import { useState } from 'react';
import {
  medalTitleKey,
  type IMedalImportResult,
  type IMedalView,
} from '@/lib/medal';
import { medalRequest } from '@/lib/medalClient';
import {
  MEDAL_IMPORT_MAX_BYTES,
  parseMedalDoc,
  type IMedalDoc,
  type IMedalDocItem,
} from '@/lib/medalImport';

export type TImportStatus = 'new' | 'exists' | 'problem';

export interface IImportRow {
  item: IMedalDocItem;
  status: TImportStatus;
  /** Icon to send: uploaded here, or the one in the document. */
  icon?: string;
  existing?: IMedalView;
}

/** Document, preview (nothing is written) and, on confirm, the write. */
export function useMedalImport(
  medals: IMedalView[],
  onImported: (medals: IMedalView[]) => void
) {
  const [pasted, setPasted] = useState('');
  const [doc, setDoc] = useState<IMedalDoc | null>(null);
  const [error, setError] = useState('');
  const [updateExisting, setUpdateExisting] = useState(false);
  const [icons, setIcons] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<IMedalImportResult | null>(null);

  const read = (text: string) => {
    const parsed = parseMedalDoc(text);
    setIcons({});
    setResult(null);
    setError(parsed.error ?? '');
    setDoc(parsed.error ? null : parsed);
  };

  const readFile = async (file: File) => {
    if (!/\.(md|markdown|txt)$/i.test(file.name)) {
      setError('Envie um arquivo .md ou .txt.');
      return;
    }
    if (file.size > MEDAL_IMPORT_MAX_BYTES) {
      setError(
        `O arquivo passa de ${MEDAL_IMPORT_MAX_BYTES / 1024} KB. Divida o documento.`
      );
      return;
    }
    try {
      read(await file.text());
    } catch {
      setError('Não consegui abrir o arquivo.');
    }
  };

  const byTitle = new Map(
    // The list is newest first: the oldest wins, as on the server.
    medals.map((m) => [medalTitleKey(m.title), m])
  );
  const rows: IImportRow[] = (doc?.items ?? []).map((item) => {
    const existing = byTitle.get(medalTitleKey(item.title));
    return {
      item,
      existing,
      icon: icons[item.line] ?? item.icon,
      status: item.problems.length ? 'problem' : existing ? 'exists' : 'new',
    };
  });
  const problems = rows.filter((r) => r.status === 'problem').length;
  const writable = rows.filter(
    (r) => r.status === 'new' || (r.status === 'exists' && updateExisting)
  ).length;

  const confirm = async () => {
    setSaving(true);
    setError('');
    try {
      const data = await medalRequest<
        IMedalImportResult & { medals: IMedalView[] }
      >('/api/medals/import', 'POST', {
        updateExisting,
        items: rows
          .filter((r) => r.status !== 'problem')
          .map((r) => ({
            title: r.item.title,
            description: r.item.description,
            ...(r.icon ? { icon: r.icon } : {}),
          })),
      });
      onImported(data.medals);
      setResult({
        created: data.created,
        updated: data.updated,
        ignored: data.ignored + data.invalid + problems,
        invalid: data.invalid,
      });
      setDoc(null);
      setPasted('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível importar.');
    } finally {
      setSaving(false);
    }
  };

  return {
    pasted,
    setPasted,
    doc,
    rows,
    error,
    read,
    readFile,
    updateExisting,
    setUpdateExisting,
    setIcon: (line: number, icon: string) =>
      setIcons((all) => ({ ...all, [line]: icon })),
    existingCount: rows.filter((r) => r.status === 'exists').length,
    problems,
    writable,
    saving,
    confirm,
    result,
    reset: () => {
      setDoc(null);
      setResult(null);
      setError('');
    },
  };
}
