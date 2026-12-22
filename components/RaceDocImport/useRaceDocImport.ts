'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { IApplyResult, IRaceDocPreview } from '@/services/raceDoc.service';
import type { IRaceDocIssue } from '@/lib/raceDoc/types';
import type { IRaceConflict } from '@/services/raceDoc.service';
import { artLabel } from '@/lib/raceExternalArt';
import { useArtQueue } from '@/hooks/useArtQueue';

export type TStep = 'src' | 'pv' | 'arts';

export type TSourceState =
  'idle' | 'reading' | 'net' | 'forbidden' | 'big' | 'bad';

export interface ISource {
  name: string;
  size: number;
  lines: number;
  text: string;
}

/** A failed save, keyed by the server's `reason`. */
export interface IApplyError {
  reason: string;
  message: string;
}

export const MAX_BYTES = 512 * 1024;

const ACCEPTED = /\.(md|markdown|txt)$/i;
const ACCEPTED_TYPES = ['text/markdown', 'text/plain', 'text/x-markdown', ''];

const JSON_HEADERS = { 'Content-Type': 'application/json' };

const sourceOf = (name: string, text: string, size: number): ISource => ({
  name,
  size,
  lines: text ? text.split('\n').length : 0,
  text,
});

interface IErrorBody {
  error?: string;
  reason?: string;
  issues?: IRaceDocIssue[];
  affected?: IRaceConflict['affected'];
}

const readBody = async (res: Response): Promise<IErrorBody> =>
  ((await res.json().catch(() => ({}))) as IErrorBody) ?? {};

/**
 * Steps and calls of the race document import: read the document, preview it
 * (never writes), confirm, then convert the arts. All the rules live on the
 * server; this only sequences the calls and keeps what the screens show.
 */
export function useRaceDocImport() {
  const router = useRouter();
  const [step, setStep] = useState<TStep>('src');
  const [state, setState] = useState<TSourceState>('idle');
  const [message, setMessage] = useState('');
  const [problems, setProblems] = useState<IRaceDocIssue[]>([]);
  const [pasted, setPasted] = useState('');
  const [source, setSource] = useState<ISource | null>(null);
  const [preview, setPreview] = useState<IRaceDocPreview | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [applyError, setApplyError] = useState<IApplyError | null>(null);
  const [result, setResult] = useState<IApplyResult | null>(null);
  const abort = useRef<AbortController | null>(null);
  const queue = useArtQueue();

  const fail = (next: TSourceState, text = '', list: IRaceDocIssue[] = []) => {
    setState(next);
    setMessage(text);
    setProblems(list);
  };

  /** Sends the text for a dry run and moves to the preview when it reads. */
  const analyze = async (doc: ISource) => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setSource(doc);
    setConfirmed(false);
    setApplyError(null);
    fail('reading');
    try {
      await requestPreview(doc, controller);
    } catch {
      // Cancelled or replaced: stay quiet. Anything else is a network failure.
      if (!controller.signal.aborted) fail('net');
    }
  };

  const requestPreview = async (doc: ISource, controller: AbortController) => {
    const res = await fetch('/api/races/import/doc', {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify({ markdown: doc.text, dryRun: true }),
      signal: controller.signal,
    });
    if (res.status === 401 || res.status === 403) {
      const body = await readBody(res);
      fail('forbidden', body.error ?? '');
      return;
    }
    if (res.status === 413) {
      fail('big');
      return;
    }
    if (!res.ok) {
      const body = await readBody(res);
      fail('bad', body.error ?? 'Não consegui ler o documento.');
      return;
    }
    const body = (await res.json()) as IRaceDocPreview;
    if (controller.signal.aborted) return;
    if (!body.data) {
      fail(
        'bad',
        'Não achei a raça principal neste documento.',
        body.issues.filter((i) => i.level === 'error')
      );
      return;
    }
    setPreview(body);
    fail('idle');
    setStep('pv');
    window.scrollTo({ top: 0 });
  };

  const readFile = async (file: File) => {
    const typeOk = ACCEPTED_TYPES.includes(file.type);
    if (!ACCEPTED.test(file.name) && !typeOk) {
      setSource(sourceOf(file.name, '', file.size));
      fail('bad', 'O leitor só entende texto: .md, .markdown ou .txt.');
      return;
    }
    if (file.size > MAX_BYTES) {
      setSource(sourceOf(file.name, '', file.size));
      fail('big');
      return;
    }
    fail('reading');
    let text: string;
    try {
      text = await file.text();
    } catch {
      setSource(sourceOf(file.name, '', file.size));
      fail('bad', 'Não consegui abrir o arquivo.');
      return;
    }
    await analyze(sourceOf(file.name, text, file.size));
  };

  const readPasted = async () => {
    const size = new Blob([pasted]).size;
    if (size > MAX_BYTES) {
      setSource(sourceOf('Texto colado', '', size));
      fail('big');
      return;
    }
    await analyze(sourceOf('Texto colado', pasted, size));
  };

  const retry = () => (source ? analyze(source) : undefined);

  const cancel = () => {
    abort.current?.abort();
    setSource(null);
    fail('idle');
  };

  /** Back to the document step; the preview is gone, the pasted text stays. */
  const backToSource = () => {
    setStep('src');
    setPreview(null);
    setConfirmed(false);
    setApplyError(null);
    fail('idle');
    window.scrollTo({ top: 0 });
  };

  const clearSource = () => {
    setSource(null);
    fail('idle');
  };

  const apply = async () => {
    const data = preview?.data;
    if (!source || !data || saving) return;
    const conflict = preview.conflict;
    setSaving(true);
    setApplyError(null);
    let res: Response;
    try {
      res = await fetch('/api/races/import/doc', {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({
          markdown: source.text,
          mode: conflict ? 'replace' : 'create',
          expectedSlug: data.slug,
          ...(conflict ? { expectedUpdatedAt: conflict.updatedAt } : {}),
          // A forum race stops being re-read by the forum once replaced.
          ...(conflict && !conflict.managed && confirmed
            ? { confirmForumConversion: true }
            : {}),
        }),
      });
    } catch {
      setSaving(false);
      setApplyError({
        reason: 'network',
        message:
          'Sem conexão com o servidor: não foi possível confirmar se a raça foi gravada. Gere a prévia de novo; se ela já existir, o sistema avisa e nada é duplicado.',
      });
      return;
    }
    if (!res.ok) {
      const body = await readBody(res);
      setSaving(false);
      if (body.reason === 'orphans' && body.affected && preview.conflict) {
        setPreview({
          ...preview,
          conflict: { ...preview.conflict, affected: body.affected },
        });
      }
      if (body.reason === 'invalid-document' && body.issues) {
        setPreview({ ...preview, issues: body.issues });
      }
      const reason = body.reason ?? 'unknown';
      setApplyError({
        reason,
        message:
          reason === 'exists'
            ? 'Já existe uma raça com este endereço. Gere a prévia de novo: ela passa a oferecer Substituir.'
            : (body.error ?? 'Não consegui gravar a raça.'),
      });
      return;
    }
    const done = (await res.json()) as IApplyResult;
    setSaving(false);
    setResult(done);
    setStep('arts');
    window.scrollTo({ top: 0 });
    // Only `convertible` arts enter the queue; the rest stay external.
    const jobs = done.pendingImages.map((image) => ({
      ...image,
      label: artLabel(image.where, data),
    }));
    if (jobs.length > 0) void queue.start(done.slug, jobs);
  };

  const openRace = () => {
    if (result) router.push(`/races/${result.slug}`);
  };

  return {
    step,
    state,
    message,
    problems,
    pasted,
    setPasted,
    source,
    preview,
    confirmed,
    setConfirmed,
    saving,
    applyError,
    result,
    queue,
    readFile,
    readPasted,
    retry,
    cancel,
    clearSource,
    backToSource,
    apply,
    openRace,
  };
}
