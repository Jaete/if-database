import type { IKitEdit } from '../../db/classes/class.d';
import type { IClassKit } from '../../db/classes/classKit.d';
import { viewFromClass, type IClassViewSource } from './fromClass';
import { viewFromKit } from './fromKit';
import type { IClassView } from './types';
import { isPublicClass } from './visibility';

export interface IClassViewRequest {
  isStaff: boolean;
}

export type IStoredClass = IClassViewSource & {
  kit?: IClassKit;
  kitBase?: IClassKit;
  kitEdits?: IKitEdit[];
  cardImage?: string;
  shortDescription?: string;
};

/** The class as this reader may see it, or null. */
export function selectClassView(
  klass: IStoredClass | null,
  { isStaff }: IClassViewRequest
): IClassView | null {
  if (!klass || (!isStaff && !isPublicClass(klass))) return null;
  if (klass.edition !== 2) return viewFromClass(klass);
  if (!klass.kit) return null;
  return viewFromKit(klass.kit, {
    isStaff,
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
