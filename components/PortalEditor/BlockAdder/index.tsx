'use client';

import { useState } from 'react';
import type { PortalBlockType } from '@/db/portal/portal';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { PORTAL_BLOCK_DEFS } from '../sections';
import { PlusIcon } from '../../Icons';
import SelectField from '../../SelectField';
import PortalEditorHandles from '../handles';
import BlockAdderHandles from './handles';

interface IProps {
  /** DOM id of the select (unique on the screen). */
  id: string;
  addLabel?: string;
  onAdd: (type: PortalBlockType) => void;
}

const TYPES = Object.keys(PORTAL_BLOCK_DEFS) as PortalBlockType[];

/** Picks a block type and adds it (simple picker; the final UI replaces it). */
const BlockAdder = ({ id, addLabel = 'Adicionar bloco', onAdd }: IProps) => {
  const handles = useCssHandles(BlockAdderHandles);
  const shared = useCssHandles(PortalEditorHandles);
  const [type, setType] = useState<PortalBlockType>('news');

  return (
    <div className={handles.portalEditorAdder}>
      <SelectField
        id={id}
        label="Tipo do bloco"
        value={type}
        options={TYPES.map((value) => ({
          value,
          label: PORTAL_BLOCK_DEFS[value].name,
        }))}
        onChange={(value) => setType(value as PortalBlockType)}
      />
      <button
        type="button"
        className={`${shared.portalEditorButton} ${applyModifiers(shared.portalEditorButton, 'secondary')} ${applyModifiers(shared.portalEditorButton, 'sm')}`}
        onClick={() => onAdd(type)}
      >
        <PlusIcon />
        {addLabel}
      </button>
    </div>
  );
};

export default BlockAdder;
