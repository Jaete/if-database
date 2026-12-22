// Readable one-line summary of a ledger entry (public, pt-BR), and the same
// content as structured rows. Pure.

import { formatXp } from './xp';

interface ISummaryRecipient {
  name: string;
  xp?: number;
  gil?: number;
  items?: { name: string; qty: number }[];
}

export interface ISummaryEntry {
  kind: 'xp' | 'item';
  recipients: ISummaryRecipient[];
  reason?: string;
}

const who = (r: ISummaryRecipient) => r.name || 'Ficha removida';

const loot = (r: ISummaryRecipient) =>
  [
    ...(r.items ?? []).map((i) =>
      i.qty > 1 ? `${formatXp(i.qty)}× ${i.name}` : i.name
    ),
    ...(r.gil ? [`${formatXp(r.gil)} gil`] : []),
  ].join(', ');

export function summarizeEntry(entry: ISummaryEntry): string {
  const rs = entry.recipients;
  let text: string;
  if (entry.kind === 'xp') {
    const first = rs[0]?.xp;
    text =
      rs.every((r) => r.xp === first) && first !== undefined
        ? `+${formatXp(first)} XP: ${rs.map(who).join(', ')}`
        : rs.map((r) => `${who(r)} +${formatXp(r.xp ?? 0)} XP`).join(', ');
  } else {
    const lines = rs.map((r) => ({ who: who(r), what: loot(r) }));
    const same = lines.every((l) => l.what === lines[0]?.what);
    text =
      same && lines.length
        ? `${lines[0].what} para ${lines.map((l) => l.who).join(', ')}`
        : lines.map((l) => `${l.what} para ${l.who}`).join('; ');
  }
  return entry.reason ? `${text} — ${entry.reason}` : text;
}

export interface ISummaryRow {
  who: string;
  xp?: number;
  gil?: number;
  items?: { name: string; qty: number }[];
}

/**
 * The recipients of an entry as plain rows, for readers that must not parse
 * `summarizeEntry`. Carries exactly what the summary already says: names and
 * amounts, no ids.
 */
export function rowsOfEntry(entry: ISummaryEntry): ISummaryRow[] {
  return entry.recipients.map((r) => ({
    who: who(r),
    ...(r.xp ? { xp: r.xp } : {}),
    ...(r.gil ? { gil: r.gil } : {}),
    ...(r.items?.length
      ? { items: r.items.map((i) => ({ name: i.name, qty: i.qty })) }
      : {}),
  }));
}
