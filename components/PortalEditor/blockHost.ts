import type { IPortalBlock } from '@/db/portal/portal';
import type { PortalEditorApi } from './usePortalEditor';

/** What the form of a block hands to its domain widgets (`host`). */
export interface IBlockHost {
  editor: PortalEditorApi;
  block: IPortalBlock;
  /** Path of the block: `rows.N.blocks.M`. */
  base: string;
}
