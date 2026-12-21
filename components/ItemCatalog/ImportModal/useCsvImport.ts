'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ICategoryView, IShopView } from '@/lib/itemCatalog';
import { norm } from '@/lib/itemColumns';
import { api } from '../api';
import { useNewShop } from './useNewShop';
import {
  classifyCsvApply,
  decodeAs,
  guessedColumn,
  initialChoices,
  needsNewShop,
  problemOf,
  readSheet,
  requestBodyOf,
  sizeLabel,
  tooBig,
  toBase64,
  totalsOf,
  unresolved,
  valuesOf,
  type CsvChoice,
  type CsvChoices,
  type CsvEncoding,
  type CsvExisting,
  type CsvMode,
  type ICsvProblem,
  type ICsvResponse,
  type ICsvValue,
} from './csvFlow';

export type CsvPhase =
  | 'file'
  | 'target'
  | 'building'
  | 'review'
  | 'confirm'
  | 'applying'
  | 'done'
  | 'error';

export type CsvSection = 'summary' | 'items' | 'columns' | 'warnings';

// A prévia refeita sem o usuário pedir: avisa no topo do Resumo.
export type CsvBanner = 'expired' | 'changed' | null;

export type CsvColumnChoice =
  { kind: 'auto' } | { kind: 'none' } | { kind: 'header'; header: string };

export interface ICsvSource {
  kind: 'file' | 'paste' | null;
  name: string;
  size: number;
  bytes: Uint8Array | null;
  encoding: CsvEncoding;
  // Texto decodificado (arquivo) ou colado.
  text: string;
  // Passou de 1 MB: nem foi lido.
  big: boolean;
}

const NO_SOURCE: ICsvSource = {
  kind: null,
  name: '',
  size: 0,
  bytes: null,
  encoding: 'auto',
  text: '',
  big: false,
};

// A prévia e a gravação são uma requisição só, mas o servidor compara com o
// catálogo inteiro.
const REQUEST_TIMEOUT_MS = 120_000;
const PROBE_DELAY_MS = 300;

interface IProbe {
  // Assinatura das entradas que geraram a resposta.
  sig: string;
  status: 'loading' | 'ready' | 'error';
  data: ICsvResponse | null;
  problem: ICsvProblem | null;
}

/** Uma chamada à rota da planilha, com o erro já traduzido para a tela. */
const request = async (
  body: Record<string, unknown>
): Promise<
  | { ok: true; data: ICsvResponse }
  | { ok: false; problem: ICsvProblem; data: Partial<ICsvResponse> }
> => {
  const res = await api<ICsvResponse & { headers?: string[] }>(
    'POST',
    '/api/items/import/csv',
    body,
    REQUEST_TIMEOUT_MS
  );
  if (res.ok) return { ok: true, data: res.data };
  return {
    ok: false,
    data: res.data,
    problem: problemOf(
      res.data.reason ?? (res.status === 0 ? 'network' : 'internal'),
      res.error ?? 'Não foi possível concluir. Tente de novo.',
      res.data.headers
    ),
  };
};

interface IArgs {
  mode: CsvMode;
  categories: ICategoryView[];
  shops: IShopView[];
  // A seção aberta no catálogo: já vem marcada para as categorias novas.
  initialShop?: string | null;
  // A categoria do atalho: já vem marcada (e dá para trocar).
  initialCategoryKey: string | null;
  // Depois de gravar: relê o catálogo.
  onApplied: () => void | Promise<void>;
}

/**
 * Os passos da importação por planilha: lê o arquivo (ou o texto colado),
 * resolve a(s) categoria(s), monta a prévia (sem gravar), confirma e grava.
 * A prévia fica guardada no servidor por um instante, e "Aplicar" grava
 * exatamente o que foi visto.
 */
export const useCsvImport = ({
  mode: initialMode,
  categories,
  shops,
  initialShop,
  initialCategoryKey,
  onApplied,
}: IArgs) => {
  const [newShop, setNewShop] = useNewShop(shops, initialShop);
  const [mode, setMode] = useState<CsvMode>(initialMode);
  const [phase, setPhase] = useState<CsvPhase>('file');
  const [source, setSource] = useState<ICsvSource>(NO_SOURCE);
  // Muda a cada arquivo/texto novo: entra na assinatura da prévia.
  const [sourceVersion, setSourceVersion] = useState(0);
  const [existing, setExisting] = useState<CsvExisting>('update');
  const [categoryKey, setCategoryKey] = useState<string | null>(
    initialCategoryKey
  );
  const [blankKey, setBlankKey] = useState<string | null>(null);
  const [columnChoice, setColumnChoice] = useState<CsvColumnChoice>({
    kind: 'auto',
  });
  const [overrides, setOverrides] = useState<CsvChoices>({});
  const [columnMap, setColumnMap] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<ICsvProblem | null>(null);
  // Erro que não derruba a tela (sessão, conexão, outra importação).
  const [error, setError] = useState<string | null>(null);
  const [partial, setPartial] = useState<string | null>(null);
  const [probe, setProbe] = useState<IProbe | null>(null);
  const [preview, setPreview] = useState<ICsvResponse | null>(null);
  const [applied, setApplied] = useState<ICsvResponse | null>(null);
  const [banner, setBanner] = useState<CsvBanner>(null);
  const [section, setSection] = useState<CsvSection>('summary');
  const [showUnchanged, setShowUnchanged] = useState(false);
  const probeRun = useRef(0);

  // ── Leitura do arquivo ────────────────────────────────────────────────
  const text = source.big ? '' : source.text;
  const sheet = useMemo(() => readSheet(text, mode), [text, mode]);
  const fileProblem: ICsvProblem | null = source.big
    ? problemOf(
        'too-large',
        `O arquivo tem ${sizeLabel(source.size)}; o limite é 1 MB.`
      )
    : sheet.problem;
  const ready = source.kind !== null && !fileProblem && sheet.grid.length > 1;

  const touchSource = (next: ICsvSource) => {
    setSource(next);
    setSourceVersion((v) => v + 1);
    setProblem(null);
    setError(null);
    setProbe(null);
    setOverrides({});
    setColumnMap({});
    setColumnChoice({ kind: 'auto' });
    setBlankKey(null);
  };

  const pickFile = async (file: File) => {
    if (tooBig(file.size)) {
      touchSource({
        ...NO_SOURCE,
        kind: 'file',
        name: file.name,
        size: file.size,
        big: true,
      });
      return;
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    touchSource({
      kind: 'file',
      name: file.name,
      size: file.size,
      bytes,
      encoding: 'auto',
      text: decodeAs(bytes, 'auto'),
      big: false,
    });
  };

  const setPaste = (value: string) => {
    const size = new Blob([value]).size;
    touchSource({
      ...NO_SOURCE,
      kind: value === '' ? null : 'paste',
      text: value,
      size,
      big: tooBig(size),
    });
  };

  const setEncoding = (encoding: CsvEncoding) => {
    if (source.kind !== 'file' || !source.bytes) return;
    touchSource({
      ...source,
      encoding,
      text: decodeAs(source.bytes, encoding),
    });
  };

  const clearSource = () => touchSource(NO_SOURCE);

  // "Importar como vários itens" no erro do modo um item: segue com o arquivo.
  const switchToMany = () => {
    setMode('many');
    setProblem(null);
    setProbe(null);
  };

  // ── Categoria(s) ──────────────────────────────────────────────────────
  const headers = sheet.grid[0] ?? [];
  const guessed = useMemo(
    () => (mode === 'many' ? guessedColumn(sheet.grid, categories) : null),
    [mode, sheet.grid, categories]
  );
  // Índice da coluna de categoria em uso; `null` = nenhuma.
  const columnIndex =
    mode !== 'many'
      ? null
      : columnChoice.kind === 'none'
        ? null
        : columnChoice.kind === 'header'
          ? headers.findIndex((h) => norm(h) === norm(columnChoice.header))
          : guessed;
  const usesColumn = columnIndex !== null && columnIndex >= 0;
  // Sem coluna adivinhada e sem escolha: a pessoa ainda tem de decidir.
  const columnUnset =
    mode === 'many' && columnChoice.kind === 'auto' && guessed === null;

  const values: ICsvValue[] = useMemo(
    () =>
      usesColumn && columnIndex !== null
        ? valuesOf(sheet.grid, columnIndex, categories)
        : [],
    [usesColumn, columnIndex, sheet.grid, categories]
  );
  const choices: CsvChoices = useMemo(
    () => ({ ...initialChoices(values), ...overrides }),
    [values, overrides]
  );
  const pending = unresolved(values, choices);
  const needsShop = usesColumn && needsNewShop(values, choices);

  const choose = (value: string, choice: CsvChoice | undefined) =>
    setOverrides((current) => ({ ...current, [norm(value)]: choice }));

  // Sem coluna de categoria mas com uma que o servidor adivinharia: o corpo
  // manda cada valor dela para o destino, para valer a escolha "Nenhuma".
  const forceAll: ICsvValue[] | undefined =
    mode === 'many' && !usesColumn && guessed !== null
      ? valuesOf(sheet.grid, guessed, categories)
      : undefined;

  const columnHeader =
    usesColumn && columnIndex !== null ? headers[columnIndex] : null;

  const canBuild =
    ready &&
    (mode === 'single'
      ? !!categoryKey
      : columnUnset
        ? false
        : usesColumn
          ? pending.length === 0 && (!needsShop || !!newShop)
          : !!categoryKey);

  // O que impede "Revisar" no passo da categoria, em palavras.
  const blocker: string | null = canBuild
    ? null
    : mode === 'single'
      ? 'Escolha a categoria do item.'
      : columnUnset
        ? 'Escolha a coluna da categoria, ou “Nenhuma”.'
        : usesColumn && pending.length > 0
          ? `Escolha a categoria de “${pending.map((v) => v.value).join('”, “')}” para continuar.`
          : usesColumn && needsShop && !newShop
            ? 'Escolha a seção das categorias novas.'
            : !usesColumn && !categoryKey
              ? 'Escolha a categoria das linhas.'
              : null;

  const bodyFor = () =>
    requestBodyOf({
      mode,
      ...(source.kind === 'file' && source.bytes && source.encoding === 'auto'
        ? { csvBase64: toBase64(source.bytes) }
        : { csv: source.text }),
      existing,
      categoryKey: mode === 'many' && usesColumn ? blankKey : categoryKey,
      categoryColumn: columnHeader,
      values: usesColumn ? values : undefined,
      choices,
      forceAll,
      columnMap,
      newCategoryShop: needsShop ? newShop : null,
    });

  const signature = JSON.stringify([
    sourceVersion,
    mode,
    existing,
    categoryKey,
    blankKey,
    columnHeader,
    usesColumn,
    choices,
    columnMap,
    needsShop ? newShop : null,
  ]);

  // Enquanto a pessoa escolhe a categoria, a prévia já é montada em segundo
  // plano: dela vêm o casamento das colunas e a contagem de itens que já
  // existem. "Revisar" a reaproveita se nada mudou.
  // O corpo é montado na hora (o arquivo pode ter 1 MB): o efeito só depende
  // da assinatura, que resume todas as entradas.
  const bodyRef = useRef(bodyFor);
  useEffect(() => {
    bodyRef.current = bodyFor;
  });
  useEffect(() => {
    if (phase !== 'target' || !canBuild) return;
    const run = ++probeRun.current;
    const timer = setTimeout(async () => {
      setProbe({
        sig: signature,
        status: 'loading',
        data: null,
        problem: null,
      });
      const out = await request({ ...bodyRef.current(), apply: false });
      if (run !== probeRun.current) return;
      setProbe(
        out.ok
          ? { sig: signature, status: 'ready', data: out.data, problem: null }
          : {
              sig: signature,
              status: 'error',
              data: null,
              problem: out.problem,
            }
      );
    }, PROBE_DELAY_MS);
    return () => {
      clearTimeout(timer);
      probeRun.current += 1;
    };
  }, [phase, canBuild, signature]);

  const probeNow = probe && probe.sig === signature ? probe : null;

  // ── Prévia ────────────────────────────────────────────────────────────
  const showPreview = (data: ICsvResponse, notice: CsvBanner) => {
    setPreview(data);
    setBanner(notice);
    setSection('summary');
    setShowUnchanged(false);
    setPhase('review');
  };

  const fail = (out: ICsvProblem, back: 'file' | 'target') => {
    if (out.scope === 'general') {
      setError(out.text);
      setPhase(back);
    } else {
      setProblem(out);
      setPhase(out.scope === 'file' ? 'file' : 'target');
    }
  };

  const build = async (notice: CsvBanner = null, fresh = false) => {
    setPhase('building');
    setError(null);
    setProblem(null);
    const cached = probeNow?.status === 'ready' ? probeNow.data : null;
    let data: ICsvResponse | null = notice === null && !fresh ? cached : null;
    if (!data) {
      const out = await request({ ...bodyFor(), apply: false });
      if (!out.ok) {
        fail(out.problem, 'target');
        return;
      }
      data = out.data;
    }
    if (!data.previewId || !data.report.canApply) {
      // Sobrou categoria sem decisão: volta ao passo para resolver.
      setProbe({ sig: signature, status: 'ready', data, problem: null });
      setProblem(
        problemOf(
          'pending-categories',
          data.report.pending.map((p) => p.message).join(' ') ||
            'Falta resolver categorias.'
        )
      );
      setPhase('target');
      return;
    }
    showPreview(data, notice);
  };

  const reloadCatalog = async () => {
    try {
      await onApplied();
    } catch {
      // O catálogo só não atualizou agora; a importação em si já terminou.
    }
  };

  const apply = async () => {
    if (phase !== 'confirm' || !preview?.previewId) return;
    setPhase('applying');
    setError(null);
    const res = await api<ICsvResponse>(
      'POST',
      '/api/items/import/csv',
      { apply: true, previewId: preview.previewId },
      REQUEST_TIMEOUT_MS
    );
    const outcome = classifyCsvApply(res);
    if (outcome.kind === 'done') {
      setApplied(res.data);
      // O catálogo recarrega antes da conclusão: "Abrir" já acha a categoria.
      await reloadCatalog();
      setPhase('done');
      return;
    }
    if (outcome.kind === 'expired') {
      // A prévia guardada se foi: monta de novo e volta a ela, com o aviso.
      await build('expired');
      return;
    }
    if (outcome.kind === 'changed' && res.data.report) {
      // Nada foi gravado; o servidor já mandou o plano novo. Sem `previewId`
      // ele ainda não pode ser aplicado: resolve as pendências antes.
      if (!res.data.previewId || !res.data.report.canApply) {
        setProbe({
          sig: signature,
          status: 'ready',
          data: res.data,
          problem: null,
        });
        setProblem(
          problemOf(
            'pending-categories',
            'O catálogo mudou desde a prévia e sobrou categoria para resolver. Nada foi gravado.'
          )
        );
        setPhase('target');
        return;
      }
      showPreview(res.data, 'changed');
      return;
    }
    if (outcome.kind === 'busy' || outcome.kind === 'rejected') {
      setError(res.error);
      setPhase('review');
      return;
    }
    setPartial(res.error ?? '');
    setPhase('error');
    // Parte pode ter entrado: o catálogo atrás do modal precisa refletir.
    await reloadCatalog();
  };

  const totals = preview ? totalsOf(preview.report) : null;

  return {
    mode,
    phase,
    source,
    sheet,
    fileProblem,
    ready,
    problem,
    error,
    partial,
    pickFile: (file: File) => void pickFile(file),
    setPaste,
    setEncoding,
    clearSource,
    switchToMany,
    existing,
    setExisting: (value: CsvExisting) => {
      setExisting(value);
      setProblem(null);
    },
    categoryKey,
    setCategoryKey: (key: string | null) => {
      setCategoryKey(key);
      setColumnMap({});
      setProblem(null);
    },
    blankKey,
    setBlankKey,
    columnChoice,
    setColumnChoice: (value: CsvColumnChoice) => {
      setColumnChoice(value);
      setOverrides({});
      setProblem(null);
    },
    columnIndex: usesColumn ? columnIndex : null,
    columnUnset,
    guessed,
    values,
    choices,
    choose,
    pending,
    needsShop,
    newShop,
    setNewShop: (shop: string) => {
      setNewShop(shop);
      setProblem(null);
    },
    columnMap,
    setColumn: (header: string, id: string) =>
      setColumnMap((current) => ({ ...current, [header]: id })),
    canBuild,
    blocker,
    probe: probeNow,
    preview,
    applied,
    totals,
    banner,
    section,
    setSection,
    showUnchanged,
    setShowUnchanged,
    toFile: () => {
      setProblem(null);
      setPhase('file');
    },
    toTarget: () => {
      setProblem(null);
      setError(null);
      setPhase('target');
    },
    review: () => void build(),
    // Monta de novo com o mesmo arquivo e as mesmas escolhas.
    rebuild: () => void build(null, true),
    openConfirm: () => {
      setError(null);
      setPhase('confirm');
    },
    closeConfirm: () => setPhase('review'),
    apply: () => void apply(),
  };
};
