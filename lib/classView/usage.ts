/**
 * How an ability is used (activation, trigger, limits...) as the screens say
 * it. The one source of these wordings: class screen, sheet and staff form.
 * Pure, so it runs on the server and in the browser.
 */
import type {
  IKitActivation,
  TKitActionResource,
  TKitActivationKind,
} from '../../db/classes/classKit.d';
import {
  ACTION_RESOURCES,
  ACTIVATION_NAMES,
  classifyActivation,
} from '../classDoc/activation';
import { limitPeriod } from '../classDoc/limits';
import type { IClassViewLimit, IClassViewPower } from './types';

export type TUsageKind = TKitActivationKind | 'feature' | 'varies';

export type IPowerUsage = Pick<
  IClassViewPower,
  | 'actionType'
  | 'cost'
  | 'activations'
  | 'activationMode'
  | 'activationVariesBy'
  | 'feature'
  | 'trigger'
  | 'duration'
  | 'range'
  | 'limitNote'
  | 'limits'
>;

/** Grouping and filtering order: what spends an action comes first. */
export const KIND_ORDER: TUsageKind[] = [
  'standard',
  'bonus',
  'reaction',
  'movement',
  'full',
  'combined',
  'conditional',
  'free',
  'passive',
  'narrative',
  'feature',
  'varies',
];

interface IKindInfo {
  name: string;
  /** Inside a list of several. */
  short: string;
  /** Beside the group title and as the filter hint. */
  note: string;
  meaning: string;
}

const kind = (
  name: string,
  note: string,
  meaning: string,
  short = name
): IKindInfo => ({ name, short, note, meaning });

export const KIND_INFO: Record<TUsageKind, IKindInfo> = {
  standard: kind(
    ACTIVATION_NAMES.standard,
    'no seu turno',
    'Gasta a Ação Padrão do turno.'
  ),
  bonus: kind(
    ACTIVATION_NAMES.bonus,
    'no seu turno',
    'Gasta a Ação Bônus do turno.'
  ),
  reaction: kind(
    ACTIVATION_NAMES.reaction,
    'quando o gatilho acontece',
    'Gasta a sua Reação.'
  ),
  movement: kind(
    ACTIVATION_NAMES.movement,
    'no seu turno',
    'Gasta a sua Movimentação.'
  ),
  full: kind(
    ACTIVATION_NAMES.full,
    'consome o turno inteiro',
    'Gasta as quatro: Padrão, Bônus, Reação e Movimentação.'
  ),
  combined: kind(
    ACTIVATION_NAMES.combined,
    'gasta duas ou mais juntas',
    'Gastas juntas, de uma vez.'
  ),
  conditional: kind(
    ACTIVATION_NAMES.conditional,
    'você decide após o gatilho',
    'Você decide usar quando o gatilho acontece. Não gasta ação.',
    'Condicional'
  ),
  free: kind(
    ACTIVATION_NAMES.free,
    'você decide quando',
    'Você decide quando. Não gasta ação nem espera gatilho.',
    'Livre'
  ),
  passive: kind(
    ACTIVATION_NAMES.passive,
    'vale sozinha',
    'Automática. Não gasta ação.'
  ),
  narrative: kind(
    ACTIVATION_NAMES.narrative,
    'fora do combate',
    'Fora da economia de ações do combate.'
  ),
  feature: kind(
    'Característica',
    'regra da classe, não se ativa',
    'Regra da classe. Não se ativa.'
  ),
  varies: kind('Varia', 'depende de outra escolha', ''),
};

export const NO_ACTIVATION = 'Sem ativação definida';

export const capitalize = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

const listOf = (items: string[], word: string) =>
  items.length < 2
    ? (items[0] ?? '')
    : `${items.slice(0, -1).join(', ')} ${word} ${items[items.length - 1]}`;

/** "Movimentação + Ação Padrão". */
export const resourcesText = (resources: TKitActionResource[] = []) =>
  listOf(
    resources
      .filter((r) => ACTION_RESOURCES.includes(r))
      .map((r) => ACTIVATION_NAMES[r]),
    '+'
  ) || ACTIVATION_NAMES.combined;

/** The structured fields, when present, win over the old `type` label. */
export const isStructured = (usage: IPowerUsage) =>
  usage.activations !== undefined ||
  usage.activationVariesBy !== undefined ||
  !!usage.feature;

const PREFIXES: [RegExp, TKitActivationKind | 'feature'][] = [
  [/^ação bônus/, 'bonus'],
  [/^ação padrão/, 'standard'],
  [/^ação completa/, 'full'],
  [/^reação/, 'reaction'],
  [/^movimentação/, 'movement'],
  [/^(passiva|escolha)/, 'passive'],
  [/^(evolução|recurso)/, 'feature'],
];

/** What the old `type` label says; nothing when it cannot be told. */
export function fromType(
  type?: string
): Pick<
  IPowerUsage,
  'activations' | 'activationMode' | 'activationVariesBy' | 'feature'
> {
  if (!type?.trim()) return {};
  const reading = classifyActivation(type);
  if (!('reason' in reading)) return reading;
  const found = PREFIXES.find(([re]) => re.test(type.toLowerCase()))?.[1];
  if (!found) return {};
  return found === 'feature'
    ? { feature: true }
    : { activations: [{ kind: found }] };
}

const classificationOf = (usage: IPowerUsage) =>
  isStructured(usage) ? usage : fromType(usage.actionType);

/** Every kind the filter finds the ability by. */
export function kindsOf(usage: IPowerUsage): TUsageKind[] {
  const { activations, activationVariesBy, feature } = classificationOf(usage);
  if (feature) return ['feature'];
  const found = new Set<TUsageKind>((activations ?? []).map((a) => a.kind));
  if (activationVariesBy !== undefined) found.add('varies');
  return KIND_ORDER.filter((k) => found.has(k));
}

/** The one group an ability is listed in. */
export function primaryKind(usage: IPowerUsage): TUsageKind | undefined {
  const kinds = kindsOf(usage);
  return kinds.includes('varies') ? 'varies' : kinds[0];
}

export interface IUsageMark {
  kind: TUsageKind;
  resources?: TKitActionResource[];
}

export interface IUsageLabel {
  /** Empty when nothing says how it is used. */
  text: string;
  marks: IUsageMark[];
}

export function labelOf(usage: IPowerUsage): IUsageLabel {
  const source = classificationOf(usage);
  const kinds = kindsOf(usage);
  const combined = source.activations?.find((a) => a.kind === 'combined');
  const marks = (list: TUsageKind[]): IUsageMark[] =>
    list
      .filter((k) => k !== 'feature')
      .map((k) => ({
        kind: k,
        ...(k === 'combined' ? { resources: combined?.resources ?? [] } : {}),
      }));

  // An old kit reads as the document wrote it.
  if (!isStructured(usage)) {
    return { text: usage.actionType?.trim() ?? '', marks: marks(kinds) };
  }
  if (source.feature) return { text: KIND_INFO.feature.name, marks: [] };
  if (source.activationVariesBy !== undefined) {
    const by = source.activationVariesBy.trim();
    return {
      text: by ? `Varia por ${by}` : KIND_INFO.varies.name,
      marks: [{ kind: 'varies' }],
    };
  }
  return {
    text: listOf(
      kinds.map((k) =>
        k === 'combined'
          ? resourcesText(combined?.resources)
          : KIND_INFO[k].short
      ),
      source.activationMode === 'and' ? 'e' : 'ou'
    ),
    marks: marks(kinds),
  };
}

export interface IUsageWatch {
  label: string;
  text: string;
}

/** The event to watch for: only when the player decides something. */
export function watchOf(usage: IPowerUsage): IUsageWatch | undefined {
  const { activations, feature } = classificationOf(usage);
  if (feature) return undefined;
  const acting = (activations ?? []).filter((a) => a.kind !== 'passive');
  if (!acting.length) return undefined;
  const own = acting.find((a) => a.trigger);
  if (own?.trigger) {
    const several =
      acting.length > 1 && new Set(acting.map((a) => a.kind)).size > 1;
    return {
      label: several ? KIND_INFO[own.kind].short : 'Gatilho',
      text: own.trigger,
    };
  }
  return usage.trigger ? { label: 'Gatilho', text: usage.trigger } : undefined;
}

export interface IUsagePart {
  kind?: TUsageKind;
  resources?: TKitActionResource[];
  name: string;
  note?: string;
  meaning?: string;
  trigger?: string;
}

export interface IUsageParts {
  /** "Varia por divindade", above the parts. */
  head?: string;
  join: 'ou' | 'e';
  parts: IUsagePart[];
}

const partOf = ({
  kind: k,
  resources,
  note,
  trigger,
}: IKitActivation): IUsagePart => ({
  kind: k,
  ...(resources ? { resources } : {}),
  name: k === 'combined' ? resourcesText(resources) : KIND_INFO[k].name,
  meaning: KIND_INFO[k].meaning,
  ...(note ? { note } : {}),
  ...(trigger ? { trigger } : {}),
});

export function partsOf(usage: IPowerUsage): IUsageParts {
  const source = classificationOf(usage);
  if (source.feature) {
    const { name, meaning } = KIND_INFO.feature;
    return { join: 'e', parts: [{ kind: 'feature', name, meaning }] };
  }
  const varies = source.activationVariesBy !== undefined;
  const by = source.activationVariesBy?.trim();
  const parts = (source.activations ?? []).map(partOf);
  // A label nothing can be told from is still shown.
  if (!parts.length && !varies && !isStructured(usage)) {
    const name = usage.actionType?.trim();
    if (name) parts.push({ name });
  }
  return {
    ...(varies ? { head: by ? `Varia por ${by}` : 'Varia' } : {}),
    join: varies || source.activationMode !== 'and' ? 'ou' : 'e',
    parts,
  };
}

export const timesText = (max: number) =>
  `${max} ${max === 1 ? 'vez' : 'vezes'}`;

export interface IUsageVariation {
  count: string;
  level?: number;
  powerId?: string;
  powerName?: string;
  when?: string;
}

export interface IUsageLimit {
  /** The part of the ability the limit restricts. */
  part?: string;
  count: string;
  /** Empty for a custom limit left without its wording. */
  period: string;
  reset?: string;
  variations: IUsageVariation[];
}

export function limitParts({
  max,
  per,
  label,
  reset,
  appliesTo,
  variations,
}: IClassViewLimit): IUsageLimit {
  return {
    ...(appliesTo ? { part: capitalize(appliesTo) } : {}),
    count: timesText(max),
    period: limitPeriod({ per, label }) ?? '',
    ...(reset ? { reset: capitalize(reset) } : {}),
    variations: (variations ?? []).map((v) => ({
      count: timesText(v.max),
      ...(v.level ? { level: v.level } : {}),
      ...(v.powerId ? { powerId: v.powerId } : {}),
      ...(v.powerName ? { powerName: v.powerName } : {}),
      ...(v.when ? { when: v.when } : {}),
    })),
  };
}

/** One limit as a single line of text, for where there is no layout. */
export function limitText(limit: IClassViewLimit): string {
  const { part, count, period, variations } = limitParts(limit);
  const others = variations.map((v) =>
    [
      [
        v.count,
        v.level ? `a partir do nível ${v.level}` : '',
        v.powerName ? `com ${v.powerName}` : '',
      ]
        .filter(Boolean)
        .join(' '),
      v.when,
    ]
      .filter(Boolean)
      .join(', ')
  );
  const notes = [...(limit.reset ? [limit.reset] : []), ...others];
  const base = [part ? `${part}:` : '', count, period]
    .filter(Boolean)
    .join(' ');
  return notes.length ? `${base} (${notes.join('; ')})` : base;
}

/** What the search also looks into. */
export const usageSearchText = (usage: IPowerUsage) =>
  [
    labelOf(usage).text,
    usage.trigger,
    ...(usage.activations ?? []).flatMap((a) => [a.trigger, a.note]),
  ]
    .filter(Boolean)
    .join(' ');
