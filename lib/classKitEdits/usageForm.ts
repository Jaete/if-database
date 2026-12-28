/**
 * The staff form of one ability, between the string values the edit route takes
 * and the draft the form holds. Pure: tested in node.
 */
import type {
  IKitActivation,
  IKitCost,
  IKitLimit,
} from '../../db/classes/classKit.d';
import type { IClassViewPower } from '../classView/types';
import {
  fromType,
  labelOf,
  limitText,
  NO_ACTIVATION,
  type IPowerUsage,
} from '../classView/usage';
import {
  ACTIVATION_FIELDS,
  isUsageJsonField,
  parseUsage,
  serializeUsage,
  type TUsageJsonField,
} from './usage';
import type { TFormValues } from './screen';

const LINES = ['trigger', 'duration', 'range', 'limitNote'] as const;

const safe = (field: TUsageJsonField, data: unknown) => {
  try {
    return serializeUsage(field, data);
  } catch {
    return data === undefined ? '' : JSON.stringify(data);
  }
};

/** The "Uso" values of an ability as the screen shows it. */
export const usageValues = (power: IClassViewPower): TFormValues => ({
  trigger: power.trigger ?? '',
  duration: power.duration ?? '',
  range: power.range ?? '',
  limitNote: power.limitNote ?? '',
  activationMode: power.activationMode ?? '',
  activationVariesBy: safe('activationVariesBy', power.activationVariesBy),
  feature: safe('feature', power.feature),
  activations: safe('activations', power.activations),
  limits: safe('limits', power.limits),
  costs: safe('costs', power.staff?.costs),
});

export interface IPowerDraft {
  name: string;
  summary: string;
  description: string;
  tables: string;
  trigger: string;
  duration: string;
  range: string;
  limitNote: string;
  activations: IKitActivation[];
  mode: 'or' | 'and' | '';
  /** `null`: it does not vary. */
  variesBy: string | null;
  feature: boolean;
  limits: IKitLimit[];
  costs: IKitCost[];
}

/** An ability without the structured fields opens with what `type` says. */
export function toDraft(values: TFormValues, type?: string): IPowerDraft {
  const stated = ACTIVATION_FIELDS.some(
    (field) => field !== 'activationMode' && values[field]
  );
  const old = stated ? {} : fromType(type);
  const variesBy = parseUsage<string>(values.activationVariesBy);
  return {
    name: values.name ?? '',
    summary: values.summary ?? '',
    description: values.description ?? '',
    tables: values.tables ?? '',
    trigger: values.trigger ?? '',
    duration: values.duration ?? '',
    range: values.range ?? '',
    limitNote: values.limitNote ?? '',
    activations:
      parseUsage<IKitActivation[]>(values.activations) ?? old.activations ?? [],
    mode:
      (values.activationMode as IPowerDraft['mode']) ||
      old.activationMode ||
      '',
    variesBy: variesBy ?? old.activationVariesBy ?? null,
    feature: !!values.feature || !!old.feature,
    limits: parseUsage<IKitLimit[]>(values.limits) ?? [],
    costs: parseUsage<IKitCost[]>(values.costs) ?? [],
  };
}

function serialize(draft: IPowerDraft): TFormValues {
  const several = draft.activations.length > 1 && draft.variesBy === null;
  return {
    name: draft.name,
    summary: draft.summary,
    description: draft.description,
    tables: draft.tables,
    ...Object.fromEntries(LINES.map((f) => [f, draft[f].trim()])),
    activations: draft.feature ? '' : safe('activations', draft.activations),
    activationMode: several && !draft.feature ? draft.mode : '',
    activationVariesBy:
      draft.feature || draft.variesBy === null
        ? ''
        : safe('activationVariesBy', draft.variesBy),
    feature: safe('feature', draft.feature),
    limits: safe('limits', draft.limits),
    costs: safe('costs', draft.costs),
  };
}

/**
 * The values to submit. What the form did not touch goes back exactly as it
 * opened, so only real changes are written.
 */
export function draftValues(
  values: TFormValues,
  draft: IPowerDraft,
  type?: string
): TFormValues {
  const before = serialize(toDraft(values, type));
  const after = serialize(draft);
  const changed = (field: string) => after[field] !== before[field];
  // Stating one part of an old ability states the whole classification, or
  // the rest of what `type` said would be lost.
  const restate =
    ACTIVATION_FIELDS.some(changed) &&
    !values.activations &&
    !values.activationVariesBy &&
    !values.feature;
  return {
    ...values,
    ...Object.fromEntries(
      Object.entries(after).filter(
        ([field]) =>
          changed(field) ||
          (restate && (ACTIVATION_FIELDS as readonly string[]).includes(field))
      )
    ),
    // "No activation" must be written, or `type` would speak again.
    ...(restate && !draft.feature && draft.variesBy === null
      ? { activations: after.activations }
      : {}),
  };
}

/** The draft as the screens would show it (the "Como fica" preview). */
export function draftUsage(
  draft: IPowerDraft,
  powerName: (id: string) => string | undefined
): IPowerUsage {
  const cost = draft.costs
    .map((c) => c.text.trim())
    .filter(Boolean)
    .join(' + ');
  return {
    ...(cost ? { cost } : {}),
    ...(draft.feature
      ? { feature: true }
      : {
          activations: draft.activations,
          ...(draft.variesBy !== null
            ? { activationVariesBy: draft.variesBy }
            : {}),
          ...(draft.mode ? { activationMode: draft.mode } : {}),
        }),
    ...Object.fromEntries(
      LINES.filter((f) => draft[f].trim()).map((f) => [f, draft[f]])
    ),
    limits: draft.limits.map(({ variations, ...limit }) => ({
      ...limit,
      ...(variations
        ? {
            variations: variations.map((v) => ({
              ...v,
              ...(v.powerId ? { powerName: powerName(v.powerId) } : {}),
            })),
          }
        : {}),
    })),
  };
}

const activationText = (a: IKitActivation) => {
  const name = labelOf({ activations: [a] }).text;
  const extra = [a.note, a.trigger && `gatilho: ${a.trigger}`].filter(Boolean);
  return extra.length ? `${name} (${extra.join('; ')})` : name;
};

/**
 * A stored value of a "Uso" field in words, for the list of edits. `null` when
 * the field is not one of them.
 */
export function usageValueText(
  field: string,
  value: string,
  powerName: (id: string) => string | undefined = () => undefined
): string | null {
  if ((LINES as readonly string[]).includes(field)) return value || 'vazio';
  if (field === 'activationMode') {
    if (value === 'and') return 'Partes separadas';
    return value === 'or' ? 'Uma das opções' : 'vazio';
  }
  if (!isUsageJsonField(field)) return null;
  const data = parseUsage<unknown>(value);
  if (data === undefined) return 'vazio';
  // A document value out of shape is told, never printed as it is stored.
  try {
    switch (field) {
      case 'feature':
        return 'Característica';
      case 'activationVariesBy':
        return data ? `Varia por ${String(data)}` : 'Varia';
      case 'activations':
        return (
          (data as IKitActivation[]).map(activationText).join(', ') ||
          NO_ACTIVATION
        );
      case 'limits':
        return (data as IKitLimit[])
          .map(({ variations, ...limit }) =>
            limitText({
              ...limit,
              variations: variations?.map((v) => ({
                ...v,
                powerName: v.powerId ? powerName(v.powerId) : undefined,
              })),
            })
          )
          .join('; ');
      case 'costs':
        return (data as IKitCost[])
          .map((c) => c.text || [c.amount, c.resource].join(' ').trim())
          .join(' + ');
    }
  } catch {
    return 'valor fora do formato';
  }
}
