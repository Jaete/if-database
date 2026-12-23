'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import HeritageTag from '@/components/HeritageTag';
import { useEditing } from '../EditingContext';
import { useMixSession } from '../MixSessionContext';
import MixHandNotesHandles from './handles';
import '@/styles/components/mixHandNotes.scss';

/**
 * After a review is applied: what is still to be saved, and what the sheet will
 * not recalculate by itself.
 */
const MixHandNotes = () => {
  const handles = useCssHandles(MixHandNotesHandles);
  const { isFieldDirty } = useEditing();
  const { hand, setHand } = useMixSession();
  if (!hand) return null;

  const unsaved = ['raceId', 'raceChoice', 'staffSpeed'].some(isFieldDirty);
  const done = hand.done.filter(Boolean).length;

  return (
    <div className={handles.sheetMixHand}>
      <p className={handles.sheetMixHandHead} role="status">
        <b>
          {unsaved
            ? 'Mestiçagem aplicada ao rascunho.'
            : 'Mestiçagem revisada.'}
        </b>{' '}
        {unsaved ? 'Falta salvar a ficha.' : 'Confira os campos abaixo.'}
      </p>
      <section className={handles.sheetMixHandBox}>
        <h4 className={handles.sheetMixHandHead}>
          Ajustar à mão{' '}
          <HeritageTag tone={done === hand.items.length ? 'accent' : 'warning'}>
            {done} de {hand.items.length}
          </HeritageTag>
        </h4>
        <p>Marque conforme for ajustando. Este lembrete não é salvo.</p>
        <ul className={handles.sheetMixHandList}>
          {hand.items.map((item, i) => (
            <li key={item.label}>
              <label>
                <input
                  type="checkbox"
                  checked={hand.done[i]}
                  onChange={(event) =>
                    setHand({
                      ...hand,
                      done: hand.done.map((d, j) =>
                        j === i ? event.target.checked : d
                      ),
                    })
                  }
                />
                <span>
                  <b>{item.label}:</b> {item.text}
                </span>
              </label>
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => setHand(null)}>
          Dispensar lembrete
        </button>
      </section>
    </div>
  );
};

export default MixHandNotes;
