/** What a republication writes when the class may carry on-screen edits. */
import type { IClassKit } from '../../db/classes/classKit.d';
import { classFields, publishedKit } from '../classPublish';
import {
  applyKitEdits,
  classifyKitEdits,
  documentValue,
  isActivationField,
  targetExists,
  type IKitEditReport,
  type IKitEditValue,
} from '.';
import { ACTIVATION_FIELDS } from './usage';

/**
 * A field of the activation that has no edit was, when the staff saved, what
 * the old document said. Where the new one says otherwise, what the staff saw
 * becomes an edit too, so the document cannot change their choice.
 */
function holdActivations<E extends IKitEditValue>(
  oldBase: IClassKit,
  newBase: IClassKit,
  edits: readonly E[]
): E[] {
  const seen = applyKitEdits(oldBase, edits).kit;
  const chosen = new Map(
    edits.filter(isActivationField).map((edit) => [edit.target, edit])
  );
  const held = [...chosen.values()].flatMap((edit) => {
    const { target } = edit;
    if (!targetExists(oldBase, target)) return [];
    return ACTIVATION_FIELDS.flatMap((field) => {
      const key = { target, field };
      if (edits.some((e) => e.target === target && e.field === field)) {
        return [];
      }
      const value = documentValue(seen, key);
      // A piece that is gone may come back saying anything.
      return !targetExists(newBase, target) ||
        value !== documentValue(newBase, key)
        ? [{ ...edit, field, value }]
        : [];
    });
  });
  return [...edits, ...held];
}

export function planKitPublish<E extends IKitEditValue>(
  draftKit: IClassKit,
  stored: { kitBase?: IClassKit; kitEdits?: E[]; isUnique?: boolean } = {}
) {
  const base = publishedKit(draftKit);
  const oldBase = stored.kitBase ?? base;
  const edits = holdActivations(oldBase, base, stored.kitEdits ?? []);
  const report: IKitEditReport<E>[] = edits.length
    ? classifyKitEdits(oldBase, base, edits)
    : [];
  // Edits the document caught up with go; orphans stay stored.
  const retained = report.filter((r) => r.fate !== 'same').map((r) => r.edit);
  const kit = retained.length ? applyKitEdits(base, retained).kit : base;
  const fields = classFields(kit);
  // Set by staff on screen; the kit knows nothing about it.
  if (stored.isUnique !== undefined) fields.isUnique = stored.isUnique;
  return { base, kit, edits: retained, report, fields };
}
