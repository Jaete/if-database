// Pure evaluation of the schema subset against a value: which fields are
// visible right now, which control draws each one, and the numeric limits.

import type { FormValue, IFormField, IFormSchema } from './types';

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/** `undefined`, `null` and blank text count as "nothing typed". */
export const isBlank = (v: unknown): boolean =>
  v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

/** Follows `$ref: "#/$defs/name"` (siblings of the `$ref` win over the target). */
export function resolveRef(
  root: IFormSchema,
  schema: IFormSchema
): IFormSchema {
  let current = schema;
  for (let hops = 0; current.$ref; hops += 1) {
    const name = /^#\/\$defs\/(.+)$/.exec(current.$ref)?.[1];
    const target = name ? root.$defs?.[name] : undefined;
    if (!target || hops > 8) throw new Error(`Unresolved $ref ${current.$ref}`);
    const siblings = { ...current };
    delete siblings.$ref;
    current = { ...target, ...siblings };
  }
  return current;
}

/** True for a boolean that mirrors whether a sibling text is filled. */
export const isVirtual = (schema: IFormSchema): boolean =>
  !!schema['ui:options']?.presenceOf;

/**
 * The value the conditions read: the stored object plus its virtual booleans
 * (`presenceOf`), which are not stored.
 */
export function viewOf(
  root: IFormSchema,
  schema: IFormSchema,
  data: FormValue
): FormValue {
  const view: FormValue = { ...data };
  const properties = resolveRef(root, schema).properties ?? {};
  for (const [key, property] of Object.entries(properties)) {
    const sibling = resolveRef(root, property)['ui:options']?.presenceOf;
    if (sibling) view[key] = !isBlank(data[sibling]);
  }
  return view;
}

/** Does `view` satisfy the (property-level) conditions of `condition`? */
function matches(
  root: IFormSchema,
  condition: IFormSchema,
  view: FormValue
): boolean {
  const shape = resolveRef(root, condition);
  for (const [key, raw] of Object.entries(shape.properties ?? {})) {
    const rule = resolveRef(root, raw);
    const value = view[key];
    if ('const' in rule && !same(value, rule.const)) return false;
    if (rule.enum && !rule.enum.some((option) => option === value))
      return false;
    // A nested object rule (`source: { properties: { mode: { const } } }`).
    if (rule.properties) {
      if (typeof value !== 'object' || value === null) return false;
      if (!matches(root, rule, value as FormValue)) return false;
    }
    const num = typeof value === 'number';
    if (rule.minimum !== undefined && !(num && value >= rule.minimum)) {
      return false;
    }
    if (rule.maximum !== undefined && !(num && value <= rule.maximum)) {
      return false;
    }
    const text = typeof value === 'string';
    if (
      rule.minLength !== undefined &&
      !(text && value.length >= rule.minLength)
    ) {
      return false;
    }
    if (
      rule.maxLength !== undefined &&
      !(text && value.length <= rule.maxLength)
    ) {
      return false;
    }
  }
  return (shape.required ?? []).every((key) => view[key] !== undefined);
}

/**
 * The property every variant of a `oneOf` pins with `const`: the variant
 * choice. Null when the variants do not share one.
 */
export function discriminatorKey(
  root: IFormSchema,
  variants: readonly IFormSchema[]
): string | null {
  if (variants.length === 0) return null;
  const shapes = variants.map((variant) => resolveRef(root, variant));
  const pinned = (shape: IFormSchema, key: string) => {
    const property = shape.properties?.[key];
    return !!property && 'const' in resolveRef(root, property);
  };
  return (
    Object.keys(shapes[0].properties ?? {}).find((key) =>
      shapes.every((shape) => pinned(shape, key))
    ) ?? null
  );
}

/**
 * The fields of an object schema for `view`, in display order. Fields revealed
 * by a condition (dependencies, if/then/else, oneOf) come right after the
 * control that reveals them and carry its key as `trigger`.
 */
export function activeFields(
  root: IFormSchema,
  schema: IFormSchema,
  view: FormValue
): IFormField[] {
  const base = resolveRef(root, schema);
  const fields: IFormField[] = [];
  const required = new Set<string>(base.required ?? []);

  const place = (key: string, raw: IFormSchema, trigger?: string) => {
    const property = resolveRef(root, raw);
    const at = fields.findIndex((field) => field.key === key);
    if (at >= 0) {
      // A branch refines a property that is already there; its `const` only
      // selects the branch, it must not turn the control into a fixed value.
      const refine = { ...property };
      delete refine.const;
      fields[at] = {
        ...fields[at],
        schema: { ...fields[at].schema, ...refine },
      };
      return;
    }
    const field: IFormField = { key, schema: property, required: false };
    if (!trigger) {
      fields.push(field);
      return;
    }
    field.trigger = trigger;
    let index = fields.findIndex((other) => other.key === trigger);
    if (index < 0) {
      fields.push(field);
      return;
    }
    index += 1;
    while (index < fields.length && fields[index].trigger === trigger) {
      index += 1;
    }
    fields.splice(index, 0, field);
  };

  const apply = (branch: IFormSchema, trigger: string | undefined) => {
    const shape = resolveRef(root, branch);
    for (const [key, property] of Object.entries(shape.properties ?? {})) {
      place(key, property, trigger);
    }
    for (const key of shape.required ?? []) required.add(key);
    conditions(shape, trigger);
  };

  const conditions = (shape: IFormSchema, inherited: string | undefined) => {
    for (const [key, rule] of Object.entries(shape.dependencies ?? {})) {
      if (view[key] === undefined || view[key] === null) continue;
      if (Array.isArray(rule)) {
        for (const name of rule) required.add(name);
      } else {
        apply(rule as IFormSchema, key);
      }
    }
    if (shape.if) {
      const [first] = Object.keys(resolveRef(root, shape.if).properties ?? {});
      const branch = matches(root, shape.if, view) ? shape.then : shape.else;
      if (branch) apply(branch, first ?? inherited);
    }
    if (shape.oneOf) {
      const key = discriminatorKey(root, shape.oneOf);
      const variant = shape.oneOf.find((candidate) => {
        const resolved = resolveRef(root, candidate);
        if (key === null) return matches(root, resolved, view);
        const pinned = resolveRef(root, resolved.properties![key]);
        return same(pinned.const, view[key]);
      });
      if (variant) apply(variant, key ?? inherited);
    }
  };

  for (const [key, property] of Object.entries(base.properties ?? {})) {
    place(key, property);
  }
  conditions(base, undefined);

  // The variant choice takes its options (values and names) from the variants.
  const choice = base.oneOf ? discriminatorKey(root, base.oneOf) : null;
  const variants = base.oneOf?.map((variant) => resolveRef(root, variant));
  return fields.map((field) => {
    const isRequired = required.has(field.key);
    if (field.key !== choice || !variants) {
      return { ...field, required: isRequired };
    }
    const pinned = variants.map(
      (variant) => resolveRef(root, variant.properties![choice]).const as string
    );
    const values = field.schema.enum ?? pinned;
    return {
      ...field,
      required: isRequired,
      schema: {
        type: 'string',
        ...field.schema,
        enum: values,
        enumNames:
          field.schema.enumNames ??
          values.map((value) => {
            const at = pinned.indexOf(value as string);
            return at >= 0
              ? (variants[at].title ?? String(value))
              : String(value);
          }),
      },
    };
  });
}

/** The fields shown for `data` (virtual booleans included, in place). */
export function visibleFields(
  schema: IFormSchema,
  data: FormValue,
  root: IFormSchema = schema
): IFormField[] {
  return activeFields(root, schema, viewOf(root, schema, data));
}

/** The label of a field: its title, or its key. */
export const fieldLabel = (field: IFormField): string =>
  field.schema.title ?? field.key;

/** Name of the control that draws a field (see the widget registry). */
export function widgetFor(schema: IFormSchema, root: IFormSchema): string {
  const named = schema['ui:widget'];
  if (named) return named;
  if (schema.readOnly) return 'readonly';
  switch (schema.type) {
    case 'object':
      return 'object';
    case 'boolean':
      return 'switch';
    case 'array': {
      const item = schema.items ? resolveRef(root, schema.items) : null;
      if (item?.type === 'object') return 'object-list';
      return item?.type === 'string' ? 'lines' : 'unsupported';
    }
    case 'integer':
    case 'number':
      return schema.minimum !== undefined && schema.maximum !== undefined
        ? 'stepper'
        : 'number';
    default:
      if (schema.enum) return schema.enum.length <= 3 ? 'segmented' : 'select';
      return 'text';
  }
}

/** Value to use for a field that has none (its `default`, or its `const`). */
export function defaultValue(schema: IFormSchema): unknown {
  if (schema.default !== undefined) return structuredClone(schema.default);
  return 'const' in schema ? structuredClone(schema.const) : undefined;
}

/** `minItems` / `maxItems` of a list (no upper bound when absent). */
export const listLimits = (schema: IFormSchema) => ({
  min: schema.minItems ?? 0,
  max: schema.maxItems ?? Number.POSITIVE_INFINITY,
});

/** Rounds an integer and keeps `n` inside `minimum` / `maximum`. */
export function clampNumber(schema: IFormSchema, n: number): number {
  let next = schema.type === 'integer' ? Math.round(n) : n;
  if (schema.minimum !== undefined) next = Math.max(next, schema.minimum);
  if (schema.maximum !== undefined) next = Math.min(next, schema.maximum);
  return next;
}
