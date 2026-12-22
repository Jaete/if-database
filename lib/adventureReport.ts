// Public projection of a finished round (no database, no React): the report
// the [finalizar-aventura] card shows to every reader. It carries only what
// the card needs: no errors, no forum ids, no ledger ids.

type Id = string | { toString(): string };

export type PayoutState = 'ok' | 'pending' | 'failed';
export type Delivery = 'none' | 'done' | 'pending' | 'partial';

/** The part of a stored round this projection reads. */
export interface IRoundLike {
  round: number;
  sources: {
    line: string;
    unit: 'xp' | 'gil' | 'item';
    value: number;
    scope: 'group' | 'individual';
    kind: 'source' | 'bonus' | 'entry';
    recipients: 'all' | Id[];
    forumPostId?: number;
  }[];
  participants: {
    playerId: Id;
    name: string;
    className?: string;
    level: number;
    levelUnlocked?: number;
    ownerUsername?: string;
    image?: string;
    xp: number;
    xpLines?: {
      line: string;
      value: number;
      scope: 'group' | 'individual';
      kind: 'source' | 'bonus' | 'entry';
      forumPostId?: number;
    }[];
    gil: number;
    gilLines?: {
      value: number;
      source: 'mission' | 'entry';
      forumPostId?: number;
      reason?: string;
    }[];
    items?: {
      name: string;
      qty: number;
      icon?: string;
      forumPostId?: number;
    }[];
    xpStatus: 'pending' | 'granted' | 'failed';
    lootStatus?: 'pending' | 'granted' | 'failed';
  }[];
}

const stateOf = (s?: 'pending' | 'granted' | 'failed'): PayoutState =>
  s === 'failed' ? 'failed' : s === 'pending' ? 'pending' : 'ok';

/**
 * One word for the delivery of the round: 'partial' when any payout failed,
 * 'pending' when any is still going, 'done' otherwise; 'none' with no round.
 */
export function deliveryOf(round: IRoundLike | undefined | null): Delivery {
  if (!round || round.participants.length === 0) return 'none';
  const states = round.participants.flatMap((p) => [
    stateOf(p.xpStatus),
    stateOf(p.lootStatus),
  ]);
  if (states.includes('failed')) return 'partial';
  if (states.includes('pending')) return 'pending';
  return 'done';
}

export interface IPublicReport {
  sources: {
    value: number;
    unit: 'xp' | 'gil' | 'item';
    label: string;
    scope: 'group' | 'individual';
    kind: 'source' | 'bonus' | 'entry';
    postId: number | null;
    /** 'all' or the names of the characters. */
    recipients: 'all' | string[];
  }[];
  participants: {
    name: string;
    image: string | null;
    className: string | null;
    level: number;
    levelUnlocked: number | null;
    ownerUsername: string | null;
    xp: number;
    gil: number;
    items: {
      name: string;
      qty: number;
      icon: string | null;
      postId: number | null;
    }[];
    xpLines: {
      line: string;
      value: number;
      scope: 'group' | 'individual';
      kind: 'source' | 'bonus' | 'entry';
      postId: number | null;
    }[];
    gilLines: {
      value: number;
      source: 'mission' | 'entry';
      reason: string | null;
      postId: number | null;
    }[];
    xpState: PayoutState;
    lootState: PayoutState;
  }[];
  totals: { xp: number; gil: number; items: number };
}

/** The report of a round; never carries an error message or an internal id. */
export function buildReport(round: IRoundLike): IPublicReport {
  const names = new Map(
    round.participants.map((p) => [String(p.playerId), p.name])
  );
  const participants = round.participants.map((p) => ({
    name: p.name,
    image: p.image ?? null,
    className: p.className ?? null,
    level: p.level,
    levelUnlocked:
      p.levelUnlocked !== undefined && p.levelUnlocked > p.level
        ? p.levelUnlocked
        : null,
    ownerUsername: p.ownerUsername ?? null,
    xp: p.xp,
    gil: p.gil,
    items: (p.items ?? []).map((i) => ({
      name: i.name,
      qty: i.qty,
      icon: i.icon ?? null,
      postId: i.forumPostId ?? null,
    })),
    xpLines: (p.xpLines ?? []).map((l) => ({
      line: l.line,
      value: l.value,
      scope: l.scope,
      kind: l.kind,
      postId: l.forumPostId ?? null,
    })),
    gilLines: (p.gilLines ?? []).map((l) => ({
      value: l.value,
      source: l.source,
      reason: l.reason ?? null,
      postId: l.forumPostId ?? null,
    })),
    xpState: stateOf(p.xpStatus),
    lootState: stateOf(p.lootStatus),
  }));
  return {
    sources: round.sources.map((s) => ({
      value: s.value,
      unit: s.unit,
      label: s.line,
      scope: s.scope,
      kind: s.kind,
      postId: s.forumPostId ?? null,
      recipients:
        s.recipients === 'all'
          ? 'all'
          : s.recipients.map((id) => names.get(String(id)) ?? ''),
    })),
    participants,
    totals: {
      xp: participants.reduce((n, p) => n + p.xp, 0),
      gil: participants.reduce((n, p) => n + p.gil, 0),
      items: participants.reduce(
        (n, p) => n + p.items.reduce((m, i) => m + i.qty, 0),
        0
      ),
    },
  };
}
