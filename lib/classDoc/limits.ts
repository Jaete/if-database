import type {
  IKitLimit,
  IKitLimitVariation,
  IKitPower,
} from '../../db/classes/classKit.d';
import { isText } from './activation';
import type { IOverlayLimit } from './types';

/** The pt-BR reading of every period, after "Uma vez" or "2 vezes". */
export const LIMIT_PERIODS: Record<
  Exclude<IKitLimit['per'], 'custom'>,
  string
> = {
  'own-turn': 'no próprio turno',
  'own-turn-cycle': 'por ciclo do próprio turno',
  turn: 'por turno',
  round: 'por rodada',
  combat: 'por combate',
  scene: 'por cena',
  'short-or-long-rest': 'por descanso curto ou longo',
  'long-rest': 'por descanso longo',
  'target-per-combat': 'por alvo em cada combate',
  'target-per-scene': 'por alvo em cada cena',
  activation: 'por ativação',
  interval: 'por intervalo',
  incorporation: 'por incorporação',
};

export const limitPeriod = ({
  per,
  label,
}: Pick<IKitLimit, 'per' | 'label'>): string =>
  per === 'custom' ? (label ?? '') : LIMIT_PERIODS[per];

const LIMIT_FIELDS: Record<keyof IOverlayLimit, true> = {
  max: true,
  per: true,
  label: true,
  reset: true,
  appliesTo: true,
  variations: true,
};

type TOverlayVariation = NonNullable<IOverlayLimit['variations']>[number];

const VARIATION_FIELDS: Record<keyof TOverlayVariation, true> = {
  max: true,
  level: true,
  powerRef: true,
  when: true,
  quote: true,
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isCount = (value: unknown) =>
  Number.isInteger(value) && (value as number) > 0;

interface IContext {
  /** The ability the limits are on. */
  power: IKitPower;
  byRef: (ref: string) => IKitPower | undefined;
  /** Checks the quote against that ability's own text, reporting a miss. */
  quoted: (quote: string, power: IKitPower) => boolean;
  fail: (message: string) => void;
}

/**
 * The overlay's `limits` as the kit stores them (`powerRef` becomes the id).
 * Undefined when anything is wrong: the list is taken whole or not at all.
 */
export function readLimits(
  input: unknown,
  { power, byRef, quoted, fail }: IContext
): IKitLimit[] | undefined {
  let ok = true;
  const problem = (message: string) => {
    ok = false;
    fail(message);
  };
  const unknown = (
    entry: Record<string, unknown>,
    known: object,
    where: string
  ) =>
    Object.keys(entry)
      .filter((field) => !Object.hasOwn(known, field))
      .forEach((field) =>
        problem(`Campo desconhecido em "${where}": "${field}".`)
      );

  const variation = (entry: unknown): IKitLimitVariation[] => {
    if (!isObject(entry)) {
      problem('Cada variação precisa ser um objeto.');
      return [];
    }
    unknown(entry, VARIATION_FIELDS, 'variations');
    const { max, level, powerRef, when, quote } =
      entry as Partial<TOverlayVariation>;
    if (!isCount(max)) problem('"max" da variação precisa ser inteiro > 0.');
    if (level !== undefined && !(isCount(level) && level <= 20)) {
      problem('"level" da variação precisa ser um nível de 1 a 20.');
    }
    if (when !== undefined && !isText(when)) {
      problem('"when" precisa ser um texto.');
    }
    if (level === undefined && powerRef === undefined && when === undefined) {
      problem('A variação precisa de "level", "powerRef" ou "when".');
    }
    const other = powerRef === undefined ? undefined : byRef(powerRef);
    if (powerRef !== undefined && !other) {
      problem(`Variação por ${powerRef}, que não existe.`);
      return [];
    }
    if (other === power) {
      problem('A variação não pode apontar para a própria habilidade.');
    }
    if (!quoted(quote as string, other ?? power)) ok = false;
    return [
      {
        max: max as number,
        ...(level !== undefined ? { level } : {}),
        ...(other ? { powerId: other.id } : {}),
        ...(when !== undefined ? { when } : {}),
      },
    ];
  };

  if (!Array.isArray(input)) {
    problem('"limits" precisa ser uma lista.');
    return undefined;
  }
  const limits = input.flatMap((entry: unknown): IKitLimit[] => {
    if (!isObject(entry)) {
      problem('Cada limite precisa ser um objeto.');
      return [];
    }
    unknown(entry, LIMIT_FIELDS, 'limits');
    const { max, per, label, reset, appliesTo, variations } =
      entry as Partial<IOverlayLimit>;
    if (!isCount(max)) problem('"max" do limite precisa ser inteiro > 0.');
    if (per === 'custom') {
      if (!isText(label) || !isText(reset)) {
        problem('O limite "custom" precisa de "label" e "reset" em texto.');
      }
    } else {
      if (!Object.hasOwn(LIMIT_PERIODS, per as string)) {
        problem(`Período de limite desconhecido: "${per}".`);
      }
      if (label !== undefined || reset !== undefined) {
        problem('"label" e "reset" só valem no limite "custom".');
      }
    }
    if (appliesTo !== undefined && !isText(appliesTo)) {
      problem('"appliesTo" precisa ser um texto.');
    }
    if (
      variations !== undefined &&
      !(Array.isArray(variations) && variations.length)
    ) {
      problem('"variations" precisa ser uma lista não vazia.');
    }
    return [
      {
        max: max as number,
        per: per as IKitLimit['per'],
        ...(per === 'custom' ? { label, reset } : {}),
        ...(appliesTo !== undefined ? { appliesTo } : {}),
        ...(Array.isArray(variations)
          ? { variations: variations.flatMap(variation) }
          : {}),
      },
    ];
  });
  return ok ? limits : undefined;
}

const COUNT = '(?:uma?|duas|dois|três|quatro|\\d+)';
const PERIOD =
  '(?:turno|rodada|combate|cena|descanso|alvo|criatura|ativação|uso|assalto|ciclo|conjuração|incorporação|intervalo|ação|ocasião|gatilho|dia)';

/** Wordings that state a frequency. A hint for whoever fills the overlay. */
const EXPRESSION = new RegExp(
  [
    `(?<![\\p{L}\\d])${COUNT} (?:única )?(?:vez(?:es)?|tentativas?|aplicaç(?:ão|ões)|ativaç(?:ão|ões)|usos?)(?: bem-sucedida)? (?:por|a cada|em cada)(?![\\p{L}])`,
    `(?<![\\p{L}\\d/])${COUNT} por ${PERIOD}(?![\\p{L}])`,
    `(?<![\\d/])\\d+/${PERIOD}(?![\\p{L}])`,
    `no máximo ${COUNT} [^.;|]{0,40}?por ${PERIOD}(?![\\p{L}])`,
    '(?:uma única vez|(?:apenas|somente|só) uma vez)(?![\\p{L}])',
  ].join('|'),
  'iu'
);

/** The stretch of the power's text that states a frequency, if any does. */
export function limitExpression(power: IKitPower): string | undefined {
  const text = [
    ...power.tags.map((tag) => `[${tag}]`),
    power.summary ?? '',
    power.description,
    ...(power.tables ?? []).flatMap((t) => t.rows.map((r) => r.join(' | '))),
  ]
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  const match = EXPRESSION.exec(text);
  if (!match) return undefined;
  const from = Math.max(0, match.index - 40);
  const to = match.index + match[0].length + 40;
  return `${from ? '…' : ''}${text.slice(from, to).trim()}${to < text.length ? '…' : ''}`;
}
