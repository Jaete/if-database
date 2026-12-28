/**
 * The structured fields of the "Uso" part. Each is stored in the edit's string
 * `value` as JSON, `''` meaning "the field is absent", so stored text edits
 * stay as they are. Only the SHAPE is checked: a staff edit may state any rule.
 */
import type {
  IKitActivation,
  IKitCost,
  IKitLimit,
  IKitLimitVariation,
} from '../../db/classes/classKit.d';
import { ACTION_RESOURCES, ACTIVATION_NAMES } from '../classDoc/activation';
import { LIMIT_PERIODS } from '../classDoc/limits';

export const USAGE_JSON_FIELDS = [
  'activations',
  'activationVariesBy',
  'feature',
  'limits',
  'costs',
] as const;

/**
 * The fields that together say how an ability is activated. A staff edit of one
 * of them speaks for the four: see `planKitPublish` and `revertsWith`.
 */
export const ACTIVATION_FIELDS = [
  'activations',
  'activationMode',
  'activationVariesBy',
  'feature',
] as const;

export type TUsageJsonField = (typeof USAGE_JSON_FIELDS)[number];

export const isUsageJsonField = (field: string): field is TUsageJsonField =>
  (USAGE_JSON_FIELDS as readonly string[]).includes(field);

const MAX_TEXT = 500;
const MAX_ENTRIES = 24;
const MAX_NUMBER = 9999;

class ShapeError extends Error {}

const fail = (message: string): never => {
  throw new ShapeError(message);
};

type TRecord = Record<string, unknown>;

/** A plain object with no key outside `keys`. */
function record(value: unknown, keys: string[], what: string): TRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return fail(`${what}: formato inválido.`);
  }
  const extra = Object.keys(value).find((key) => !keys.includes(key));
  if (extra !== undefined) return fail(`${what}: campo desconhecido.`);
  return value as TRecord;
}

function list(value: unknown, what: string): unknown[] {
  if (!Array.isArray(value)) return fail(`${what}: formato inválido.`);
  if (value.length > MAX_ENTRIES) return fail(`${what}: itens demais.`);
  return value;
}

/** Trimmed plain text; blank and absent are both `undefined`. */
function text(value: unknown, what: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') return fail(`${what}: texto inválido.`);
  const out = value.replace(/\s+/g, ' ').trim();
  if (out.length > MAX_TEXT) return fail(`${what}: texto longo demais.`);
  return out || undefined;
}

function count(value: unknown, what: string, min = 1): number {
  return typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= min &&
    value <= MAX_NUMBER
    ? value
    : fail(`${what}: número inválido.`);
}

/** Leaves out the absent keys, keeping the order given. */
const compact = <T extends object>(object: T): T =>
  Object.fromEntries(
    Object.entries(object).filter(([, value]) => value !== undefined)
  ) as T;

function activation(input: unknown): IKitActivation {
  const what = 'Ativação';
  const entry = record(input, ['kind', 'resources', 'note', 'trigger'], what);
  const kind = entry.kind as IKitActivation['kind'];
  if (typeof kind !== 'string' || !Object.hasOwn(ACTIVATION_NAMES, kind)) {
    return fail(`${what}: tipo desconhecido.`);
  }
  let resources: IKitActivation['resources'];
  if (entry.resources !== undefined) {
    const given = list(entry.resources, what);
    if (!given.every((r) => ACTION_RESOURCES.includes(r as never))) {
      return fail(`${what}: recurso desconhecido.`);
    }
    // As written: "Movimentação + Ação Padrão" reads in that order.
    resources = [...new Set(given)] as IKitActivation['resources'];
  }
  return compact({
    kind,
    resources,
    note: text(entry.note, what),
    trigger: text(entry.trigger, what),
  });
}

function variation(input: unknown): IKitLimitVariation {
  const what = 'Variação do limite';
  // `powerName` is added by the view and never stored.
  const entry = record(
    input,
    ['max', 'level', 'powerId', 'when', 'powerName'],
    what
  );
  return compact({
    max: count(entry.max, what),
    level: entry.level === undefined ? undefined : count(entry.level, what),
    powerId: text(entry.powerId, what),
    when: text(entry.when, what),
  });
}

function limit(input: unknown): IKitLimit {
  const what = 'Limite';
  const entry = record(
    input,
    ['max', 'per', 'label', 'reset', 'appliesTo', 'variations'],
    what
  );
  const per = entry.per as IKitLimit['per'];
  if (per !== 'custom' && !Object.hasOwn(LIMIT_PERIODS, String(per))) {
    return fail(`${what}: período desconhecido.`);
  }
  const variations =
    entry.variations === undefined
      ? []
      : list(entry.variations, what).map(variation);
  return compact({
    max: count(entry.max, what),
    per,
    label: text(entry.label, what),
    reset: text(entry.reset, what),
    appliesTo: text(entry.appliesTo, what),
    variations: variations.length ? variations : undefined,
  });
}

function cost(input: unknown): IKitCost {
  const what = 'Custo';
  const entry = record(input, ['text', 'resource', 'amount', 'stance'], what);
  const stance =
    entry.stance === undefined
      ? undefined
      : record(entry.stance, ['id', 'amount'], what);
  return compact({
    text: text(entry.text, what) ?? '',
    resource: text(entry.resource, what),
    amount:
      entry.amount === undefined ? undefined : count(entry.amount, what, 0),
    stance: stance && {
      id: text(stance.id, what) ?? fail(`${what}: postura inválida.`),
      amount: count(stance.amount, what, 0),
    },
  });
}

/** `undefined`: the field is absent from the ability. */
function read(field: TUsageJsonField, data: unknown): unknown {
  if (data === undefined) return undefined;
  switch (field) {
    case 'activations':
      // An empty list stands: "no activation", whatever `type` says.
      return list(data, 'Ativações').map(activation);
    case 'activationVariesBy':
      // Blank stands too: "varies", with what still to be said.
      return text(data, 'Varia conforme') ?? '';
    case 'feature':
      if (typeof data !== 'boolean') fail('Característica: valor inválido.');
      return data ? true : undefined;
    case 'limits': {
      const limits = list(data, 'Limites').map(limit);
      return limits.length ? limits : undefined;
    }
    case 'costs': {
      const costs = list(data, 'Custos')
        .map(cost)
        .filter((c) => c.text || Object.keys(c).length > 1);
      return costs.length ? costs : undefined;
    }
  }
}

/** The one stored form of a structured value. */
export function serializeUsage(field: TUsageJsonField, data: unknown): string {
  const value = read(field, data);
  return value === undefined ? '' : JSON.stringify(value);
}

/** Canonical form of a value that came from the browser, or why not. */
export function checkUsage(
  field: TUsageJsonField,
  raw: string
): { value: string } | { error: string } {
  if (!raw.trim()) return { value: '' };
  try {
    return { value: serializeUsage(field, JSON.parse(raw)) };
  } catch (error) {
    return {
      error: error instanceof ShapeError ? error.message : 'Valor inválido.',
    };
  }
}

export function parseUsage<T>(value: string): T | undefined {
  if (!value) return undefined;
  try {
    return JSON.parse(value) as T;
  } catch {
    return undefined;
  }
}
