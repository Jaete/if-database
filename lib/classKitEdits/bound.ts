/**
 * Edits of lists whose entries have their own identity (the options of a
 * choice, the written requirements of an ability). The stored value ties each
 * typed line to what it was typed over, so a republication that reorders or
 * replaces entries never renames the wrong one. Pure.
 */
import type { IClassKit } from '../../db/classes/classKit.d';
import { lines, writtenRequirements } from './pieces';

interface IKey {
  target: string;
  field: string;
}

/** `[key, typed line]`: the key is the option id, or the requirement text. */
type TPair = [string, string];

export const isBoundField = ({ target, field }: IKey) =>
  (field === 'options' && target.startsWith('choice:')) ||
  (field === 'requirementText' && target.startsWith('power:'));

/** The keys of the entries of `kit`, in order; null when the piece is gone. */
function keysOf(kit: IClassKit, { target }: IKey): string[] | null {
  const id = target.slice(target.indexOf(':') + 1);
  if (target.startsWith('choice:')) {
    return (
      kit.choiceSets.find((c) => c.id === id)?.options.map((o) => o.id) ?? null
    );
  }
  const power = kit.powers.find((p) => p.id === id);
  return power ? lines(writtenRequirements(power)) : null;
}

export function bindValue(kit: IClassKit, key: IKey, value: string): string {
  const typed = lines(value);
  return JSON.stringify(
    (keysOf(kit, key) ?? []).map((entry, i): TPair => [entry, typed[i]])
  );
}

function pairsOf(value: string): TPair[] {
  try {
    const data: unknown = JSON.parse(value);
    return Array.isArray(data) &&
      data.every(
        (p) =>
          Array.isArray(p) &&
          typeof p[0] === 'string' &&
          typeof p[1] === 'string'
      )
      ? (data as TPair[])
      : [];
  } catch {
    return [];
  }
}

/** The typed lines, as they were typed. */
export const plainValue = (key: IKey, value: string): string =>
  isBoundField(key)
    ? pairsOf(value)
        .map(([, line]) => line)
        .join('\n')
    : value;

/**
 * The value as `kit` takes it: lines in the order of its entries. Null when
 * the entries of the piece are no longer the ones that were edited.
 */
export function valueFor(
  kit: IClassKit,
  key: IKey,
  value: string
): string | null {
  if (!isBoundField(key)) return value;
  const keys = keysOf(kit, key);
  const pairs = pairsOf(value);
  if (!keys || keys.length !== pairs.length) return null;
  const typed = keys.map((entry) => {
    const at = pairs.findIndex(([k]) => k === entry);
    return at < 0 ? null : pairs.splice(at, 1)[0][1];
  });
  return typed.includes(null) ? null : typed.join('\n');
}
