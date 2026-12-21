'use client';

import { useMemo, useState } from 'react';
import type { IShopView } from '@/lib/itemCatalog';
import {
  bbcodeTableToGrid,
  mergeBbcodeTables,
  parseBbcode,
  type IBbcodeParseResult,
} from '@/lib/itemBbcode';
import { api } from '../../api';
import {
  classifyCsvApply,
  totalsOf,
  type CsvExisting,
  type ICsvResponse,
} from '../csvFlow';
import type { CsvBanner, CsvSection } from '../useCsvImport';
import { useNewShop } from '../useNewShop';

export type BbcodePhase =
  | 'input'
  | 'target'
  | 'building'
  | 'review'
  | 'confirm'
  | 'applying'
  | 'done'
  | 'error';

export type BbcodeTargetMode = 'new' | 'existing' | 'split';

export interface ISplitTarget {
  mode: 'new' | 'existing';
  categoryName: string;
  nameEdited: boolean;
  categoryKey: string | null;
  // Seção da categoria nova; `null` segue a escolha geral.
  shop: string | null;
}

const REQUEST_TIMEOUT_MS = 120_000;

interface IArgs {
  onApplied: () => void | Promise<void>;
  shops: IShopView[];
  // A seção aberta no catálogo: já vem marcada para a categoria nova.
  initialShop?: string | null;
}

const defaultSplitName = (
  parsed: IBbcodeParseResult,
  index: number
): string => {
  const tableTitle = parsed.tables[index]?.title;
  if (tableTitle) return tableTitle;
  if (parsed.title) return `${parsed.title} ${index + 1}`;
  return `Tabela ${index + 1}`;
};

/**
 * Fluxo de importação via BBCode com suporte a múltiplas tabelas:
 * - Juntar todas as tabelas selecionadas em uma categoria (nova ou existente)
 * - Ou separar: cada tabela vai para sua própria categoria (nova ou existente)
 * Colunas faltantes numa categoria existente são criadas automaticamente (com aviso).
 */
export const useBbcodeImport = ({ onApplied, shops, initialShop }: IArgs) => {
  const [newShop, setNewShop] = useNewShop(shops, initialShop);
  const [phase, setPhase] = useState<BbcodePhase>('input');
  const [text, setText] = useState('');
  const [previewIndex, setPreviewIndex] = useState(0);
  // Índices desmarcados (todas as tabelas começam selecionadas).
  const [unchecked, setUnchecked] = useState<Set<number>>(() => new Set());
  const [targetMode, setTargetMode] = useState<BbcodeTargetMode>('new');
  const [categoryName, setCategoryName] = useState('');
  const [nameEdited, setNameEdited] = useState(false);
  const [categoryKey, setCategoryKey] = useState<string | null>(null);
  const [splitTargets, setSplitTargets] = useState<
    Record<number, ISplitTarget>
  >({});
  const [existing, setExisting] = useState<CsvExisting>('update');
  const [error, setError] = useState<string | null>(null);
  const [partial, setPartial] = useState<string | null>(null);
  const [preview, setPreview] = useState<ICsvResponse | null>(null);
  const [applied, setApplied] = useState<ICsvResponse | null>(null);
  const [banner, setBanner] = useState<CsvBanner>(null);
  const [section, setSection] = useState<CsvSection>('summary');
  const [showUnchanged, setShowUnchanged] = useState(false);

  const parsed: IBbcodeParseResult = useMemo(() => parseBbcode(text), [text]);
  const selectedIndices = useMemo(
    () => parsed.tables.flatMap((_, i) => (unchecked.has(i) ? [] : [i])),
    [parsed.tables, unchecked]
  );
  const safePreviewIndex =
    parsed.tables[previewIndex] !== undefined ? previewIndex : 0;
  const activeTable = parsed.tables[safePreviewIndex] ?? null;
  const grid = useMemo(
    () => (activeTable ? bbcodeTableToGrid(activeTable) : []),
    [activeTable]
  );

  const mergePreviewError = useMemo(() => {
    if (selectedIndices.length <= 1) return null;
    const selected = selectedIndices.map((i) => parsed.tables[i]);
    const merged = mergeBbcodeTables(selected);
    return 'error' in merged ? merged.error : null;
  }, [parsed.tables, selectedIndices]);

  const hasContent = text.trim().length > 0;
  const ready = hasContent && !parsed.error && selectedIndices.length > 0;
  const effectiveName = (nameEdited ? categoryName : parsed.title).trim();

  const splitTargetOf = (index: number): ISplitTarget => {
    const saved = splitTargets[index];
    if (saved) {
      return {
        ...saved,
        categoryName: saved.nameEdited
          ? saved.categoryName
          : defaultSplitName(parsed, index),
      };
    }
    return {
      mode: 'new',
      categoryName: defaultSplitName(parsed, index),
      nameEdited: false,
      categoryKey: null,
      shop: null,
    };
  };

  const updateSplitTarget = (index: number, patch: Partial<ISplitTarget>) => {
    setError(null);
    setSplitTargets((prev) => {
      const current = prev[index] ?? {
        mode: 'new' as const,
        categoryName: defaultSplitName(parsed, index),
        nameEdited: false,
        categoryKey: null,
        shop: null,
      };
      return { ...prev, [index]: { ...current, ...patch } };
    });
  };

  const effectiveMode: BbcodeTargetMode =
    targetMode === 'split' && selectedIndices.length <= 1 ? 'new' : targetMode;

  const canBuild = (() => {
    if (!ready) return false;
    if (effectiveMode === 'existing')
      return !!categoryKey && !mergePreviewError;
    if (effectiveMode === 'new') {
      return !!effectiveName && !!newShop && !mergePreviewError;
    }
    return selectedIndices.every((i) => {
      const t = splitTargetOf(i);
      return t.mode === 'existing'
        ? !!t.categoryKey
        : t.categoryName.trim().length > 0 && !!(t.shop ?? newShop);
    });
  })();

  const blocker: string | null = (() => {
    if (canBuild) return null;
    if (selectedIndices.length === 0) return 'Selecione pelo menos uma tabela.';
    if (effectiveMode !== 'split' && mergePreviewError)
      return mergePreviewError;
    if (effectiveMode === 'existing') return 'Escolha a categoria de destino.';
    if (effectiveMode === 'new') {
      return effectiveName
        ? 'Escolha a seção da categoria nova.'
        : 'Dê um nome para a categoria nova.';
    }
    return 'Preencha o destino de todas as tabelas selecionadas.';
  })();

  const toggleTable = (index: number) => {
    setError(null);
    setUnchecked((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  };

  const updateText = (value: string) => {
    setText(value);
    setPreviewIndex(0);
    setUnchecked(new Set());
    setSplitTargets({});
    setError(null);
    if (!nameEdited) setCategoryName('');
  };

  const clearText = () => {
    setText('');
    setPreviewIndex(0);
    setUnchecked(new Set());
    setSplitTargets({});
    setCategoryName('');
    setNameEdited(false);
    setError(null);
  };

  const reloadCatalog = async () => {
    try {
      await onApplied();
    } catch {
      // A importação terminou; só a releitura falhou.
    }
  };

  const build = async (notice: CsvBanner = null) => {
    if (!canBuild) return;
    setPhase('building');
    setError(null);
    const body: Record<string, unknown> =
      effectiveMode === 'split'
        ? {
            bbcode: text,
            tableMode: 'split',
            existing,
            apply: false,
            targets: selectedIndices.map((idx) => {
              const t = splitTargetOf(idx);
              return t.mode === 'existing'
                ? { tableIndex: idx, categoryKey: t.categoryKey }
                : {
                    tableIndex: idx,
                    categoryName: t.categoryName.trim(),
                    shop: t.shop ?? newShop,
                  };
            }),
          }
        : {
            bbcode: text,
            tableMode: 'merge',
            tableIndices: selectedIndices,
            existing,
            apply: false,
            ...(effectiveMode === 'existing'
              ? { categoryKey }
              : { categoryName: effectiveName, shop: newShop }),
          };

    const res = await api<ICsvResponse>(
      'POST',
      '/api/items/import/bbcode',
      body,
      REQUEST_TIMEOUT_MS
    );
    if (!res.ok) {
      setError(res.error ?? 'Não foi possível montar a prévia.');
      setPhase('target');
      return;
    }
    setPreview(res.data);
    setBanner(notice);
    setSection('summary');
    setShowUnchanged(false);
    setPhase('review');
  };

  const apply = async () => {
    if (phase !== 'confirm' || !preview?.previewId) return;
    setPhase('applying');
    setError(null);
    const res = await api<ICsvResponse>(
      'POST',
      '/api/items/import/bbcode',
      { apply: true, previewId: preview.previewId },
      REQUEST_TIMEOUT_MS
    );
    const outcome = classifyCsvApply(res);
    if (outcome.kind === 'done') {
      setApplied(res.data);
      await reloadCatalog();
      setPhase('done');
      return;
    }
    if (outcome.kind === 'expired') {
      await build('expired');
      return;
    }
    if (outcome.kind === 'changed' && res.data.report) {
      setPreview(res.data);
      setBanner('changed');
      setSection('summary');
      setShowUnchanged(false);
      setPhase('review');
      return;
    }
    if (outcome.kind === 'busy' || outcome.kind === 'rejected') {
      setError(res.error);
      setPhase('review');
      return;
    }
    setPartial(res.error ?? '');
    setPhase('error');
    await reloadCatalog();
  };

  const totals = preview ? totalsOf(preview.report) : null;

  return {
    phase,
    text,
    parsed,
    selectedIndices,
    toggleTable,
    previewIndex: safePreviewIndex,
    setPreviewIndex,
    activeTable,
    grid,
    hasContent,
    ready,
    targetMode: effectiveMode,
    setTargetMode: (mode: BbcodeTargetMode) => {
      setTargetMode(mode);
      setError(null);
    },
    categoryName: nameEdited ? categoryName : parsed.title,
    setCategoryName: (value: string) => {
      setNameEdited(true);
      setCategoryName(value);
      setError(null);
    },
    effectiveName,
    newShop,
    setNewShop: (shop: string) => {
      setNewShop(shop);
      setError(null);
    },
    categoryKey,
    setCategoryKey: (key: string) => {
      setCategoryKey(key);
      setError(null);
    },
    splitTargetOf,
    updateSplitTarget,
    existing,
    setExisting,
    canBuild,
    blocker,
    error,
    partial,
    preview,
    applied,
    totals,
    banner,
    section,
    setSection,
    showUnchanged,
    setShowUnchanged,
    updateText,
    clearText,
    toInput: () => {
      setError(null);
      setPhase('input');
    },
    toTarget: () => {
      setError(null);
      setPhase('target');
    },
    review: () => void build(),
    rebuild: () => void build(null),
    openConfirm: () => {
      setError(null);
      setPhase('confirm');
    },
    closeConfirm: () => setPhase('review'),
    apply: () => void apply(),
  };
};
