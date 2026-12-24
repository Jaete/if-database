'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import PhysicsSwitchHandles from './handles';

interface IProps {
  on: boolean;
  onChange: (on: boolean) => void;
}

/** A brass latch on the table: simulated dice or the plain draw. */
const PhysicsSwitch = (props: IProps) => {
  const { on, onChange } = props;
  const handles = useCssHandles(PhysicsSwitchHandles);

  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label="Dados com física"
      className={handles.dicePhysics}
      title="Os dados batem e rolam de verdade. Pesa mais em aparelhos fracos."
      onClick={() => onChange(!on)}
    >
      <span className={handles.dicePhysicsLever} aria-hidden="true" />
      <span>
        Dados com física
        <span className={handles.dicePhysicsState} aria-hidden="true">
          {on ? 'ligada' : 'desligada'}
        </span>
      </span>
    </button>
  );
};

export default PhysicsSwitch;
