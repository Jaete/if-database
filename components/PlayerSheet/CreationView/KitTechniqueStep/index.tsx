'use client';

import { useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { IKitCreationView } from '@/services/kitCreation.service';
import KitTechniquePicker from '../../KitTechniquePicker';
import KitFlowHandles from '../../KitFlow/handles';
import LevelUpViewHandles from '../../LevelUpView/handles';
import {
  heldTechniques,
  techniqueName,
  techniquePowers,
  techniqueStates,
} from '../kit';
import { useStep } from '../useStep';
import '@/styles/components/kitFlow.scss';

interface IProps {
  view: IKitCreationView;
}

const keyOf = (t: { powerId: string; option?: string }) =>
  `${t.powerId}\n${t.option ?? ''}`;

/** The level 1 techniques of a class 2.0, one tab per slot. */
const KitTechniqueStep = ({ view }: IProps) => {
  const lu = useCssHandles(LevelUpViewHandles);
  const handles = useCssHandles(KitFlowHandles);
  const { creation, data } = useStep();
  const [active, setActive] = useState(0);
  const count = view.techniques.count;
  // The sheet stores a plain list: which slot each pick was taken in lives
  // here, so emptying one does not move the others.
  const [placed, setPlaced] = useState<(string | null)[]>([]);
  const left = [...heldTechniques(view, data.creation.kit)];
  const matched = Array.from({ length: count }, (_, i) => {
    const j = left.findIndex((t) => keyOf(t) === placed[i]);
    return j < 0 ? undefined : left.splice(j, 1)[0];
  });
  const held = matched
    .map((t, i) => t ?? (placed[i] === null ? undefined : left.shift()))
    .map((t) => t ?? left.shift());
  const at = Math.min(active, Math.max(0, count - 1));

  return (
    <KitTechniquePicker
      key={at}
      slotLevel={1}
      catalog={techniqueStates(view)}
      powers={techniquePowers(view)}
      value={held[at] ?? null}
      others={held.flatMap((t, i) =>
        t && i !== at ? [{ ...t, slotLevel: 1 }] : []
      )}
      // The options were judged with this pick on the sheet: it is not taken
      // by itself.
      freed={held[at] ? [held[at]] : []}
      archetypeId={null}
      onChange={(pick) => {
        if (!creation.canEdit) return;
        const slots = [...held];
        slots[at] = pick ?? undefined;
        setPlaced(slots.map((t) => (t ? keyOf(t) : null)));
        creation.patch({
          creation: { kit: { techniques: slots.flatMap((t) => t ?? []) } },
        });
        const open = slots.findIndex((t) => !t);
        if (pick && open >= 0) setActive(open);
      }}
      head={
        <>
          <div className={lu.luPaneHead}>
            <h3>{count > 1 ? 'Técnicas marciais' : 'Técnica marcial'}</h3>
            <p>
              Toque no nome para ler e no losango para escolher.
              {count > 1 && ` São ${count} vagas neste nível.`}
            </p>
          </div>
          {count > 1 && (
            <div
              className={handles.kfSlots}
              role="group"
              aria-label="Vagas de técnica"
            >
              {Array.from({ length: count }, (_, i) => (
                <button
                  key={i}
                  type="button"
                  className={handles.kfSlot}
                  aria-current={i === at ? 'true' : undefined}
                  onClick={() => setActive(i)}
                >
                  <small>Vaga {i + 1}</small>
                  <b>{held[i] ? techniqueName(view, held[i]) : 'Vazia'}</b>
                </button>
              ))}
            </div>
          )}
        </>
      }
    />
  );
};

export default KitTechniqueStep;
