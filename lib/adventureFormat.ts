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

/** Forum profile URL of a member; null without a forum origin. */
export const forumProfileUrl = (
  origin: string | undefined,
  forumUserId: number
) => (origin ? `${origin}/u${forumUserId}` : null);

/** "1 personagem" / "3 personagens" */
export const characterCount = (n: number) =>
  `${n} ${n === 1 ? 'personagem' : 'personagens'}`;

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

/** "+450 XP entregue"; "sem XP" for a delivered zero. */
export function xpAmountLabel(amount: number, state: AdventureXpState) {
  if (state === 'granted' && amount <= 0) return 'sem XP';
  return `+${formatXp(amount)} XP ${XP_STATE_WORD[state]}`;
}

/** Action that sends the group's undelivered XP again (the server does the whole group). */
export const XP_RETRY_LABEL = 'Reenviar XP do grupo';
export const XP_RETRYING_LABEL = 'Reenviando…';

/** What a player reads about XP that is not delivered yet (no action for them). */
export function xpPlayerNotice(state: 'pending' | 'failed', since?: string) {
  const when = since ? formatAdventureDate(since).slice(0, 5) : '';
  const head = `${xpStateLabel(state)}${when ? ` desde ${when}` : ''}`;
  return `${head} — a staff já foi avisada`;
}

/**
 * Why "Reabrir" is blocked while XP is on its way (mirrors the server, which
 * refuses whenever any participant is 'pending'). `retriable`: every pending
 * grant is stale, so "Reenviar" can settle it; otherwise it is still running.
 */
export const reopenBlockedReason = (retriable: boolean) =>
  retriable
    ? 'Há XP a caminho — reenvie antes de reabrir.'
    : 'Há XP a caminho, a concessão ainda está em andamento. Aguarde alguns minutos.';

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
