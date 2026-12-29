/**
 * The only door a species is written through: closed list of fields, sizes,
 * unique ids and images, with the path of every problem. A draft may hold an
 * invalid formula; a published species may not. Pure.
 */
import type {
  IDiet,
  IFood,
  IFormMonster,
  IFormOverride,
  ISummon,
  ISummonEntry,
  ISummonForm,
  IUseOverride,
  IYield,
  TUse,
  ISummoning,
  ISummonLevel,
  ISummonOrigin,
  ISummonPower,
  ISummonSheet,
  ISummonUsage,
  TSummonStatus,
} from '../../db/summons/summon';
import type {
  TKitActionResource,
  TKitActivationKind,
} from '../../db/classes/classKit.d';
import type { PerkType } from '../../db/monsters/monster';
import { LIMIT_PERIODS } from '../classDoc/limits';
import { IMAGE_ID, isImageUrl } from '../imageUrl';
import type { AttributeKey } from '../stats';
import { checkFormula, type IFormulaRules } from './formula';

export interface ISummonError {
  path: string;
  message: string;
}

/** The slug is the server's to give, so it may be absent on the way in. */
export type ISummonInput = Omit<ISummon, 'slug'> & { slug?: string };

export type SummonValidation =
  | { ok: true; summon: ISummonInput }
  | { ok: false; errors: ISummonError[] };

export const SUMMON_LIMITS = {
  name: 80,
  label: 120,
  note: 500,
  summary: 1000,
  text: 20000,
  url: 2000,
  /** What a draft may keep of a formula that is still wrong. */
  draftFormula: 500,
  forms: 20,
  powers: 60,
  levels: 20,
  list: 30,
  yields: 60,
  level: 20,
  sense: 9999,
} as const;

const ATTRIBUTE_KEYS: AttributeKey[] = [
  'str',
  'dex',
  'con',
  'int',
  'wis',
  'cha',
];
const SPEED_MODES = ['walk', 'fly', 'swim', 'climb', 'burrow'] as const;
const ACTIVATION_KINDS: TKitActivationKind[] = [
  'standard',
  'bonus',
  'reaction',
  'movement',
  'full',
  'combined',
  'passive',
  'conditional',
  'free',
  'narrative',
];
const ACTION_RESOURCES: TKitActionResource[] = [
  'standard',
  'bonus',
  'reaction',
  'movement',
];
const PERIODS = [
  ...(Object.keys(LIMIT_PERIODS) as (keyof typeof LIMIT_PERIODS)[]),
  'custom' as const,
];
const PERK_TYPES: PerkType[] = ['atributo', 'habilidade', 'acao', 'classe'];
const SECTIONS = [
  'command',
  'trait',
  'action',
  'bonusAction',
  'reaction',
] as const;
const ACTORS = ['summoner', 'summon', 'none'] as const;
const UNITS = ['round', 'minute', 'hour', 'day', 'custom'] as const;
const USES: readonly TUse[] = ['summon', 'animal'];
const STAGES = ['baby', 'adolescent', 'adult'] as const;
const VARIANTS = ['mutation', 'alternative'] as const;
const ENTRY_GROUPS = [
  'traits',
  'actions',
  'bonusActions',
  'reactions',
] as const;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

const ROOT_KEYS = [
  'slug',
  'name',
  'status',
  'title',
  'family',
  'nature',
  'element',
  'role',
  'icon',
  'summary',
  'description',
  'origin',
  'summoning',
  'forms',
  'powers',
  'levels',
  'categories',
  'habitat',
  'diet',
  'drops',
  'products',
  'overrides',
];
const USAGE_KEYS = [
  'activations',
  'activationMode',
  'trigger',
  'costs',
  'limits',
];
const SUMMONING_KEYS = [
  ...USAGE_KEYS,
  'castRange',
  'maxDistance',
  'duration',
  'activeLimit',
  'requirements',
  'description',
  'dismissal',
  'turn',
  'endsWhen',
  'resummon',
];
const POWER_KEYS = [
  ...USAGE_KEYS,
  'id',
  'name',
  'section',
  'actor',
  'level',
  'formIds',
  'classPowerId',
  'range',
  'duration',
  'target',
  'requirements',
  'summary',
  'description',
  'values',
  'uses',
];
const SHEET_KEYS = [
  'size',
  'area',
  'stats',
  'hp',
  'ac',
  'speed',
  'savingThrows',
  'skills',
  'defenses',
  'senses',
  'languages',
  ...ENTRY_GROUPS,
];

type TRecord = Record<string, unknown>;

const isRecord = (v: unknown): v is TRecord =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const absent = (v: unknown): v is null | undefined =>
  v === undefined || v === null;

const join = (path: string, key: string) => (path ? `${path}.${key}` : key);

/** Drops what is absent, so that a missing field stays missing. */
const clean = <T extends object>(value: T): T =>
  Object.fromEntries(
    Object.entries(value).filter(([, v]) => v !== undefined)
  ) as T;

/** A group sent blank counts as absent, so a form keeps what it inherits. */
const filled = <T extends object>(value: T): T | undefined => {
  const kept = clean(value);
  return Object.keys(kept).length ? kept : undefined;
};

export function validateSummon(input: unknown): SummonValidation {
  const errors: ISummonError[] = [];
  const fail = (path: string, message: string) => {
    errors.push({ path, message });
  };
  const published = isRecord(input) && input.status === 'published';

  // ── Readers ──

  const object = (
    value: unknown,
    path: string,
    keys: readonly string[]
  ): TRecord => {
    if (!isRecord(value)) {
      fail(path, 'Precisa ser um objeto.');
      return {};
    }
    for (const key of Object.keys(value)) {
      if (!keys.includes(key)) fail(join(path, key), 'Campo desconhecido.');
    }
    return value;
  };

  /** Trimmed; an empty text is an absent one. */
  const text = (
    value: unknown,
    path: string,
    max: number
  ): string | undefined => {
    if (absent(value)) return undefined;
    if (typeof value !== 'string') {
      fail(path, 'Precisa ser um texto.');
      return undefined;
    }
    const trimmed = value.trim();
    if (trimmed.length > max) {
      fail(path, `Passa de ${max} caracteres.`);
      return undefined;
    }
    return trimmed || undefined;
  };

  const required = (value: unknown, path: string, max: number): string => {
    // A wrong type or an oversized text already has its own message.
    if (absent(value) || (typeof value === 'string' && !value.trim())) {
      fail(path, 'Campo obrigatório.');
      return '';
    }
    return text(value, path, max) ?? '';
  };

  const oneOf = <T extends string>(
    value: unknown,
    path: string,
    options: readonly T[]
  ): T | undefined => {
    if (options.includes(value as T)) return value as T;
    fail(path, `Use um destes: ${options.join(', ')}.`);
    return undefined;
  };

  const whole = (
    value: unknown,
    path: string,
    min: number,
    max: number
  ): number | undefined => {
    if (absent(value)) return undefined;
    if (
      typeof value !== 'number' ||
      !Number.isInteger(value) ||
      value < min ||
      value > max
    ) {
      fail(path, `Precisa ser um número inteiro de ${min} a ${max}.`);
      return undefined;
    }
    return value;
  };

  const list = <T>(
    value: unknown,
    path: string,
    max: number,
    read: (item: unknown, path: string) => T
  ): T[] | undefined => {
    if (absent(value)) return undefined;
    if (!Array.isArray(value)) {
      fail(path, 'Precisa ser uma lista.');
      return undefined;
    }
    if (value.length > max) {
      fail(path, `Passa de ${max} itens.`);
      return undefined;
    }
    return value.map((item, i) => read(item, `${path}[${i}]`));
  };

  const strings = (value: unknown, path: string) =>
    list(value, path, SUMMON_LIMITS.list, (item, at) =>
      required(item, at, SUMMON_LIMITS.note)
    );

  const unique = (values: string[], pathOf: (i: number) => string) => {
    const seen = new Set<string>();
    values.forEach((value, i) => {
      if (!value) return;
      if (seen.has(value)) fail(pathOf(i), 'Repetido.');
      seen.add(value);
    });
  };

  const id = (value: unknown, path: string) => {
    const found = required(value, path, 64);
    if (found && !ID.test(found)) {
      fail(path, 'Use letras, números, "-" e "_".');
    }
    return found;
  };

  const image = (value: unknown, path: string) => {
    const url = text(value, path, SUMMON_LIMITS.url);
    if (url && !isImageUrl(url)) {
      fail(path, 'Imagem inválida: use um link http(s) ou um envio.');
      return undefined;
    }
    return url;
  };

  // ── Formulas ──

  /** Present text of a formula; checked only when the species is published. */
  const formula = (
    value: unknown,
    path: string,
    rules: IFormulaRules = {}
  ): string | undefined => {
    const source = text(value, path, SUMMON_LIMITS.draftFormula);
    const error = published && source ? checkFormula(source, rules) : null;
    if (error) fail(path, error);
    return source;
  };

  /** A draft keeps the place of a formula not written yet. */
  const requiredFormula = (
    value: unknown,
    path: string,
    rules: IFormulaRules = {}
  ): string => {
    const empty = absent(value) || (typeof value === 'string' && !value.trim());
    if (empty && published) fail(path, 'Escreva um número ou uma fórmula.');
    return formula(value, path, rules) ?? '';
  };

  const INTEGER = { integer: true };

  // ── Parts ──

  const activation = (value: unknown, path: string) => {
    const o = object(value, path, ['kind', 'resources', 'note', 'trigger']);
    return clean({
      kind: oneOf(o.kind, `${path}.kind`, ACTIVATION_KINDS)!,
      resources: list(o.resources, `${path}.resources`, 4, (item, at) =>
        oneOf(item, at, ACTION_RESOURCES)
      ) as TKitActionResource[] | undefined,
      note: text(o.note, `${path}.note`, SUMMON_LIMITS.label),
      trigger: text(o.trigger, `${path}.trigger`, SUMMON_LIMITS.note),
    });
  };

  const usage = (o: TRecord, path: string): ISummonUsage =>
    clean({
      activations: list(
        o.activations,
        join(path, 'activations'),
        SUMMON_LIMITS.list,
        activation
      ),
      activationMode: absent(o.activationMode)
        ? undefined
        : oneOf(o.activationMode, join(path, 'activationMode'), [
            'or',
            'and',
          ] as const),
      trigger: text(o.trigger, join(path, 'trigger'), SUMMON_LIMITS.note),
      costs: list(
        o.costs,
        join(path, 'costs'),
        SUMMON_LIMITS.list,
        (item, at) => {
          const c = object(item, at, ['resource', 'amount', 'text']);
          return clean({
            resource: required(
              c.resource,
              `${at}.resource`,
              SUMMON_LIMITS.name
            ),
            amount: formula(c.amount, `${at}.amount`, INTEGER),
            text: text(c.text, `${at}.text`, SUMMON_LIMITS.note),
          });
        }
      ),
      limits: list(
        o.limits,
        join(path, 'limits'),
        SUMMON_LIMITS.list,
        (item, at) => {
          const l = object(item, at, [
            'max',
            'per',
            'label',
            'reset',
            'appliesTo',
          ]);
          return clean({
            max: requiredFormula(l.max, `${at}.max`, INTEGER),
            per: oneOf(l.per, `${at}.per`, PERIODS)!,
            label: text(l.label, `${at}.label`, SUMMON_LIMITS.label),
            reset: text(l.reset, `${at}.reset`, SUMMON_LIMITS.label),
            appliesTo: text(
              l.appliesTo,
              `${at}.appliesTo`,
              SUMMON_LIMITS.label
            ),
          });
        }
      ),
    });

  const measure = (value: unknown, path: string, rules?: IFormulaRules) => {
    if (absent(value)) return undefined;
    const o = object(value, path, ['formula', 'note']);
    return filled({
      formula: formula(o.formula, `${path}.formula`, rules),
      note: text(o.note, `${path}.note`, SUMMON_LIMITS.note),
    });
  };

  const summoning = (value: unknown, path: string): ISummoning | undefined => {
    if (absent(value)) return undefined;
    const o = object(value, path, SUMMONING_KEYS);

    let duration: ISummoning['duration'];
    if (!absent(o.duration)) {
      const at = `${path}.duration`;
      const d = object(o.duration, at, ['formula', 'unit', 'note']);
      duration = clean({
        formula: formula(d.formula, `${at}.formula`),
        unit: oneOf(d.unit, `${at}.unit`, UNITS)!,
        note: text(d.note, `${at}.note`, SUMMON_LIMITS.note),
      });
    }

    let resummon: ISummoning['resummon'];
    if (!absent(o.resummon)) {
      const at = `${path}.resummon`;
      const keys = ['afterDismissal', 'afterDefeat', 'recovery'] as const;
      const r = object(o.resummon, at, keys);
      resummon = filled(
        Object.fromEntries(
          keys.map((key) => [
            key,
            text(r[key], `${at}.${key}`, SUMMON_LIMITS.summary),
          ])
        )
      );
    }

    return clean({
      ...usage(o, path),
      castRange: measure(o.castRange, `${path}.castRange`),
      maxDistance: measure(o.maxDistance, `${path}.maxDistance`),
      duration,
      activeLimit: measure(o.activeLimit, `${path}.activeLimit`, INTEGER),
      requirements: text(
        o.requirements,
        `${path}.requirements`,
        SUMMON_LIMITS.summary
      ),
      description: text(
        o.description,
        `${path}.description`,
        SUMMON_LIMITS.text
      ),
      dismissal: text(o.dismissal, `${path}.dismissal`, SUMMON_LIMITS.summary),
      turn: text(o.turn, `${path}.turn`, SUMMON_LIMITS.summary),
      endsWhen: text(o.endsWhen, `${path}.endsWhen`, SUMMON_LIMITS.summary),
      resummon,
    });
  };

  const sheet = (value: unknown, path: string): Partial<ISummonSheet> => {
    if (absent(value)) return {};
    const o = object(value, path, SHEET_KEYS);
    const at = (key: string) => `${path}.${key}`;
    const result: Partial<ISummonSheet> = {
      size: text(o.size, at('size'), SUMMON_LIMITS.name),
      area: text(o.area, at('area'), SUMMON_LIMITS.label),
      languages: strings(o.languages, at('languages')),
    };

    if (!absent(o.stats)) {
      const s = object(o.stats, at('stats'), ATTRIBUTE_KEYS);
      result.stats = filled(
        Object.fromEntries(
          ATTRIBUTE_KEYS.map((key) => [
            key,
            formula(s[key], `${at('stats')}.${key}`, {
              integer: true,
              variables: 'invoker',
            }),
          ])
        )
      );
    }

    for (const key of ['hp', 'ac'] as const) {
      if (absent(o[key])) continue;
      const stat = object(o[key], at(key), ['formula', 'note']);
      result[key] = clean({
        formula: requiredFormula(stat.formula, `${at(key)}.formula`, INTEGER),
        note: text(stat.note, `${at(key)}.note`, SUMMON_LIMITS.note),
      });
    }

    if (!absent(o.speed)) {
      const s = object(o.speed, at('speed'), [...SPEED_MODES, 'note']);
      result.speed = filled({
        ...Object.fromEntries(
          SPEED_MODES.map((mode) => [
            mode,
            formula(s[mode], `${at('speed')}.${mode}`),
          ])
        ),
        note: text(s.note, `${at('speed')}.note`, SUMMON_LIMITS.note),
      });
    }

    result.savingThrows = list(
      o.savingThrows,
      at('savingThrows'),
      ATTRIBUTE_KEYS.length,
      (item, p) => {
        const s = object(item, p, ['attribute', 'formula']);
        return {
          attribute: oneOf(s.attribute, `${p}.attribute`, ATTRIBUTE_KEYS)!,
          formula: requiredFormula(s.formula, `${p}.formula`, INTEGER),
        };
      }
    );
    unique(
      (result.savingThrows ?? []).map((s) => s.attribute),
      (i) => `${at('savingThrows')}[${i}].attribute`
    );

    result.skills = list(
      o.skills,
      at('skills'),
      SUMMON_LIMITS.list,
      (item, p) => {
        const s = object(item, p, ['name', 'formula']);
        return {
          name: required(s.name, `${p}.name`, SUMMON_LIMITS.name),
          formula: requiredFormula(s.formula, `${p}.formula`, INTEGER),
        };
      }
    );

    if (!absent(o.defenses)) {
      const keys = [
        'vulnerabilities',
        'resistances',
        'damageImmunities',
        'conditionImmunities',
      ] as const;
      const d = object(o.defenses, at('defenses'), keys);
      result.defenses = clean(
        Object.fromEntries(
          keys.map((key) => [key, strings(d[key], `${at('defenses')}.${key}`)])
        )
      );
    }

    if (!absent(o.senses)) {
      const keys = [
        'passivePerception',
        'darkvision',
        'blindsight',
        'tremorsense',
        'truesight',
      ] as const;
      const s = object(o.senses, at('senses'), keys);
      result.senses = clean(
        Object.fromEntries(
          keys.map((key) => [
            key,
            whole(s[key], `${at('senses')}.${key}`, 0, SUMMON_LIMITS.sense),
          ])
        )
      );
    }

    for (const key of ENTRY_GROUPS) {
      result[key] = list(
        o[key],
        at(key),
        SUMMON_LIMITS.list,
        (item, p): ISummonEntry => {
          const e = object(item, p, ['name', 'description']);
          return clean({
            name: required(e.name, `${p}.name`, SUMMON_LIMITS.label),
            description: text(
              e.description,
              `${p}.description`,
              SUMMON_LIMITS.text
            ),
          });
        }
      );
    }

    return clean(result);
  };

  const flag = (value: unknown, path: string): boolean | undefined => {
    if (absent(value)) return undefined;
    if (typeof value === 'boolean') return value;
    fail(path, 'Precisa ser verdadeiro ou falso.');
    return undefined;
  };

  /** Absent stays absent; anything else has to be one of the options. */
  const optionOf = <T extends string>(
    value: unknown,
    path: string,
    options: readonly T[]
  ) => (absent(value) ? undefined : oneOf(value, path, options));

  const uses = (value: unknown, path: string): TUse[] | undefined => {
    const found = list(value, path, USES.length, (item, at) =>
      oneOf(item, at, USES)
    ) as TUse[] | undefined;
    unique(found ?? [], (i) => `${path}[${i}]`);
    return found?.length ? found : undefined;
  };

  const itemSlug = (value: unknown, path: string) => {
    const slug = text(value, path, SUMMON_LIMITS.label);
    if (slug && !SLUG.test(slug)) fail(path, 'Endereço inválido.');
    return slug;
  };

  const monster = (value: unknown, path: string): IFormMonster | undefined => {
    if (absent(value)) return undefined;
    const o = object(value, path, ['id', 'useSheet']);
    const found = required(o.id, `${path}.id`, 24);
    if (found && !IMAGE_ID.test(found)) {
      fail(`${path}.id`, 'Referência inválida.');
    }
    return clean({
      id: found,
      useSheet: flag(o.useSheet, `${path}.useSheet`),
    });
  };

  const food = (value: unknown, path: string): IFood[] | undefined => {
    const found = list(value, path, SUMMON_LIMITS.list, (item, at) => {
      const f = object(item, at, ['name', 'itemSlug', 'note']);
      return clean({
        name: required(f.name, `${at}.name`, SUMMON_LIMITS.label),
        itemSlug: itemSlug(f.itemSlug, `${at}.itemSlug`),
        note: text(f.note, `${at}.note`, SUMMON_LIMITS.note),
      });
    });
    return found?.length ? found : undefined;
  };

  const diet = (value: unknown): IDiet | undefined => {
    if (absent(value)) return undefined;
    const o = object(value, 'diet', [
      'type',
      'accepted',
      'preferred',
      'unsuitable',
      'notes',
    ]);
    return filled({
      type: text(o.type, 'diet.type', SUMMON_LIMITS.label),
      accepted: food(o.accepted, 'diet.accepted'),
      preferred: food(o.preferred, 'diet.preferred'),
      unsuitable: food(o.unsuitable, 'diet.unsuitable'),
      notes: text(o.notes, 'diet.notes', SUMMON_LIMITS.summary),
    });
  };

  const yields = (
    value: unknown,
    path: 'drops' | 'products'
  ): IYield[] | undefined => {
    const keys = ['id', 'name', 'itemSlug', 'quantity', 'chance'];
    keys.push('conditions', 'formIds');
    if (path === 'products') keys.push('frequency');
    const found = list(value, path, SUMMON_LIMITS.yields, (item, at) => {
      const y = object(item, at, keys);
      const short = (key: string, max: number) =>
        text(y[key], `${at}.${key}`, max);
      const formIds = list(
        y.formIds,
        `${at}.formIds`,
        SUMMON_LIMITS.forms,
        (formId, p) => id(formId, p)
      );
      return clean({
        id: id(y.id, `${at}.id`),
        name: required(y.name, `${at}.name`, SUMMON_LIMITS.label),
        itemSlug: itemSlug(y.itemSlug, `${at}.itemSlug`),
        quantity: short('quantity', SUMMON_LIMITS.label),
        chance: short('chance', SUMMON_LIMITS.label),
        conditions: short('conditions', SUMMON_LIMITS.note),
        frequency: short('frequency', SUMMON_LIMITS.label),
        formIds: formIds?.length ? formIds : undefined,
      });
    });
    unique(
      (found ?? []).map((y) => y.id),
      (i) => `${path}[${i}].id`
    );
    return found?.length ? found : undefined;
  };

  const overrides = (
    value: unknown,
    formIds: Set<string>
  ): ISummon['overrides'] => {
    if (absent(value)) return undefined;
    const o = object(value, 'overrides', USES);

    const formOverride = (item: unknown, at: string): IFormOverride => {
      const f = object(item, at, ['description', 'image', 'sheet']);
      return clean({
        description: text(
          f.description,
          `${at}.description`,
          SUMMON_LIMITS.text
        ),
        image: image(f.image, `${at}.image`),
        sheet: filled(sheet(f.sheet, `${at}.sheet`)),
      });
    };

    const overrideOfUse = (use: TUse): IUseOverride | undefined => {
      if (absent(o[use])) return undefined;
      const path = `overrides.${use}`;
      const u = object(o[use], path, [
        'summary',
        'description',
        'role',
        'forms',
      ]);
      let forms: IUseOverride['forms'];
      if (!absent(u.forms)) {
        if (!isRecord(u.forms)) fail(`${path}.forms`, 'Precisa ser um objeto.');
        else {
          const entries = Object.entries(u.forms).flatMap(([formId, item]) => {
            const at = `${path}.forms.${formId}`;
            if (!formIds.has(formId)) {
              fail(at, 'Essa forma não existe.');
              return [];
            }
            const read = filled(formOverride(item, at));
            return read ? [[formId, read] as const] : [];
          });
          if (entries.length) forms = Object.fromEntries(entries);
        }
      }
      return filled({
        summary: text(u.summary, `${path}.summary`, SUMMON_LIMITS.summary),
        description: text(
          u.description,
          `${path}.description`,
          SUMMON_LIMITS.text
        ),
        role: text(u.role, `${path}.role`, SUMMON_LIMITS.label),
        forms,
      });
    };

    return filled({
      summon: overrideOfUse('summon'),
      animal: overrideOfUse('animal'),
    });
  };

  const form = (value: unknown, path: string): ISummonForm => {
    const o = object(value, path, [
      'id',
      'name',
      'level',
      'image',
      'description',
      'sheet',
      'summoning',
      'stage',
      'variant',
      'parentId',
      'evolution',
      'hidden',
      'staffNotes',
      'monster',
    ]);
    return clean({
      id: id(o.id, `${path}.id`),
      name: required(o.name, `${path}.name`, SUMMON_LIMITS.name),
      level: whole(o.level, `${path}.level`, 1, SUMMON_LIMITS.level),
      image: image(o.image, `${path}.image`),
      description: text(
        o.description,
        `${path}.description`,
        SUMMON_LIMITS.text
      ),
      sheet: sheet(o.sheet, `${path}.sheet`),
      summoning: summoning(o.summoning, `${path}.summoning`),
      stage: optionOf(o.stage, `${path}.stage`, STAGES),
      variant: optionOf(o.variant, `${path}.variant`, VARIANTS),
      parentId: absent(o.parentId)
        ? undefined
        : text(o.parentId, `${path}.parentId`, 64),
      evolution: text(o.evolution, `${path}.evolution`, SUMMON_LIMITS.summary),
      hidden: flag(o.hidden, `${path}.hidden`),
      staffNotes: text(
        o.staffNotes,
        `${path}.staffNotes`,
        SUMMON_LIMITS.summary
      ),
      monster: monster(o.monster, `${path}.monster`),
    });
  };

  const power = (value: unknown, path: string): ISummonPower => {
    const o = object(value, path, POWER_KEYS);
    const short = (key: string, max: number) =>
      text(o[key], `${path}.${key}`, max);
    return clean({
      ...usage(o, path),
      id: id(o.id, `${path}.id`),
      name: required(o.name, `${path}.name`, SUMMON_LIMITS.label),
      section: oneOf(o.section, `${path}.section`, SECTIONS)!,
      actor: oneOf(o.actor, `${path}.actor`, ACTORS)!,
      level: whole(o.level, `${path}.level`, 1, SUMMON_LIMITS.level),
      formIds: list(
        o.formIds,
        `${path}.formIds`,
        SUMMON_LIMITS.forms,
        (item, at) => id(item, at)
      ),
      classPowerId: short('classPowerId', SUMMON_LIMITS.label),
      range: short('range', SUMMON_LIMITS.note),
      duration: short('duration', SUMMON_LIMITS.note),
      target: short('target', SUMMON_LIMITS.note),
      requirements: short('requirements', SUMMON_LIMITS.summary),
      summary: short('summary', SUMMON_LIMITS.summary),
      description: short('description', SUMMON_LIMITS.text),
      values: list(
        o.values,
        `${path}.values`,
        SUMMON_LIMITS.list,
        (item, at) => {
          const v = object(item, at, ['label', 'formula', 'unit']);
          return clean({
            label: required(v.label, `${at}.label`, SUMMON_LIMITS.label),
            formula: requiredFormula(v.formula, `${at}.formula`),
            unit: text(v.unit, `${at}.unit`, SUMMON_LIMITS.name),
          });
        }
      ),
      uses: uses(o.uses, `${path}.uses`),
    });
  };

  const level = (value: unknown, path: string): ISummonLevel => {
    const o = object(value, path, [
      'level',
      'title',
      'pending',
      'acquiredPerks',
    ]);
    if (absent(o.level)) fail(`${path}.level`, 'Campo obrigatório.');
    if (!absent(o.pending) && typeof o.pending !== 'boolean') {
      fail(`${path}.pending`, 'Precisa ser verdadeiro ou falso.');
    }
    const perks = list(
      o.acquiredPerks,
      `${path}.acquiredPerks`,
      SUMMON_LIMITS.list,
      (item, at) => {
        const p = object(item, at, [
          'type',
          'name',
          'description',
          'attribute',
          'value',
        ]);
        return clean({
          type: oneOf(p.type, `${at}.type`, PERK_TYPES)!,
          name: text(p.name, `${at}.name`, SUMMON_LIMITS.label),
          description: text(
            p.description,
            `${at}.description`,
            SUMMON_LIMITS.text
          ),
          attribute: absent(p.attribute)
            ? undefined
            : oneOf(p.attribute, `${at}.attribute`, ATTRIBUTE_KEYS),
          value: whole(p.value, `${at}.value`, -99, 99),
        });
      }
    );
    return clean({
      level: whole(o.level, `${path}.level`, 1, SUMMON_LIMITS.level)!,
      title: text(o.title, `${path}.title`, SUMMON_LIMITS.label),
      pending: typeof o.pending === 'boolean' ? o.pending : undefined,
      acquiredPerks: perks ?? [],
    });
  };

  const origin = (value: unknown): ISummonOrigin | undefined => {
    if (absent(value)) return undefined;
    const o = object(value, 'origin', [
      'classSlug',
      'className',
      'archetypeSlug',
      'archetypeName',
      'unlockLevel',
    ]);
    return clean({
      classSlug: required(o.classSlug, 'origin.classSlug', SUMMON_LIMITS.label),
      className: required(o.className, 'origin.className', SUMMON_LIMITS.label),
      archetypeSlug: text(
        o.archetypeSlug,
        'origin.archetypeSlug',
        SUMMON_LIMITS.label
      ),
      archetypeName: text(
        o.archetypeName,
        'origin.archetypeName',
        SUMMON_LIMITS.label
      ),
      unlockLevel: whole(
        o.unlockLevel,
        'origin.unlockLevel',
        1,
        SUMMON_LIMITS.level
      ),
    });
  };

  // ── Root ──

  const root = object(input, '', ROOT_KEYS);
  const status: TSummonStatus = absent(root.status)
    ? 'draft'
    : (oneOf(root.status, 'status', ['draft', 'published'] as const) ??
      'draft');

  const slug = text(root.slug, 'slug', SUMMON_LIMITS.label);
  if (slug && !SLUG.test(slug)) fail('slug', 'Endereço inválido.');

  const forms = list(root.forms, 'forms', SUMMON_LIMITS.forms, form);
  if (!Array.isArray(root.forms) || !root.forms.length) {
    fail('forms', 'A espécie precisa de ao menos uma forma.');
  }
  unique(
    (forms ?? []).map((f) => f.id),
    (i) => `forms[${i}].id`
  );

  const powers = list(root.powers, 'powers', SUMMON_LIMITS.powers, power) ?? [];
  unique(
    powers.map((p) => p.id),
    (i) => `powers[${i}].id`
  );
  const formIds = new Set((forms ?? []).map((f) => f.id));
  const drops = yields(root.drops, 'drops');
  const products = yields(root.products, 'products');
  for (const [path, records] of [
    ['powers', powers],
    ['drops', drops ?? []],
    ['products', products ?? []],
  ] as const) {
    records.forEach((record, i) =>
      record.formIds?.forEach((formId, j) => {
        if (formId && !formIds.has(formId)) {
          fail(`${path}[${i}].formIds[${j}]`, 'Essa forma não existe.');
        }
      })
    );
  }

  // The origin comes first, which also keeps the tree free of cycles.
  const before = new Set<string>();
  (forms ?? []).forEach((f, i) => {
    if (f.parentId && !before.has(f.parentId)) {
      fail(`forms[${i}].parentId`, 'A forma de origem precisa vir antes.');
    }
    before.add(f.id);
  });
  if (published && forms?.[0]?.hidden) {
    fail('forms[0].hidden', 'A primeira forma não pode ser oculta.');
  }

  const levels = list(root.levels, 'levels', SUMMON_LIMITS.levels, level) ?? [];
  unique(
    levels.map((l) => String(l.level ?? '')),
    (i) => `levels[${i}].level`
  );

  const short = (key: string, max: number) => text(root[key], key, max);
  const summon: ISummonInput = clean({
    slug,
    name: required(root.name, 'name', SUMMON_LIMITS.name),
    status,
    title: short('title', SUMMON_LIMITS.label),
    family: short('family', SUMMON_LIMITS.label),
    nature: short('nature', SUMMON_LIMITS.label),
    element: short('element', SUMMON_LIMITS.label),
    role: short('role', SUMMON_LIMITS.label),
    icon: image(root.icon, 'icon'),
    summary: short('summary', SUMMON_LIMITS.summary),
    description: short('description', SUMMON_LIMITS.text),
    origin: origin(root.origin),
    summoning: summoning(root.summoning, 'summoning'),
    forms: forms ?? [],
    powers,
    levels,
    categories: uses(root.categories, 'categories'),
    habitat: short('habitat', SUMMON_LIMITS.summary),
    diet: diet(root.diet),
    drops,
    products,
    overrides: overrides(root.overrides, formIds),
  });

  return errors.length ? { ok: false, errors } : { ok: true, summon };
}
