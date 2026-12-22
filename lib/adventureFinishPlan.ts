// The plan of a finish, before it is sent (no database, no React): what each
// character will receive from the closing, the ledger, the free bonus and the
// mission gil, with the validation of what the narrator typed. The totals come
// from `participantTotals`, the same function the server runs, so the receipt
// shows exactly what will be delivered.

import {
  BONUS_REASON_MAX,
  GROUP_GIL_MAX,
  GROUP_XP_MAX,
  buildFullFinishBody,
  receiptValue,
} from './adventureFinish';
import type {
  IFinishBody,
  IReceiptLine,
  IReceiptTarget,
} from './adventureFinish';
import { ledgerSeal, participantTotals } from './adventureLedger';
import type { ILedgerEntryLike } from './adventureLedger';
import { formatXp } from './xp';

/** What is typed for one character's free bonus (a key means "open"). */
export interface IBonusDraft {
  xp: string;
  reason: string;
}

export interface IPlanPerson {
  id: string;
  name: string;
  /** XP of the closing (the receipt lines at this character's level). */
  closing: number;
  /** XP of the open ledger entries. */
  ledgerXp: number;
  bonus: { open: boolean; xp: number; xpError?: string; reasonError?: string };
  xpTotal: number;
  xpError?: string;
  items: { name: string; qty: number }[];
  ledgerGil: number;
  /** Mission gil (the group's, or the typed one when adjusted). */
  missionGil: number;
  gilAdjusted: boolean;
  gilTotal: number;
  gilError?: string;
  invalid: boolean;
}

export interface IFinishPlan {
  people: IPlanPerson[];
  invalid: boolean;
  /** Error of the group mission gil field. */
  gilAllError?: string;
  totals: {
    xp: number;
    gil: number;
    items: number;
    itemKinds: number;
    ledgerXp: number;
    bonusXp: number;
    bonusCount: number;
    gilAdjusted: number;
    /** Open entries that carry items or gil. */
    itemEntries: number;
  };
  range: { min: number; max: number };
  /** Anything at all is delivered (XP, items or gil). */
  hasRewards: boolean;
}

const whole = (text: string): number | null => {
  const s = text.trim().replace(/\./g, '');
  return /^\d+$/.test(s) ? Number(s) : null;
};

/** Typed gil: empty counts as none; whole number up to the cap. */
export function parseGilText(text: string): { n: number } | { err: string } {
  if (text.trim() === '') return { n: 0 };
  const n = whole(text);
  if (n === null) return { err: 'Só inteiros, sem sinal.' };
  if (n > GROUP_GIL_MAX) {
    return { err: `O máximo é ${formatXp(GROUP_GIL_MAX)} gil.` };
  }
  return { n };
}

type Parsed =
  | { skip: true }
  | { xp: number; reason: string; xpError?: string; reasonError?: string };

function parseBonusDraft(d: IBonusDraft, name: string): Parsed {
  const xpText = d.xp.trim();
  const reason = d.reason.trim();
  // An open row with nothing typed is no bonus (it cannot block the finish).
  if (xpText === '' && reason === '') return { skip: true };
  const n = whole(xpText);
  const first = name.split(' ')[0];
  let xpError: string | undefined;
  if (n === null || n < 1)
    xpError = 'Informe o bônus: um inteiro de 1 em diante.';
  else if (n > GROUP_XP_MAX) {
    xpError = `O máximo é ${formatXp(GROUP_XP_MAX)} XP.`;
  }
  let reasonError: string | undefined;
  if (!reason) {
    reasonError = `Diga o motivo do bônus de ${first}. Aparece no diário da ficha.`;
  } else if (reason.length > BONUS_REASON_MAX) {
    reasonError = `O motivo tem no máximo ${BONUS_REASON_MAX} caracteres.`;
  }
  return { xp: n ?? 0, reason, xpError, reasonError };
}

export interface IPlanArgs {
  targets: IReceiptTarget[];
  lines: IReceiptLine[];
  ledger: ILedgerEntryLike[];
  bonus: Record<string, IBonusDraft>;
  /** Mission gil of the group, as typed. */
  gilAll: string;
  /** Typed mission gil per character; a key means "adjusted". */
  gilAdjust: Record<string, string>;
}

/** Everything the receipt screen shows, and whether it can be sent. */
export function planFinish(args: IPlanArgs): IFinishPlan {
  const { targets, lines, ledger } = args;
  const gilAll = parseGilText(args.gilAll);
  const gilAllError = 'err' in gilAll ? gilAll.err : undefined;

  const bonus: Record<string, { xp: number; reason: string }> = {};
  const parsedBonus = new Map<string, Parsed>();
  for (const t of targets) {
    const draft = args.bonus[t.id];
    if (!draft) continue;
    const p = parseBonusDraft(draft, t.name);
    parsedBonus.set(t.id, p);
    if (!('skip' in p) && !p.xpError && !p.reasonError) {
      bonus[t.id] = { xp: p.xp, reason: p.reason };
    }
  }
  const gilOverrides: Record<string, number> = {};
  const gilErrors = new Map<string, string>();
  for (const t of targets) {
    const text = args.gilAdjust[t.id];
    if (text === undefined) continue;
    const g = parseGilText(text);
    if ('err' in g) gilErrors.set(t.id, g.err);
    else gilOverrides[t.id] = g.n;
  }

  // The closing XP: the most common receipt value, the others as overrides.
  const body = buildFullFinishBody({
    lines,
    targets,
    adjust: {},
    ledgerSeal: '',
  });
  const xpAll = body?.xpAll ?? 0;
  const totals = participantTotals({
    entries: ledger,
    receipt: { xpAll, xpOverrides: body?.overrides },
    bonus,
    gilAll: 'n' in gilAll ? gilAll.n : 0,
    gilOverrides,
    playerIds: targets.map((t) => t.id),
  });

  const people = targets.map((t): IPlanPerson => {
    const tot = totals[t.id];
    const closing = receiptValue(lines, t.level);
    const pb = parsedBonus.get(t.id);
    const bonusXp = pb && !('skip' in pb) ? pb.xp : 0;
    const ledgerXp = tot.xpOrigins
      .filter((o) => o.kind === 'entry')
      .reduce((n, o) => n + o.value, 0);
    const adjusted = args.gilAdjust[t.id] !== undefined;
    const mission = adjusted
      ? (gilOverrides[t.id] ?? 0)
      : 'n' in gilAll
        ? gilAll.n
        : 0;
    const xpTotal = tot.xp;
    const xpError =
      xpTotal > GROUP_XP_MAX
        ? `O total passa de ${formatXp(GROUP_XP_MAX)} XP. Reduza o recibo, os lançamentos ou o bônus.`
        : closing > GROUP_XP_MAX
          ? `O máximo é ${formatXp(GROUP_XP_MAX)} XP por personagem.`
          : undefined;
    const gilError =
      gilErrors.get(t.id) ??
      (tot.gil > GROUP_GIL_MAX
        ? `O total passa de ${formatXp(GROUP_GIL_MAX)} gil. Reduza o gil da missão ou dos lançamentos.`
        : undefined);
    const bonusState = {
      open: args.bonus[t.id] !== undefined,
      xp: bonusXp,
      ...(pb && !('skip' in pb) && pb.xpError ? { xpError: pb.xpError } : {}),
      ...(pb && !('skip' in pb) && pb.reasonError
        ? { reasonError: pb.reasonError }
        : {}),
    };
    return {
      id: t.id,
      name: t.name,
      closing,
      ledgerXp,
      bonus: bonusState,
      xpTotal,
      ...(xpError ? { xpError } : {}),
      items: tot.items.map((i) => ({ name: i.name, qty: i.qty })),
      ledgerGil: tot.gilOrigins
        .filter((o) => o.source === 'entry')
        .reduce((n, o) => n + o.value, 0),
      missionGil: mission,
      gilAdjusted: adjusted,
      gilTotal: tot.gil,
      ...(gilError ? { gilError } : {}),
      invalid: !!(
        xpError ||
        gilError ||
        bonusState.xpError ||
        bonusState.reasonError
      ),
    };
  });

  const itemKinds = new Set(people.flatMap((p) => p.items.map((i) => i.name)));
  const open = ledger.filter((e) => e.status === 'open');
  const sum = {
    xp: people.reduce((n, p) => n + p.xpTotal, 0),
    gil: people.reduce((n, p) => n + p.gilTotal, 0),
    items: people.reduce(
      (n, p) => n + p.items.reduce((m, i) => m + i.qty, 0),
      0
    ),
    itemKinds: itemKinds.size,
    ledgerXp: people.reduce((n, p) => n + p.ledgerXp, 0),
    bonusXp: people.reduce((n, p) => n + p.bonus.xp, 0),
    bonusCount: people.filter((p) => p.bonus.xp > 0).length,
    gilAdjusted: people.filter((p) => p.gilAdjusted).length,
    itemEntries: open.filter((e) => e.kind === 'item').length,
  };
  const xps = people.map((p) => p.xpTotal);
  return {
    people,
    invalid: !!gilAllError || people.some((p) => p.invalid),
    ...(gilAllError ? { gilAllError } : {}),
    totals: sum,
    range: xps.length
      ? { min: Math.min(...xps), max: Math.max(...xps) }
      : { min: 0, max: 0 },
    hasRewards: sum.xp > 0 || sum.gil > 0 || sum.items > 0,
  };
}

/**
 * The request body for the plan, or null when it is invalid. The seal is the
 * one of the open entries on screen: the server refuses if they changed.
 */
export function finishBodyFor(args: IPlanArgs): IFinishBody | null {
  const plan = planFinish(args);
  if (plan.invalid) return null;
  const bonus: Record<string, { xp: number; reason: string }> = {};
  for (const t of args.targets) {
    const draft = args.bonus[t.id];
    if (!draft) continue;
    const p = parseBonusDraft(draft, t.name);
    if (!('skip' in p)) bonus[t.id] = { xp: p.xp, reason: p.reason };
  }
  const gilAll = parseGilText(args.gilAll);
  const gilOverrides: Record<string, number> = {};
  for (const [id, text] of Object.entries(args.gilAdjust)) {
    const g = parseGilText(text);
    if ('n' in g && !('n' in gilAll && g.n === gilAll.n))
      gilOverrides[id] = g.n;
  }
  return buildFullFinishBody({
    lines: args.lines,
    targets: args.targets,
    adjust: {},
    bonus,
    gilAll: 'n' in gilAll ? gilAll.n : 0,
    gilOverrides,
    ledgerSeal: ledgerSeal(args.ledger),
  });
}
