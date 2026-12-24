'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { TavernBellIcon, TavernDaggerIcon } from '../../Icons';
import TurnControlsHandles from './handles';

export const PHASES = ['Compra', 'Preparo', 'Ataque', 'Defesa', 'Fim'];

export interface IPropAction {
  label: string;
  enabled: boolean;
  onPress: () => void;
}

interface IProps {
  /** Index in PHASES, or -1 before the first turn. */
  phase: number;
  /** Whose row holds the peg. */
  row: 'you' | 'rival';
  dagger: IPropAction & { raised: boolean; stabbing: boolean };
  bell: IPropAction & { ringing: boolean };
  hint: string;
}

const TurnControls = ({ phase, row, dagger, bell, hint }: IProps) => {
  const handles = useCssHandles(TurnControlsHandles);
  const modify = (handle: string, modifiers: Record<string, boolean>) =>
    [
      handle,
      ...Object.entries(modifiers)
        .filter(([, on]) => on)
        .map(([modifier]) => applyModifiers(handle, modifier)),
    ].join(' ');

  return (
    <>
      <div
        className={handles.cardGamePegs}
        role="status"
        aria-label={
          phase < 0
            ? 'Preparando a partida'
            : `Vez ${row === 'you' ? 'sua' : 'do Encapuzado'}, fase ${PHASES[phase]}`
        }
      >
        {PHASES.map((name, i) => (
          <span
            key={name}
            className={modify(handles.cardGamePegHole, { on: i === phase })}
          >
            {name}
          </span>
        ))}
      </div>
      {phase >= 0 && (
        <span
          className={handles.cardGamePeg}
          style={{
            transform: `translate(${560 + 120 * phase}px, ${
              row === 'you' ? 420 : 370
            }px)`,
          }}
        />
      )}

      <button
        type="button"
        className={modify(handles.cardGameDagger, {
          raised: dagger.raised,
          stab: dagger.stabbing,
        })}
        disabled={!dagger.enabled}
        onClick={dagger.onPress}
      >
        <TavernDaggerIcon className={handles.cardGameDaggerArt} />
        <span className={handles.cardGamePropLabel}>{dagger.label}</span>
      </button>

      <button
        type="button"
        className={modify(handles.cardGameBell, { ring: bell.ringing })}
        disabled={!bell.enabled}
        onClick={bell.onPress}
      >
        <span className={handles.cardGameBellWave} />
        <span className={handles.cardGameBellWave} />
        <TavernBellIcon className={handles.cardGameBellArt} />
        <span className={handles.cardGamePropLabel}>{bell.label}</span>
      </button>

      {hint && (
        <p key={hint} className={handles.cardGameSlip} role="status">
          {hint}
        </p>
      )}
    </>
  );
};

export default TurnControls;
