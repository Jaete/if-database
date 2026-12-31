/**
 * `normalize` over the texts of an edition 1 class as it is saved: every
 * `description`, at any depth. Short fields are left alone.
 */
import { normalize } from './normalize';

export function normalizeClassBody<T>(value: T): T {
  if (Array.isArray(value)) return value.map(normalizeClassBody) as T;
  if (!value || typeof value !== 'object') return value;
  // Only plain objects: a date or an id must go through untouched.
  if (Object.getPrototypeOf(value) !== Object.prototype) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      key === 'description' && typeof item === 'string'
        ? normalize(item)
        : normalizeClassBody(item),
    ])
  ) as T;
}
