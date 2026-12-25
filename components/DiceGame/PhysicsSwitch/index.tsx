'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import PhysicsSwitchHandles from './handles';

interface IProps {
  on: boolean;
  onChange: (on: boolean) => void;
  /** Turning it on is confirmed first, by whoever holds the note. */
  onAsk: (latch: HTMLElement) => void;
  /** Shorter wording where there is little room. */
  label?: string;
}

/** A brass latch on the table: simulated dice or the plain draw. */
const PhysicsSwitch = (props: IProps) => {
  const { on, onChange, onAsk, label = 'Dados com física' } = props;
  const handles = useCssHandles(PhysicsSwitchHandles);

  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label="Dados com física"
      className={handles.dicePhysics}
      title="Os dados batem e rolam de verdade. Pesa mais em aparelhos fracos."
      onClick={(e) => (on ? onChange(false) : onAsk(e.currentTarget))}
    >
      <span className={handles.dicePhysicsLever} aria-hidden="true" />
      {label}
    </button>
  );
};

export default PhysicsSwitch;
