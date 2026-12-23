'use client';

import type { ISpeedSpec } from '@/lib/raceRules';
import { useCssHandles } from '@/hooks/useCssHandles';
import { speedText } from '../../CreationView/HybridBuilder/format';
import { useEditing } from '../../EditingContext';
import { useHeritage } from '../../HeritageContext';
import StaffSpeedHandles from './handles';

/**
 * The speed the staff set, on a sheet whose plate is not a point-based mix:
 * without this it could be neither seen nor removed. The server only tells the
 * staff of the sheet.
 */
const StaffSpeed = () => {
  const handles = useCssHandles(StaffSpeedHandles);
  const { editable, read, setField, revertField, isFieldDirty } = useEditing();
  const { heritage, staffSpeed, speedFailed, retry } = useHeritage();

  const stored = heritage?.staffSpeed ?? staffSpeed;
  const dirty = isFieldDirty('staffSpeed');
  const speed = dirty ? read<ISpeedSpec>('staffSpeed') : stored;
  const text = speedText(speed ?? {});
  const removing = dirty && !text && Object.keys(stored ?? {}).length > 0;

  if (speedFailed) {
    return (
      <div className={handles.sheetStaffSpeed} role="alert">
        <span>O deslocamento definido pela staff não carregou.</span>
        <button
          type="button"
          className={handles.sheetLineageButton}
          onClick={retry}
        >
          Tentar de novo
        </button>
      </div>
    );
  }
  if (!text && !removing) return null;

  return (
    <div className={handles.sheetStaffSpeed}>
      <span>
        {removing
          ? 'Deslocamento da staff: sai ao salvar.'
          : `Definido pela staff: ${text}`}
      </span>
      {editable && (
        <button
          type="button"
          className={handles.sheetLineageButton}
          onClick={() =>
            removing ? revertField('staffSpeed') : setField('staffSpeed', {})
          }
        >
          {removing ? 'Desfazer' : 'Remover deslocamento'}
        </button>
      )}
    </div>
  );
};

export default StaffSpeed;
