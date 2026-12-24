/**
 * The kit as ANY reader of a sheet may receive it. The public sheet read does
 * not know who is looking, so nobody counts as staff: no reserved pieces, no
 * editorial codes, no pendings.
 */

import type { IClassKit } from '../../db/classDrafts/classKit.d';
import { viewFromKit } from '../classView/fromKit';
import type { IClassView } from '../classView/types';

/**
 * Built even for an unpublished kit, of which the caller may only use NAMES and
 * levels (see `isPublicClass`).
 */
export const readerView = (kit: IClassKit): IClassView =>
  viewFromKit(
    { ...kit, status: 'published' },
    { isStaff: false, source: 'class', selectable: true }
  ) as IClassView;
