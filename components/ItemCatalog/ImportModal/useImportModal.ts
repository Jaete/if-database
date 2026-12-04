'use client';

import { useEffect, useRef, useState } from 'react';
import type {
  IImportDetail,
  IImportReport,
} from '@/services/itemImport.service';
import type { IItemWarning } from '@/services/itemTopic.service';
import { SCOPE_LABELS } from '@/lib/itemFormat';
import { api } from '../api';

export type ImportPhase = 'reading' | 'review' | 'applying' | 'done' | 'error';
export type ImportFilter =
  'all' | 'created' | 'updated' | 'offShop' | 'protected' | 'warnings';

interface IResponse {
  code?: string;
  applied: boolean;
  previewId: string | null;
  report: IImportReport;
  warnings: IItemWarning[];
}

export interface IImportRow extends IImportDetail {
  entity: 'item' | 'effect' | 'category';
  // Algum campo travado pela curadoria (o fórum mudou, o app manda).
  blocked: boolean;
}

export interface IImportGroup {
  label: string;
  rows: IImportRow[];
}

// A leitura de seis tópicos do fórum, um depois do outro.
const READ_TIMEOUT_MS = 120_000;

const rowsOf = (report: IImportReport): IImportRow[] =>
  [
    ...report.items.details.map((d) => ({ ...d, entity: 'item' as const })),
    ...report.effects.details.map((d) => ({ ...d, entity: 'effect' as const })),
    ...report.categories.details.map((d) => ({
      ...d,
      entity: 'category' as const,
    })),
  ].map((row) => ({
    ...row,
    blocked: row.status === 'protected' || row.changes.some((c) => c.protected),
  }));

const groupLabel = (row: IImportRow) =>
  row.entity === 'item'
    ? row.group || 'Sem categoria'
    : row.entity === 'effect'
      ? `Efeitos · ${SCOPE_LABELS[row.group as keyof typeof SCOPE_LABELS] ?? row.group}`
      : 'Categorias';

/**
 * Os passos da importação pelo app: lê o fórum e mostra a prévia (dry-run),
 * e só depois de confirmar grava. A prévia fica guardada no servidor por um
 * instante para "Aplicar" gravar exatamente o que foi visto.
 */
export const useImportModal = (onApplied: () => void | Promise<void>) => {
  const [phase, setPhase] = useState<ImportPhase>('reading');
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<IResponse | null>(null);
  const [applied, setApplied] = useState<IResponse | null>(null);
  const [filter, setFilter] = useState<ImportFilter>('all');
  const [showUnchanged, setShowUnchanged] = useState(false);
  const started = useRef(false);

  const read = async (notice: string | null = null) => {
    setPhase('reading');
    setError(null);
    const res = await api<IResponse>(
      'POST',
      '/api/items/import',
      { apply: false },
      READ_TIMEOUT_MS
    );
    if (!res.ok) {
      setError(res.error);
      setPhase('error');
      return;
    }
    setPreview(res.data);
    setError(notice);
    setPhase('review');
  };

  useEffect(() => {
    // Um único disparo por abertura (o modo estrito do React monta duas vezes).
    if (started.current) return;
    started.current = true;
    void read();
  }, []);

  const apply = async () => {
    if (!preview) return;
    setPhase('applying');
    setError(null);
    const res = await api<IResponse>(
      'POST',
      '/api/items/import',
      { apply: true, previewId: preview.previewId },
      READ_TIMEOUT_MS
    );
    if (!res.ok) {
      if (res.data.code === 'preview-expired') {
        // A prévia guardada se foi: lê de novo e volta a ela, com o aviso.
        await read(res.error);
        return;
      }
      setError(res.error);
      setPhase('review');
      return;
    }
    setApplied(res.data);
    setPhase('done');
    await onApplied();
  };

  const rows = preview ? rowsOf(preview.report) : [];
  const count = (pick: (r: IImportRow) => boolean) => rows.filter(pick).length;
  const counts = {
    created: count((r) => r.status === 'created'),
    updated: count((r) => r.status === 'updated'),
    offShop: count((r) => r.status === 'offShop'),
    protected: count((r) => r.blocked),
    unchanged: count((r) => r.status === 'unchanged'),
    warnings: preview?.warnings.length ?? 0,
  };
  // Só o que de fato grava; protegido sem mudança livre fica como está.
  const toApply = counts.created + counts.updated + counts.offShop;

  const visible = (row: IImportRow) => {
    if (filter === 'created') return row.status === 'created';
    if (filter === 'updated') return row.status === 'updated';
    if (filter === 'offShop') return row.status === 'offShop';
    if (filter === 'protected') return row.blocked;
    return row.status !== 'unchanged' || showUnchanged;
  };
  const groups: IImportGroup[] = [];
  if (filter !== 'warnings') {
    for (const row of rows.filter(visible)) {
      const label = groupLabel(row);
      const group = groups.find((g) => g.label === label);
      if (group) group.rows.push(row);
      else groups.push({ label, rows: [row] });
    }
  }

  return {
    phase,
    error,
    preview,
    applied,
    filter,
    setFilter: (next: ImportFilter) =>
      setFilter((current) => (current === next ? 'all' : next)),
    showUnchanged,
    setShowUnchanged,
    counts,
    toApply,
    groups,
    retry: () => void read(),
    apply: () => void apply(),
  };
};
