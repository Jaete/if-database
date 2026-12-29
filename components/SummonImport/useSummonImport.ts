'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useSummons } from '@/app/context/SummonsContext';
import { useTabs } from '@/app/context/TabContext';
import {
  EMPTY_SUMMON,
  isDirty,
  toEditable,
} from '@/components/SummonEditForm/draft';
import type { ISummon, ISummonView, TUse } from '@/db/summons/summon';
import { slugify } from '@/lib/raceDoc/text';
import { USE_LABELS, usesOf } from '@/lib/summon/uses';
import { linkDoc, type IDocCatalogs } from '@/lib/summonDoc/link';
import { findSummonMatch, mergeSummonDoc } from '@/lib/summonDoc/merge';
import { parseSpeciesDoc } from '@/lib/summonDoc/species';
import {
  SUMMON_DOC_LIMITS,
  type ISummonDocResult,
} from '@/lib/summonDoc/types';

const EXTENSION = /\.(?:md|markdown|txt)$/i;

/** Null when the list cannot be read: what depends on it says so. */
async function listOf<T>(url: string, key?: string): Promise<T[] | undefined> {
  try {
    const response = await fetch(url);
    if (!response.ok) return undefined;
    const body = await response.json();
    const list = key ? body?.[key] : body;
    return Array.isArray(list) ? list : undefined;
  } catch {
    return undefined;
  }
}

interface ILookups extends IDocCatalogs {
  /** Species of the other catalog, which this screen does not list. */
  elsewhere?: ISummonView[];
}

async function readLookups(
  doc: ISummonDocResult,
  other: TUse
): Promise<ILookups> {
  const [elsewhere, monsters, items] = await Promise.all([
    listOf<ISummonView>(`/api/${other}s`),
    doc.refs
      ? listOf<{ _id: string; name: string }>('/api/monsters?view=index')
      : undefined,
    doc.refs
      ? listOf<{ slug: string; name: string }>('/api/items', 'items')
      : undefined,
  ]);
  return { elsewhere, monsters, items };
}

async function readFile(
  file: File,
  use: TUse
): Promise<ISummonDocResult | string> {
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
      parseSpeciesDoc(text) ??
      `Isto não é uma ficha de ${use === 'animal' ? 'animal' : 'invocação'}: não encontrei a tabela de identidade com a linha “Nome da espécie”.`
    );
  } catch (error) {
    console.error(error);
    return 'Não consegui ler esta ficha.';
  }
}

/** Reads a sheet in the browser and opens it in the species form. */
export const useSummonImport = (onClose: () => void) => {
  const { summons, loading, use, reload } = useSummons();
  const { tabs, openTab, closeTab } = useTabs<ISummon>();
  const [error, setError] = useState('');
  const [parsed, setParsed] = useState<ISummonDocResult | null>(null);
  const [lookups, setLookups] = useState<ILookups | null>(null);
  /** A slow earlier file must not replace a later one. */
  const turn = useRef(0);

  // The sheet is merged over the species as stored now.
  useEffect(() => {
    reload();
  }, [reload]);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    const mine = ++turn.current;
    setError('');
    setParsed(null);
    setLookups(null);
    const result = await readFile(file, use);
    if (mine !== turn.current) return;
    if (typeof result === 'string') setError(result);
    else setParsed(result);
  };

  useEffect(() => {
    if (!parsed) return;
    let live = true;
    readLookups(parsed, use === 'animal' ? 'summon' : 'animal').then(
      (found) => live && setLookups(found)
    );
    return () => {
      live = false;
    };
  }, [parsed, use]);

  // Matched against the list as it is now, which may still be arriving.
  const preview = useMemo(() => {
    if (!parsed || !lookups) return null;
    const linked = linkDoc(parsed, lookups);
    const match = findSummonMatch(summons, linked.summon.name);
    if (!match) {
      const slug = slugify(linked.summon.name);
      const other = lookups.elsewhere?.find(
        (s) => !!slug && (s.slug === slug || slugify(s.name) === slug)
      );
      // A new species is only accepted by a catalog it belongs to.
      const home = usesOf(linked.summon);
      const refused = other
        ? `“${other.name}” já está cadastrada em ${USE_LABELS[usesOf(other)[0]]}. Importe a ficha por aquela tela.`
        : home.includes(use)
          ? undefined
          : `Esta ficha é de ${USE_LABELS[home[0]]}. Importe por aquela tela.`;
      return { match, refused, ...linked };
    }
    const merged = mergeSummonDoc(
      linked.summon,
      toEditable(match),
      linked.refs
    );
    return {
      match,
      refused: undefined,
      summon: merged.summon,
      warnings: [...merged.warnings, ...linked.warnings],
    };
  }, [parsed, lookups, summons, use]);

  const tab = preview?.match
    ? tabs.find((t) => t.mode === 'edit' && t.slug === preview.match!.slug)
    : undefined;
  const unsaved =
    !!tab?.openedData &&
    isDirty(tab.formData as ISummon, tab.openedData as ISummon);

  const open = () => {
    if (!preview || preview.refused || loading || unsaved) return;
    const { match, summon } = preview;
    if (match) {
      // A clean tab of the species would win over the new data.
      if (tab) closeTab(tab.id);
      openTab({
        mode: 'edit',
        slug: match.slug,
        label: `Editando: ${match.name}`,
        formData: summon,
        openedData: toEditable(match),
      });
    } else {
      openTab({
        mode: 'create',
        label: use === 'animal' ? 'Novo Animal' : 'Nova Invocação',
        formData: summon,
        // So that closing without saving asks first.
        openedData: EMPTY_SUMMON,
      });
    }
    onClose();
  };

  return { use, error, preview, loading, unsaved, pick, open };
};
