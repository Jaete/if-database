import type { IKitEdit } from '../../db/classes/class.d';
import type { IClassKit } from '../../db/classDrafts/classKit.d';
import type { IClassDraftData } from '../../db/classDrafts/classDraft.d';
import { viewFromClass, type IClassViewSource } from './fromClass';
import { viewFromKit } from './fromKit';
import type { IClassView } from './types';
import { isPublicClass } from './visibility';

export interface IClassViewRequest {
  isStaff: boolean;
  /** Staff asking for the draft even though a class has the same slug. */
  preview?: boolean;
}

export type IStoredClass = IClassViewSource & {
  kit?: IClassKit;
  kitBase?: IClassKit;
  kitEdits?: IKitEdit[];
  cardImage?: string;
  shortDescription?: string;
};

const DRAFT_REASON = 'em revisão (rascunho)';

/** Picks between the published class and the staff-only draft. */
export function selectClassView(
  klass: IStoredClass | null,
  draft: IClassDraftData | null,
  { isStaff, preview }: IClassViewRequest
): IClassView | null {
  const fromDraft = () =>
    isStaff && draft
      ? viewFromKit(draft.kit, {
          isStaff,
          source: 'draft',
          selectable: false,
          unavailableReason: DRAFT_REASON,
          version: draft.version,
          pendings: draft.pendings,
          review: draft.review,
        })
      : null;

  if (preview && isStaff && draft) return fromDraft();
  if (!klass || (!isStaff && !isPublicClass(klass))) return fromDraft();
  if (klass.edition !== 2) return viewFromClass(klass);
  if (!klass.kit) return fromDraft();
  return viewFromKit(klass.kit, {
    isStaff,
    source: 'class',
    selectable: klass.selectable !== false && isPublicClass(klass),
    unavailableReason: klass.unavailableReason,
    isUnique: klass.isUnique,
    supersededBy: klass.supersededBy,
    editing: {
      base: klass.kitBase,
      edits: klass.kitEdits,
      cardImage: klass.cardImage,
      shortDescription: klass.shortDescription,
      hpAtFirstLevel: klass.hpAtFirstLevel,
      hpPerLevel: klass.hpPerLevel,
      aliases: klass.aliases,
    },
  });
}
