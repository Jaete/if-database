'use client';

import { useState } from 'react';
import type { IKitPicksView } from '@/lib/levelUp';
import type { IDraftPick, ISlotPick } from '@/lib/kitDraft';
import { useCssHandles } from '@/hooks/useCssHandles';
import { useEscapeLayer } from '@/hooks/useEscapeLayer';
import InlineNotice from '../../InlineNotice';
import LevelUpButton from '../../LevelUpButton';
import LevelUpViewHandles from '../LevelUpView/handles';
import { ArrowLeftIcon } from '../../Icons';
import KitTechniquePicker, { type IStaffPick } from '../KitTechniquePicker';
import KitFlowHandles from './handles';

interface IProps {
  view: IKitPicksView;
  archetypeId: string;
  /** Swaps by index in `view.techniques.current`. */
  swaps: Record<number, IDraftPick>;
  onSwap: (index: number, pick: IDraftPick | null) => void;
  /** Picks of this same flow that are not retraining. */
  extra?: ISlotPick[];
  /** Level choices of the same flow, by set. */
  chosen?: Record<string, string[]>;
  staff?: IStaffPick;
}

export const pickName = (view: IKitPicksView, pick: ISlotPick): string => {
  const { powers, bySlot } = view.techniques;
  const name = powers.find((p) => p.id === pick.powerId)?.name ?? pick.powerId;
  if (!pick.option) return name;
  const option = bySlot[pick.slotLevel]
    ?.find((s) => s.powerId === pick.powerId)
    ?.options?.find((o) => o.id === pick.option);
  return `${name}: ${option?.name.split(' / ')[0] ?? pick.option}`;
};

/** The one-time swap that comes with the archetype. */
const KitRetrain = ({
  view,
  archetypeId,
  swaps,
  onSwap,
  extra = [],
  chosen,
  staff,
}: IProps) => {
  const handles = useCssHandles(KitFlowHandles);
  const lu = useCssHandles(LevelUpViewHandles);
  const [editing, setEditing] = useState<number | null>(null);
  useEscapeLayer(editing !== null, () => setEditing(null));
  const { current, powers, bySlot, retrainBySlot } = view.techniques;
  const effective: ISlotPick[] = current.map((t, i) =>
    swaps[i] ? { slotLevel: t.slotLevel, ...swaps[i] } : t
  );

  if (editing !== null && current[editing]) {
    const { slotLevel } = current[editing];
    return (
      <KitTechniquePicker
        key={editing}
        slotLevel={slotLevel}
        catalog={(retrainBySlot ?? bySlot)[slotLevel] ?? []}
        powers={powers}
        value={effective[editing]}
        others={[...effective.filter((_, i) => i !== editing), ...extra]}
        freed={current.filter((_, i) => i === editing || swaps[i])}
        archetypeId={archetypeId}
        chosen={chosen}
        action={`Pôr na vaga do nível ${slotLevel}`}
        staff={staff}
        clearable={false}
        onChange={(pick) => {
          if (!pick) return;
          const old = current[editing];
          onSwap(
            editing,
            pick.powerId === old.powerId &&
              (pick.option ?? '') === (old.option ?? '')
              ? null
              : pick
          );
          setEditing(null);
        }}
        head={
          <div className={handles.kfCrumb}>
            <button
              type="button"
              className={handles.kfLink}
              onClick={() => setEditing(null)}
            >
              <ArrowLeftIcon />
              Vagas
            </button>
            <span>
              Vaga do nível {slotLevel}: aceita técnicas até esse nível, e as
              exclusivas do nível em que o arquétipo é escolhido.
            </span>
          </div>
        }
      />
    );
  }

  const count = Object.keys(swaps).length;
  return (
    <div className={`${lu.luContent} ${lu.luContent}--single`}>
      <div className={lu.luPane}>
        <div className={lu.luPaneHead}>
          <h3>Retreinamento</h3>
          <p>
            Opcional e gratuito: com o arquétipo novo, você pode trocar técnicas
            que já conhece. <b>É a única vez.</b> Quem não usa agora perde a
            chance.
          </p>
        </div>
        {!view.archetype?.retrain ? (
          <InlineNotice tone="info">
            <b>Já foi usado.</b> O retreinamento é um só e não volta.
          </InlineNotice>
        ) : (
          <>
            <ul className={handles.kfSwap}>
              {current.map((old, i) => (
                <li key={i} data-new={swaps[i] ? true : undefined}>
                  <span className={handles.kfMuted}>Nível {old.slotLevel}</span>
                  <span>
                    {swaps[i] && <s>{pickName(view, old)}</s>}
                    <b>{pickName(view, effective[i])}</b>
                  </span>
                  <span className={handles.kfActs}>
                    {swaps[i] && (
                      <LevelUpButton
                        variant="ghost"
                        onClick={() => onSwap(i, null)}
                      >
                        Desfazer
                      </LevelUpButton>
                    )}
                    <LevelUpButton
                      aria-label={`Trocar ${pickName(view, old)}`}
                      onClick={() => setEditing(i)}
                    >
                      Trocar
                    </LevelUpButton>
                  </span>
                </li>
              ))}
            </ul>
            <p className={handles.kfMuted}>
              {count
                ? `${count} ${count === 1 ? 'técnica trocada' : 'técnicas trocadas'}. `
                : 'Nada trocado: suas técnicas ficam como estão. '}
              Cada vaga continua com o nível em que foi ganha.
            </p>
          </>
        )}
      </div>
    </div>
  );
};

export default KitRetrain;
