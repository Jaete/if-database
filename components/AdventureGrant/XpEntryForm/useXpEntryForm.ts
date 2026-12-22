'use client';

import { useState } from 'react';
import type { ILedgerEntryView } from '@/services/adventure.service';
import type { IReceiptLine } from '@/lib/adventureFinish';
import {
  buildXpBody,
  describeXpChange,
  xpFromEntry,
  xpValues,
} from '@/lib/adventureGrantForm';
import type { ILedgerInput } from '@/lib/adventureLedger';
import { REASON_MAX } from '@/lib/adventureLedger';
import type { IGrantParticipant, SaveResult } from '../useAdventureGrant';

export type XpMode = 'source' | 'free';

const autoReason = (lines: IReceiptLine[]) =>
  lines
    .map((l) => l.line)
    .join(', ')
    .slice(0, REASON_MAX);

export function useXpEntryForm({
  post,
  only,
  people,
  editing,
  save,
  onSaved,
}: {
  post: number;
  only: string;
  people: IGrantParticipant[];
  editing: ILedgerEntryView | null;
  save: (
    body: ILedgerInput,
    target: ILedgerEntryView | null
  ) => Promise<SaveResult>;
  onSaved: (entry: ILedgerEntryView) => void;
}) {
  const known = new Set(people.map((p) => p.id));
  const [mode, setMode] = useState<XpMode>(editing ? 'free' : 'source');
  const [selected, setSelected] = useState<string[]>(() => {
    if (editing) {
      return editing.recipients
        .map((r) => r.playerId)
        .filter((id) => known.has(id));
    }
    const mine = people.find((p) => p.id === only && !p.blocked);
    return mine ? [mine.id] : people.filter((p) => !p.blocked).map((p) => p.id);
  });
  const [lines, setLines] = useState<IReceiptLine[]>([]);
  const [free, setFree] = useState<Record<string, string>>(() =>
    editing
      ? Object.fromEntries(
          Object.entries(xpFromEntry(editing)).map(([id, n]) => [id, String(n)])
        )
      : {}
  );
  const [reason, setReasonText] = useState(editing?.reason ?? '');
  const [touched, setTouched] = useState(!!editing);
  const [attempted, setAttempted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const marked = people.filter((p) => selected.includes(p.id) && !p.blocked);
  const built = buildXpBody({
    mode,
    people: marked,
    lines,
    free,
    reason,
    forumPostId: editing ? undefined : post,
  });
  const { values, errors } = xpValues({ mode, people: marked, lines, free });

  const toggle = (id: string) =>
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );

  const changeLines = (next: IReceiptLine[]) => {
    setLines(next);
    if (!touched) setReasonText(autoReason(next));
  };

  const total = marked.reduce((sum, p) => sum + (values[p.id] ?? 0), 0);
  const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? '';
  const change = editing
    ? describeXpChange(xpFromEntry(editing), values, nameOf)
    : '';

  const submit = async () => {
    setAttempted(true);
    setError('');
    if (!built.ok) return;
    setSaving(true);
    const res = await save(built.value, editing);
    setSaving(false);
    if (res.ok) onSaved(res.entry);
    else setError(res.error);
  };

  return {
    mode,
    setMode,
    selected,
    toggle,
    selectAll: () =>
      setSelected(people.filter((p) => !p.blocked).map((p) => p.id)),
    selectNone: () => setSelected([]),
    marked,
    lines,
    addLine: (line: IReceiptLine) => changeLines([...lines, line]),
    removeLine: (index: number) =>
      changeLines(lines.filter((_, at) => at !== index)),
    free,
    setFree: (id: string, text: string) =>
      setFree((prev) => ({ ...prev, [id]: text })),
    reason,
    setReason: (text: string) => {
      setTouched(true);
      setReasonText(text);
    },
    values,
    errors,
    total,
    change,
    built,
    attempted,
    saving,
    error,
    submit,
    // The reason blocks the submit only once the narrator tried.
    reasonInvalid: attempted && reason.trim() === '',
  };
}
