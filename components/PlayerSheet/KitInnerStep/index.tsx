'use client';

import type { ComponentProps } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { KitPowerMini } from '../KitArchetypePicker';
import KitChoiceSets from '../KitChoiceSets';
import LevelUpDetailHandles from '../LevelUpDetail/handles';
import LevelUpViewHandles from '../LevelUpView/handles';

type IProps = ComponentProps<typeof KitChoiceSets>;

/** The choices of an archetype, with where each one is used beside them. */
const KitInnerStep = (props: IProps) => {
  const lu = useCssHandles(LevelUpViewHandles);
  const reading = useCssHandles(LevelUpDetailHandles);
  const asking = new Set(props.choices.map((c) => c.powerId));
  const used = props.powers.filter((p) => asking.has(p.id));
  return (
    <div
      className={`${lu.luContent}${used.length ? '' : ` ${lu.luContent}--single`}`}
    >
      <div className={lu.luPane}>
        <KitChoiceSets {...props} />
      </div>
      {used.length > 0 && (
        <aside className={reading.luDetail}>
          <span className={reading.luDetailKind}>Onde isso é usado</span>
          {used.map((p) => (
            <KitPowerMini key={p.id} power={p} />
          ))}
        </aside>
      )}
    </div>
  );
};

export default KitInnerStep;
