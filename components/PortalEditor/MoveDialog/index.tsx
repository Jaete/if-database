'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import type { PortalEditorApi } from '../usePortalEditor';
import { blockNames } from '../sections';
import { listDestinations } from '../rows';
import Modal from '../../Modal';
import MoveDialogHandles from './handles';

interface IProps {
  editor: PortalEditorApi;
  blockId: string;
  onClose: () => void;
}

/** "Mover para…": every place the block can go, as plain options. */
const MoveDialog = ({ editor, blockId, onClose }: IProps) => {
  const handles = useCssHandles(MoveDialogHandles);
  const content = editor.content!;
  const name = blockNames(content).get(blockId) ?? 'Bloco';
  const destinations = listDestinations(content, blockId);

  return (
    <Modal isOpen onClose={onClose} title={`Mover ${name} para…`}>
      <div className={handles.portalEditorMove}>
        {destinations.length === 0 ? (
          <p>Não há outro lugar para este bloco.</p>
        ) : (
          <ul className={handles.portalEditorMoveList}>
            {destinations.map((destination) => (
              <li key={destination.label}>
                <button
                  type="button"
                  className={handles.portalEditorMoveOption}
                  onClick={() => {
                    editor.placeBlock(blockId, destination.target);
                    onClose();
                  }}
                >
                  {destination.label}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
};

export default MoveDialog;
