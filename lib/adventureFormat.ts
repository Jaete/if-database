// Display helpers shared by the adventure embeds (no database, no network).

const DATE_FORMAT = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  // Fixed zone: server and browser must print the same day.
  timeZone: 'America/Sao_Paulo',
});

/** "02/12/2026" from an ISO date; empty when it does not parse. */
export function formatAdventureDate(iso?: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : DATE_FORMAT.format(date);
}

/** "2.000" */
export const formatXp = (value: number) => value.toLocaleString('pt-BR');

/** Title shown for a topic: its title, or "Tópico #id" while unknown. */
export const topicLabel = (topicId: number, title?: string | null) =>
  title ? title : `Tópico #${topicId}`;

/** Forum URL of a topic; null without a forum origin. */
export const forumTopicUrl = (origin: string | undefined, topicId: number) =>
  origin ? `${origin}/t${topicId}-` : null;

/** Forum URL of a post (the forum's short form); null without a forum origin. */
export const forumPostUrl = (origin: string | undefined, postId: number) =>
  origin ? `${origin}/p${postId}#${postId}` : null;

/** Forum profile URL of a member; null without a forum origin. */
export const forumProfileUrl = (
  origin: string | undefined,
  forumUserId: number
) => (origin ? `${origin}/u${forumUserId}` : null);

/** "1 personagem" / "3 personagens" */
export const characterCount = (n: number) =>
  `${n} ${n === 1 ? 'personagem' : 'personagens'}`;

/**
 * "+2.250 XP · 3 itens · 250 gil": what the open ledger entries hold for a
 * character (nothing is on the sheet until the finish). Empty when none.
 */
export function owedLabel(
  ledger: {
    status: string;
    recipients: {
      playerId: string;
      xp?: number;
      gil?: number;
      items?: { qty: number }[];
    }[];
  }[],
  playerId: string
): string {
  let xp = 0;
  let gil = 0;
  let items = 0;
  for (const e of ledger) {
    if (e.status !== 'open') continue;
    for (const r of e.recipients) {
      if (r.playerId !== playerId) continue;
      xp += r.xp ?? 0;
      gil += r.gil ?? 0;
      items += (r.items ?? []).reduce((n, i) => n + i.qty, 0);
    }
  }
  return [
    xp ? `+${formatXp(xp)} XP` : '',
    items ? `${items} ${items === 1 ? 'item' : 'itens'}` : '',
    gil ? `${formatXp(gil)} gil` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

// ── XP glossary ──────────────────────────────────────────
// One vocabulary for the three delivery states, used by every screen (admin
// list/detail/modals, embed panel, finish screen, profile).

export type AdventureXpState = 'granted' | 'pending' | 'failed';

/** The state as a short phrase: "entregue" / "a caminho" / "não entregue". */
export const XP_STATE_WORD: Record<AdventureXpState, string> = {
  granted: 'entregue',
  pending: 'a caminho',
  failed: 'não entregue',
};

/** "XP entregue" / "XP a caminho" / "XP não entregue". */
export const xpStateLabel = (state: AdventureXpState) =>
  `XP ${XP_STATE_WORD[state]}`;

/** "Itens e gil a caminho" / "Itens e gil não entregues". */
export const lootStateLabel = (state: AdventureXpState) =>
  `Itens e gil ${state === 'granted' ? 'entregues' : state === 'pending' ? 'a caminho' : 'não entregues'}`;

/** "+450 XP entregue"; "sem XP" for a delivered zero. */
export function xpAmountLabel(amount: number, state: AdventureXpState) {
  if (state === 'granted' && amount <= 0) return 'sem XP';
  return `+${formatXp(amount)} XP ${XP_STATE_WORD[state]}`;
}

/**
 * One state for the whole delivery of a participant: failed beats pending
 * beats granted. Items and gil count (`lootStatus`), not only the XP.
 */
export function payoutState(p: {
  xpStatus?: string;
  lootStatus?: string;
}): AdventureXpState | null {
  const states = [p.xpStatus, p.lootStatus];
  if (states.includes('failed')) return 'failed';
  if (states.includes('pending')) return 'pending';
  return states.includes('granted') ? 'granted' : null;
}

/** "3 itens · 750 gil" of what a participant is to receive or received. */
export function lootAmountLabel(p: {
  gilAwarded?: number;
  itemsAwarded?: { qty: number }[];
}): string {
  const items = (p.itemsAwarded ?? []).reduce((n, i) => n + i.qty, 0);
  return [
    items ? `${items} ${items === 1 ? 'item' : 'itens'}` : '',
    p.gilAwarded ? `${formatXp(p.gilAwarded)} gil` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Action that sends the group's undelivered XP, items and gil again (the server does the whole group). */
export const XP_RETRY_LABEL = 'Reenviar entregas do grupo';
export const XP_RETRYING_LABEL = 'Reenviando…';

/** What a player reads about XP that is not delivered yet (no action for them). */
export function xpPlayerNotice(state: 'pending' | 'failed', since?: string) {
  const when = since ? formatAdventureDate(since).slice(0, 5) : '';
  const head = `${state === 'pending' ? 'Entrega a caminho' : 'Entrega não concluída'}${when ? ` desde ${when}` : ''}`;
  return `${head} — a staff já foi avisada`;
}

/**
 * Why "Reabrir" is blocked (mirrors the server, which refuses whenever any
 * XP or loot delivery is 'pending' or 'failed'). `retriable`: "Reenviar" can
 * settle it (failed, or stale); otherwise it is still running.
 */
export const reopenBlockedReason = (retriable: boolean) =>
  retriable
    ? 'Há entregas (XP, itens ou gil) a caminho ou que falharam: reenvie antes de reabrir.'
    : 'Há entregas a caminho, a concessão ainda está em andamento. Aguarde alguns minutos.';

// ── Adding several sheets at once ───────────────────────────

/** Most sheets one "Adicionar N fichas" click may send. */
export const MAX_BULK_ADD = 12;

export interface IBulkItem {
  id: string;
  name: string;
}

export interface IBulkFailure extends IBulkItem {
  message: string;
}

/**
 * Adds the sheets one after another through the single-sheet route, so every
 * sheet gets the server's own checks (and its own audit entry). A failure
 * never undoes the ones that went in. `addOne` resolves null on success or
 * the reason it was refused.
 */
export async function addSequentially(
  items: IBulkItem[],
  addOne: (item: IBulkItem) => Promise<string | null>
): Promise<{ added: IBulkItem[]; failures: IBulkFailure[] }> {
  const added: IBulkItem[] = [];
  const failures: IBulkFailure[] = [];
  for (const item of items) {
    let message: string | null;
    try {
      message = await addOne(item);
    } catch {
      message = 'Não foi possível concluir.';
    }
    if (message === null) added.push(item);
    else failures.push({ ...item, message });
  }
  return { added, failures };
}

const REFRESH_FAILED =
  'Não foi possível atualizar a lista; recarregue a página.';

/**
 * The notice for the outcome of a multi-add: what went in, what did not, and
 * (when the closing refetch failed) that the list on screen is out of date.
 */
export function bulkAddMessage(
  added: number,
  failures: IBulkFailure[],
  refreshFailed = false
): { tone: 'success' | 'error'; text: string } {
  const tail = refreshFailed ? ` ${REFRESH_FAILED}` : '';
  if (failures.length === 0) {
    return {
      tone: refreshFailed ? 'error' : 'success',
      text:
        (added === 1
          ? '1 ficha entrou no grupo.'
          : `${added} fichas entraram no grupo.`) + tail,
    };
  }
  const reasons = failures.map((f) => `${f.name}: ${f.message}`).join(' ');
  const total = added + failures.length;
  return {
    tone: 'error',
    text:
      (added === 0
        ? `Nenhuma ficha entrou no grupo. ${reasons}`
        : `${added} de ${total} fichas entraram no grupo. Não entraram: ${reasons}`) +
      tail,
  };
}
