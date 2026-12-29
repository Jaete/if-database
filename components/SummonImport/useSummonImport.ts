'use client';

import { useMemo, useRef, useState } from 'react';
import { useSummons } from '@/app/context/SummonsContext';
import { useTabs } from '@/app/context/TabContext';
import {
  EMPTY_SUMMON,
  isDirty,
  toDraft,
} from '@/components/SummonEditForm/draft';
import type { ISummon } from '@/db/summons/summon';
import { findSummonMatch, mergeSummonDoc } from '@/lib/summonDoc/merge';
import { parseSummonDoc } from '@/lib/summonDoc/parse';
import {
  SUMMON_DOC_LIMITS,
  type ISummonDocResult,
} from '@/lib/summonDoc/types';

const EXTENSION = /\.(?:md|markdown|txt)$/i;

async function readFile(file: File): Promise<ISummonDocResult | string> {
  if (!EXTENSION.test(file.name)) {
    return 'Escolha um arquivo .md, .markdown ou .txt.';
  }
  if (file.size > SUMMON_DOC_LIMITS.bytes) {
    return `O arquivo passa de ${SUMMON_DOC_LIMITS.bytes / 1024} KB. Quase sempre é imagem colada dentro do texto.`;
  }
  let text: string;
  try {
    text = await file.text();
  } catch {
    return 'Não consegui ler o arquivo. Escolha de novo.';
  }
  if (!text.trim()) return 'O arquivo está vazio.';
  try {
    return (
      parseSummonDoc(text) ??
      'Isto não é uma ficha de invocação: não encontrei a tabela de identidade com a linha “Nome da espécie”.'
    );
  } catch (error) {
    console.error(error);
    return 'Não consegui ler esta ficha.';
  }
}

/** Reads a sheet in the browser and opens it in the species form. */
export const useSummonImport = (onClose: () => void) => {
  const { summons, loading } = useSummons();
  const { tabs, openTab, closeTab } = useTabs<ISummon>();
  const [error, setError] = useState('');
  const [parsed, setParsed] = useState<ISummonDocResult | null>(null);
  /** A slow earlier file must not replace a later one. */
  const turn = useRef(0);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    const mine = ++turn.current;
    setError('');
    setParsed(null);
    const result = await readFile(file);
    if (mine !== turn.current) return;
    if (typeof result === 'string') setError(result);
    else setParsed(result);
  };

  // Matched against the list as it is now, which may still be arriving.
  const preview = useMemo(() => {
    if (!parsed) return null;
    const match = findSummonMatch(summons, parsed.summon.name);
    if (!match) return { match, ...parsed };
    const merged = mergeSummonDoc(parsed.summon, toDraft(match));
    return {
      match,
      summon: merged.summon,
      warnings: [...merged.warnings, ...parsed.warnings],
    };
  }, [parsed, summons]);

  const tab = preview?.match
    ? tabs.find((t) => t.mode === 'edit' && t.slug === preview.match!.slug)
    : undefined;
  const unsaved =
    !!tab?.openedData &&
    isDirty(tab.formData as ISummon, tab.openedData as ISummon);

  const open = () => {
    if (!preview || loading || unsaved) return;
    const { match, summon } = preview;
    if (match) {
      // A clean tab of the species would win over the new data.
      if (tab) closeTab(tab.id);
      openTab({
        mode: 'edit',
        slug: match.slug,
        label: `Editando: ${match.name}`,
        formData: summon,
        openedData: toDraft(match),
      });
    } else {
      openTab({
        mode: 'create',
        label: 'Nova Invocação',
        formData: summon,
        // So that closing without saving asks first.
        openedData: EMPTY_SUMMON,
      });
    }
    onClose();
  };

  return { error, preview, loading, unsaved, pick, open };
};
