// Pure planning of an edit: the change itself plus everything it cascades to
// (fields that stop being visible keep their value in a stash; fields that
// appear get it back, or their default), so switching a variant and coming back
// restores each variant as it was.

import type { FormValue, IFormField, IFormSchema } from './types';
import {
  activeFields,
  defaultValue,
  isBlank,
  isVirtual,
  resolveRef,
  viewOf,
} from './eval';

/** A write at `path` inside the edited object; `undefined` removes the key. */
export interface IPatch {
  path: string[];
  value: unknown;
}

/** Values of hidden fields, by variant: lives in the editor session only. */
export type FormStash = Readonly<Record<string, unknown>>;

export interface IChangeInput {
  schema: IFormSchema;
  /** Schema to resolve `$ref` against; defaults to `schema`. */
  root?: IFormSchema;
  data: FormValue;
  stash: FormStash;
  /** Identity of the form (a block id): stash keys do not move with the layout. */
  scope: string;
  path: string[];
  value: unknown;
}

export interface IChangePlan {
  /** The edit first, then what it cascaded to. */
  patches: IPatch[];
  stash: FormStash;
  /** Titles of the fields that just appeared (for the live region). */
  revealed: string[];
}

const typeOf = (field: IFormField) => field.schema.type ?? '';

/** Immutable write of `value` at `path` (objects and arrays; undefined removes). */
export function setAt<T>(
  source: T,
  path: readonly string[],
  value: unknown
): T {
  if (path.length === 0) return value as T;
  const [key, ...rest] = path;
  if (Array.isArray(source)) {
    const copy = [...source];
    copy[Number(key)] = setAt(copy[Number(key)], rest, value);
    return copy as T;
  }
  const copy: Record<string, unknown> = {
    ...(source as FormValue | undefined),
  };
  const next = setAt(copy[key], rest, value);
  if (rest.length === 0 && value === undefined) delete copy[key];
  else copy[key] = next;
  return copy as T;
}

export function applyPatches<T>(data: T, patches: readonly IPatch[]): T {
  return patches.reduce(
    (acc, patch) => setAt(acc, patch.path, patch.value),
    data
  );
}

/** The object schema and value that own the last key of `path`. */
function ownerOf(
  root: IFormSchema,
  schema: IFormSchema,
  data: FormValue,
  parent: readonly string[]
): { schema: IFormSchema; data: FormValue } | null {
  let node: { schema: IFormSchema; data: unknown } = { schema, data };
  for (const segment of parent) {
    const shape = resolveRef(root, node.schema);
    if (Array.isArray(node.data)) {
      if (!shape.items) return null;
      node = {
        schema: resolveRef(root, shape.items),
        data: node.data[Number(segment)],
      };
      continue;
    }
    const current = (node.data ?? {}) as FormValue;
    const field = activeFields(root, shape, viewOf(root, shape, current)).find(
      (candidate) => candidate.key === segment
    );
    if (!field) return null;
    node = { schema: field.schema, data: current[segment] };
  }
  return { schema: node.schema, data: (node.data ?? {}) as FormValue };
}

const stashKey = (
  scope: string,
  parent: readonly string[],
  field: IFormField
) => `${scope}:${parent.join('.')}:${field.key}:${typeOf(field)}`;

/**
 * What an edit of `path` writes. Changing a control that reveals fields hides
 * the ones that no longer apply (their value goes to the stash, or is emptied
 * or kept per `ui:options.whenHidden`) and shows the new ones with their
 * stashed value, or their `default` when there is nothing to bring back.
 */
export function planChange(input: IChangeInput): IChangePlan {
  const root = input.root ?? input.schema;
  const parentPath = input.path.slice(0, -1);
  const key = input.path[input.path.length - 1];
  const owner = ownerOf(root, input.schema, input.data, parentPath);
  const direct: IPatch = { path: input.path, value: input.value };
  if (!owner) return { patches: [direct], stash: input.stash, revealed: [] };

  const stash: Record<string, unknown> = { ...input.stash };
  const revealed: string[] = [];
  const original = owner.data;
  const virtual = isVirtual(
    activeFields(root, owner.schema, viewOf(root, owner.schema, original)).find(
      (field) => field.key === key
    )?.schema ?? {}
  );

  let current: FormValue = virtual
    ? { ...original }
    : { ...original, [key]: input.value };
  let before = activeFields(
    root,
    owner.schema,
    viewOf(root, owner.schema, original)
  );
  let view = virtual
    ? { ...viewOf(root, owner.schema, original), [key]: input.value }
    : viewOf(root, owner.schema, current);

  for (let round = 0; round < 4; round += 1) {
    const after = activeFields(root, owner.schema, view);
    const was = new Map(before.map((field) => [field.key, typeOf(field)]));
    const now = new Map(after.map((field) => [field.key, typeOf(field)]));
    const next: FormValue = { ...current };

    for (const field of before) {
      if (now.get(field.key) === typeOf(field) || isVirtual(field.schema)) {
        continue;
      }
      const mode = field.schema['ui:options']?.whenHidden ?? 'omit';
      if (mode === 'keep') continue;
      const value = next[field.key];
      if (!isBlank(value)) {
        stash[stashKey(input.scope, parentPath, field)] = value;
      }
      if (
        mode === 'empty' &&
        (typeof value === 'string' || value === undefined)
      ) {
        next[field.key] = '';
      } else {
        delete next[field.key];
      }
    }
    for (const field of after) {
      if (was.get(field.key) === typeOf(field) || isVirtual(field.schema)) {
        continue;
      }
      // A stored value the form never draws is not worth announcing.
      if (
        field.schema['ui:widget'] !== 'hidden' &&
        !revealed.includes(field.schema.title ?? field.key)
      ) {
        revealed.push(field.schema.title ?? field.key);
      }
      if (!isBlank(next[field.key])) continue;
      const kept = stash[stashKey(input.scope, parentPath, field)];
      const value = kept !== undefined ? kept : defaultValue(field.schema);
      if (value !== undefined) next[field.key] = value;
    }

    const settled = JSON.stringify(next) === JSON.stringify(current);
    current = next;
    before = after;
    view = viewOf(root, owner.schema, current);
    if (settled) break;
  }

  const patches: IPatch[] = [direct];
  if (virtual) patches.length = 0;
  const keys = new Set([...Object.keys(original), ...Object.keys(current)]);
  for (const name of keys) {
    if (name === key && !virtual) continue;
    if (JSON.stringify(original[name]) === JSON.stringify(current[name]))
      continue;
    patches.push({ path: [...parentPath, name], value: current[name] });
  }
  return { patches, stash, revealed };
}

/** The stash of one editing session, shared by the forms of the panel. */
export interface IFormStash {
  get: () => FormStash;
  set: (next: FormStash) => void;
}

export function createFormStash(): IFormStash {
  let current: FormStash = {};
  return {
    get: () => current,
    set: (next) => {
      current = next;
    },
  };
}

/** "Apareceram 2 campos: Texto do botão e Título da janela." */
export function revealMessage(titles: readonly string[]): string {
  if (titles.length === 0) return '';
  const names =
    titles.length === 1
      ? titles[0]
      : `${titles.slice(0, -1).join(', ')} e ${titles[titles.length - 1]}`;
  return titles.length === 1
    ? `Apareceu 1 campo: ${names}.`
    : `Apareceram ${titles.length} campos: ${names}.`;
}
