import type {
  IQuestion,
  QuestionBand,
  QuestionKind,
  QuestionStatus,
} from '../db/questions/question';
import { bodyToPlainText } from './questionText';

// Tipos e regras de apresentação da página de dúvidas (puro, sem React).

/** A dúvida como chega ao navegador: datas viram texto no JSON. */
export type IQuestionView = Omit<
  IQuestion,
  'answeredAt' | 'appliedAt' | 'statusChangedAt' | 'history'
> & {
  answeredAt?: string;
  appliedAt?: string;
  statusChangedAt?: string;
};

/** Faixa de exibição: as do narrador e o grupo à parte do projeto. */
export type BoardBand = QuestionBand | 'project';

export const BOARD_BANDS: readonly BoardBand[] = [
  'upTo10',
  'above10',
  'noLevel',
  'project',
];
export const NARRATOR_BANDS: readonly QuestionBand[] = [
  'upTo10',
  'above10',
  'noLevel',
];
export const STATUSES: readonly QuestionStatus[] = [
  'open',
  'answered',
  'applied',
];
export const KINDS: readonly QuestionKind[] = [
  'decide',
  'missingText',
  'verify',
];

export const STATUS_LABELS: Record<
  QuestionStatus,
  { name: string; plural: string; hint: string }
> = {
  open: { name: 'Aberta', plural: 'Abertas', hint: 'Esperando resposta' },
  answered: {
    name: 'Respondida',
    plural: 'Respondidas',
    hint: 'Falta aplicar nas classes',
  },
  applied: {
    name: 'Aplicada',
    plural: 'Aplicadas',
    hint: 'Já está nas classes',
  },
};

export const KIND_LABELS: Record<QuestionKind, { name: string; sub: string }> =
  {
    decide: { name: 'Decidir', sub: 'Falta uma regra ou escolha' },
    missingText: { name: 'Falta texto', sub: 'O fórum não traz o dado' },
    verify: { name: 'Conferir', sub: 'Feito, precisa de confirmação' },
  };

export const BAND_LABELS: Record<BoardBand, { name: string; sub: string }> = {
  upTo10: {
    name: 'Até o nível 10',
    sub: 'Em uso hoje: é o nível máximo dos jogadores.',
  },
  above10: {
    name: 'Acima do nível 10',
    sub: 'Sem demanda ainda: pode não estar criado só por isso.',
  },
  noLevel: {
    name: 'Sem nível definido',
    sub: 'O fórum não diz o nível, ou vale para a classe toda.',
  },
  project: {
    name: 'Projeto',
    sub: 'Talentos, regras e fichas do app. Não dependem do fórum.',
  },
};

/** O projeto fica fora das faixas de nível, qualquer que seja a faixa gravada. */
export const boardBandOf = (q: IQuestionView): BoardBand =>
  q.sectionGroup === 'project' ? 'project' : q.band;

export const normalizeText = (text: string): string =>
  text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Texto de busca de uma dúvida, sem acento e em minúsculas (sem a resposta). */
export const questionSearchText = (q: IQuestionView): string =>
  normalizeText(
    [
      q.title,
      bodyToPlainText(q.body),
      q.sectionTitle,
      q.table ? q.table.rows.map((row) => row.join(' ')).join(' ') : '',
    ].join(' ')
  );

export interface IQuestionFilters {
  status: Record<QuestionStatus, boolean>;
  band: BoardBand | null;
  kind: QuestionKind | null;
  /** Já normalizada (sem acento, minúscula, sem espaços nas pontas). */
  query: string;
}

export const DEFAULT_STATUS_FILTER: Record<QuestionStatus, boolean> = {
  open: true,
  answered: true,
  applied: false,
};

type Dimension = 'status' | 'band' | 'kind';

/**
 * Diz se a dúvida passa nos filtros. `ignore` solta uma dimensão: é como cada
 * contador mostra "quanto daria" se o filtro dele mudasse. `pinned` são as
 * dúvidas mexidas agora há pouco ou com rascunho não salvo: ficam à vista
 * mesmo que status, faixa, tipo ou busca (que também olha a resposta) as
 * tirassem, para o cartão não sumir de baixo do cursor.
 */
export function matchesFilters(
  q: IQuestionView,
  filters: IQuestionFilters,
  searchText: string,
  options: { ignore?: Dimension; pinned?: ReadonlySet<string> } = {}
): boolean {
  const { ignore, pinned } = options;
  if (!ignore && pinned?.has(q.key)) return true;
  if (ignore !== 'status' && !filters.status[q.status]) {
    return false;
  }
  if (ignore !== 'band' && filters.band && boardBandOf(q) !== filters.band) {
    return false;
  }
  if (ignore !== 'kind' && filters.kind && q.kind !== filters.kind) {
    return false;
  }
  if (filters.query) {
    return (
      searchText.includes(filters.query) ||
      normalizeText(q.answer ?? '').includes(filters.query)
    );
  }
  return true;
}

/** Espelha `nextQuestionState`: quais status dá para escolher agora. */
export function canSetStatus(
  current: QuestionStatus,
  hasAnswer: boolean,
  target: QuestionStatus
): boolean {
  if (target === current || target === 'open') return true;
  if (target === 'answered') return hasAnswer;
  return current === 'answered';
}

/** Por que alguma opção do seletor está indisponível (vazio se nenhuma). */
export function statusUnavailableReason(
  current: QuestionStatus,
  hasAnswer: boolean
): string {
  if (!hasAnswer) return 'Salve uma resposta para marcar Respondida.';
  if (current === 'open') return 'Aplicada só depois de Respondida.';
  return '';
}

const DATE_FORMAT = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** "29/11, 21:04" no fuso do Brasil, igual no servidor e no navegador. */
export function formatQuestionDate(iso: string | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const parts = Object.fromEntries(
    DATE_FORMAT.formatToParts(date).map((part) => [part.type, part.value])
  );
  return `${parts.day}/${parts.month}, ${parts.hour}:${parts.minute}`;
}

/** "1.234 / 4.000", com o excesso à parte quando passa do limite. */
export function formatAnswerCounter(length: number, max: number): string {
  const nf = new Intl.NumberFormat('pt-BR');
  const base = `${nf.format(length)} / ${nf.format(max)}`;
  return length > max ? `${base} · ${nf.format(length - max)} a mais` : base;
}
