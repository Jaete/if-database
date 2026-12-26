/** What a republication writes when the class may carry on-screen edits. */
import type { IClassKit } from '../../db/classDrafts/classKit.d';
import { classFields, publishedKit } from '../classPublish';
import {
  applyKitEdits,
  classifyKitEdits,
  type IKitEditReport,
  type IKitEditValue,
} from '.';

export function planKitPublish<E extends IKitEditValue>(
  draftKit: IClassKit,
  stored: { kitBase?: IClassKit; kitEdits?: E[]; isUnique?: boolean } = {}
) {
  const base = publishedKit(draftKit);
  const edits = stored.kitEdits ?? [];
  const report: IKitEditReport<E>[] = edits.length
    ? classifyKitEdits(stored.kitBase ?? base, base, edits)
    : [];
  // Edits the document caught up with go; orphans stay stored.
  const retained = report.filter((r) => r.fate !== 'same').map((r) => r.edit);
  const kit = retained.length ? applyKitEdits(base, retained).kit : base;
  const fields = classFields(kit);
  // Set by staff on screen; the kit knows nothing about it.
  if (stored.isUnique !== undefined) fields.isUnique = stored.isUnique;
  return { base, kit, edits: retained, report, fields };
}
