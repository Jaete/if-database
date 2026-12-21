'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { IImportReport } from '@/services/itemImport.service';
import type { IItemWarning } from '@/services/itemTopic.service';
import { SCOPE_LABELS } from '@/lib/itemFormat';
import { api } from '../api';
import {
  STORAGE_KEY,
  classifyApply,
  initialSelection,
  parseStored,
  rowsOf,
  selectable,
  totalsOf,
  type IImportRow,
  type IMercadoTopicOption,
  type IShopOption,
} from './flow';

export type ImportPhase =
  | 'loading-shops'
  | 'shops'
  | 'reading'
  | 'review'
  | 'confirm'
  | 'applying'
  | 'done'
  | 'error';

export type ImportFilter =
  'all' | 'created' | 'updated' | 'offShop' | 'protected';

export type ImportSection = 'summary' | 'items' | 'columns' | 'warnings';

// O aviso no topo do Resumo quando a prévia foi refeita sem o usuário pedir.
export type ImportBanner = 'expired' | 'changed' | null;

export interface IFailure {
  // `partial`: falhou durante a gravação, parte pode ter entrado.
  kind: 'shops' | 'read' | 'partial';
  message: string;
}

export interface IResponse {
  code?: string;
  applied: boolean;
  previewId: string | null;
  report: IImportReport;
  warnings: IItemWarning[];
}

export interface IImportGroup {
  label: string;
  rows: IImportRow[];
}

// A leitura de seis tópicos do fórum, um depois do outro.
const READ_TIMEOUT_MS = 120_000;

const groupLabel = (row: IImportRow) =>
  row.entity === 'item'
    ? row.group || 'Sem categoria'
    : row.entity === 'effect'
      ? `Efeitos · ${SCOPE_LABELS[row.group as keyof typeof SCOPE_LABELS] ?? row.group}`
      : 'Categorias';

const readStored = (): string[] | null => {
  try {
    return parseStored(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
};

const writeStored = (ids: string[]) => {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Navegador sem armazenamento: a escolha só não é lembrada.
  }
};

/**
 * Os passos da importação pelo app: escolhe as lojas, lê o fórum e mostra a
 * prévia (dry-run), confirma e só então grava. A prévia fica guardada no
 * servidor por um instante para "Aplicar" gravar exatamente o que foi visto.
 */
export const useImportModal = (
  onApplied: () => void | Promise<void>,
  // Abre já só com esta loja marcada (o atalho do catálogo vazio).
  initialShop?: string
) => {
  const [phase, setPhase] = useState<ImportPhase>('loading-shops');
  const [shops, setShops] = useState<IShopOption[]>([]);
  const [topics, setTopics] = useState<IMercadoTopicOption[]>([]);
  const [topicsError, setTopicsError] = useState<string | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [failure, setFailure] = useState<IFailure | null>(null);
  // Erro que não derruba a prévia (ex.: outra importação em andamento).
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<ImportBanner>(null);
  const [preview, setPreview] = useState<IResponse | null>(null);
  const [applied, setApplied] = useState<IResponse | null>(null);
  const [section, setSection] = useState<ImportSection>('summary');
  const [filter, setFilter] = useState<ImportFilter>('all');
  const [showUnchanged, setShowUnchanged] = useState(false);
  const [ack, setAck] = useState(false);
  const started = useRef(false);

  const loadShops = useCallback(async () => {
    setPhase('loading-shops');
    setFailure(null);
    const res = await api<{
      shops: IShopOption[];
      topics: IMercadoTopicOption[];
      topicsError: string | null;
    }>('GET', '/api/items/import');
    if (!res.ok) {
      setFailure({ kind: 'shops', message: res.error ?? '' });
      setPhase('error');
      return;
    }
    setShops(res.data.shops);
    setTopics(res.data.topics);
    setTopicsError(res.data.topicsError);
    setSelected(
      initialShop &&
        res.data.shops.some((s) => s.id === initialShop && !s.paused)
        ? [initialShop]
        : initialSelection(res.data.shops, readStored())
    );
    setPhase('shops');
  }, [initialShop]);

  useEffect(() => {
    // Um único disparo por abertura (o modo estrito do React monta duas vezes).
    if (started.current) return;
    started.current = true;
    void loadShops();
  }, [loadShops]);

  const read = async (ids: string[], notice: ImportBanner = null) => {
    setPhase('reading');
    setFailure(null);
    setError(null);
    const res = await api<IResponse>(
      'POST',
      '/api/items/import',
      { apply: false, shops: ids },
      READ_TIMEOUT_MS
    );
    if (!res.ok) {
      setFailure({ kind: 'read', message: res.error ?? '' });
      setPhase('error');
      return;
    }
    setPreview(res.data);
    setBanner(notice);
    setSection('summary');
    setFilter('all');
    setAck(false);
    setPhase('review');
  };

  const startRead = () => {
    const ids = selected.filter((id) =>
      selectable(shops).some((s) => s.id === id)
    );
    if (ids.length === 0) return;
    writeStored(ids);
    void read(ids);
  };

  const reloadCatalog = async () => {
    try {
      await onApplied();
    } catch {
      // O catálogo só não atualizou agora; a importação em si já terminou.
    }
  };

  const apply = async () => {
    if (phase !== 'confirm' || !preview) return;
    setPhase('applying');
    setError(null);
    const res = await api<IResponse>(
      'POST',
      '/api/items/import',
      { apply: true, previewId: preview.previewId },
      READ_TIMEOUT_MS
    );
    const outcome = classifyApply(res);
    if (outcome.kind === 'done') {
      setApplied(res.data);
      // O catálogo recarrega antes da conclusão: "Abrir" já acha a categoria.
      await reloadCatalog();
      setPhase('done');
      return;
    }
    if (outcome.kind === 'expired') {
      // A prévia guardada se foi: lê de novo e volta a ela, com o aviso.
      await read(selected, 'expired');
      return;
    }
    if (outcome.kind === 'changed') {
      // Nada foi gravado; o servidor já mandou o plano novo.
      setPreview(res.data);
      setBanner('changed');
      setSection('summary');
      setFilter('all');
      setAck(false);
      setPhase('review');
      return;
    }
    if (outcome.kind === 'busy' || outcome.kind === 'rejected') {
      // Recusada antes de gravar: volta à revisão com o motivo no rodapé.
      setError(res.error);
      setPhase('review');
      return;
    }
    setFailure({ kind: 'partial', message: res.error ?? '' });
    setPhase('error');
    // Parte pode ter entrado: o catálogo atrás do modal precisa refletir.
    await reloadCatalog();
  };

  const totals = preview ? totalsOf(preview.report) : null;
  const rows = preview ? rowsOf(preview.report) : [];
  const counts = {
    created: totals?.created ?? 0,
    updated: totals?.updated ?? 0,
    offShop: totals?.offShop ?? 0,
    protected: totals?.protected ?? 0,
    unchanged: totals?.unchanged ?? 0,
  };

  const visible = (row: IImportRow) => {
    if (filter === 'created') return row.status === 'created';
    if (filter === 'updated') return row.status === 'updated';
    if (filter === 'offShop') return row.status === 'offShop';
    if (filter === 'protected') return row.blocked;
    return row.status !== 'unchanged' || showUnchanged;
  };
  const groups: IImportGroup[] = [];
  for (const row of rows.filter(visible)) {
    const label = groupLabel(row);
    const group = groups.find((g) => g.label === label);
    if (group) group.rows.push(row);
    else groups.push({ label, rows: [row] });
  }

  // Aponta uma seção para o tópico de hoje (ou cria a seção do tópico novo) e
  // relê a lista, que já vem com o link salvo.
  const saveLink = async (
    body: { shop: string; slug: string } | { create: string; slug: string }
  ) => {
    setLinkError(null);
    const res = await api('POST', '/api/items/import/topic', body);
    if (!res.ok) {
      setLinkError(res.error ?? 'Não foi possível salvar o tópico.');
      return;
    }
    await loadShops();
  };

  const toggle = (id: string) =>
    setSelected((current) =>
      current.includes(id) ? current.filter((x) => x !== id) : [...current, id]
    );

  return {
    phase,
    shops,
    topics,
    topicsError,
    linkError,
    relink: (shop: string, slug: string) => void saveLink({ shop, slug }),
    createFromTopic: (topic: IMercadoTopicOption) =>
      void saveLink({ create: topic.title, slug: topic.slug }),
    selected,
    toggle,
    selectAll: () => setSelected(selectable(shops).map((s) => s.id)),
    clearAll: () => setSelected([]),
    failure,
    error,
    banner,
    preview,
    applied,
    totals,
    rows,
    counts,
    groups,
    section,
    setSection,
    filter,
    // Atribui o filtro; "Ver tudo" passa 'all'.
    setFilter,
    showUnchanged,
    setShowUnchanged,
    ack,
    setAck,
    startRead,
    // Lê de novo as mesmas lojas.
    reread: () => void read(selected),
    backToShops: () => {
      setBanner(null);
      setFailure(null);
      setPhase('shops');
    },
    retryShops: () => void loadShops(),
    openConfirm: () => {
      setAck(false);
      setError(null);
      setPhase('confirm');
    },
    closeConfirm: () => setPhase('review'),
    apply: () => void apply(),
  };
};
