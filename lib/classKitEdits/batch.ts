/**
 * Many on-screen text edits of a 2.0 class folded into one write, with the
 * result `saveClassKitEdit` would leave after saving them one by one. Pure.
 * Kept in step with `services/classKitEdits.service.ts`; the test compares both.
 */
import type { IKitEdit } from '../../db/classes/class.d';
import type { IClassKit } from '../../db/classes/classKit.d';
import { diffPaths } from '../classDoc';
import { classFields } from '../classPublish';
import {
  applyKitEdits,
  assertEngineText,
  CARD_FIELDS,
  fieldSpec,
  KitEditError,
  matchesDocument,
  validateKitEdit,
} from './index';

/** Card fields a text of the kit can reach, as paths of the document. */
const DERIVED = [
  'name',
  'hitDie',
  'description',
  'shortDescription',
  'roles',
  'image',
  'proficiencies.armor',
  'proficiencies.weapons',
  'proficiencies.tools',
  'proficiencies.savingThrows',
  'proficiencies.skills',
];

export interface IBatchStored {
  kit: IClassKit;
  kitBase?: IClassKit;
  kitEdits?: IKitEdit[];
  kitRev?: number;
}

export interface IBatchRequest {
  target: string;
  field: string;
  value: string;
}

export interface IBatchWrite {
  set: Record<string, unknown>;
  unset: Record<string, ''>;
}

export interface IBatchResult<R> {
  /** Null when no request changes anything. */
  write: IBatchWrite | null;
  saved: R[];
  failed: { request: R; message: string }[];
}

const at = (object: unknown, path: string) =>
  path
    .split('.')
    .reduce<unknown>(
      (value, key) => (value as Record<string, unknown> | undefined)?.[key],
      object
    );

/** One step of the service: the class after this edit, or null if nothing moves. */
function step(
  stored: IBatchStored,
  { target, field, value: raw }: IBatchRequest,
  username: string,
  now: () => Date
): { stored: IBatchStored; write: IBatchWrite } | null {
  const key = { target, field };
  const spec = fieldSpec(key);
  if (!spec) throw new KitEditError('Este campo não pode ser editado.');
  // Names touch other documents and images must exist: the screen only.
  if (
    field === 'name' ||
    spec.kind === 'image' ||
    (target === 'class' && CARD_FIELDS.includes(field))
  ) {
    throw new KitEditError('Só textos podem ser gravados em lote.');
  }
  const base = stored.kitBase ?? stored.kit;
  const edits = stored.kitEdits ?? [];
  const current = edits.find((e) => e.target === target && e.field === field);
  const others = edits.filter((e) => e !== current);
  const standing = edits.length ? applyKitEdits(base, edits).kit : base;

  let next = others;
  const clearsSummary = field === 'shortDescription' && !raw.trim();
  if (!clearsSummary) {
    const value = validateKitEdit(base, key, raw, standing);
    if (current?.value === value) return null;
    const edit = { target, field, value, by: username, at: now() };
    if (!matchesDocument(base, edit, others)) next = [...others, edit];
  }
  if (next === others && others.length === edits.length) return null;

  const kit = next.length ? applyKitEdits(base, next).kit : base;
  if (clearsSummary) assertEngineText(base, standing, kit, key);
  const before = classFields(stored.kit);
  const after = classFields(kit);
  const set: Record<string, unknown> = { kit };
  const unset: Record<string, ''> = {};
  for (const path of DERIVED) {
    const derived = at(after, path);
    if (!diffPaths(at(before, path), derived).length) continue;
    if (derived === undefined) unset[path] = '';
    else set[path] = derived;
  }
  if (next.length) Object.assign(set, { kitBase: base, kitEdits: next });
  else Object.assign(unset, { kitBase: '', kitEdits: '' });

  return {
    stored: {
      kit,
      ...(next.length ? { kitBase: base, kitEdits: next } : {}),
      kitRev: (stored.kitRev ?? 0) + 1,
    },
    write: { set, unset },
  };
}

export function batchKitEdits<R extends IBatchRequest>(
  stored: IBatchStored,
  requests: readonly R[],
  username: string,
  now: () => Date = () => new Date()
): IBatchResult<R> {
  let state = stored;
  let write: IBatchWrite | null = null;
  const saved: R[] = [];
  const failed: IBatchResult<R>['failed'] = [];
  for (const request of requests) {
    try {
      const done = step(state, request, username, now);
      if (!done) continue;
      state = done.stored;
      const merged: IBatchWrite = write ?? { set: {}, unset: {} };
      for (const [path, value] of Object.entries(done.write.set)) {
        delete merged.unset[path];
        merged.set[path] = value;
      }
      for (const path of Object.keys(done.write.unset)) {
        delete merged.set[path];
        merged.unset[path] = '';
      }
      merged.set.kitRev = state.kitRev;
      write = merged;
      saved.push(request);
    } catch (error) {
      failed.push({ request, message: (error as Error).message });
    }
  }
  return { write, saved, failed };
}
