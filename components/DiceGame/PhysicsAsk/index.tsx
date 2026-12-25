'use client';

import { useEffect, useRef } from 'react';
import { capitalize, theFoe } from '@/lib/diceGame/opponents';
import type { IFoe } from '@/lib/diceGame/opponents';
import { trapTab } from '@/lib/trapTab';
import { useCssHandles } from '@/hooks/useCssHandles';
import { useEscapeLayer } from '@/hooks/useEscapeLayer';
import PhysicsAskHandles from './handles';

interface IProps {
  foe: IFoe;
  onStay: () => void;
  onOn: () => void;
}

/** A note pinned to the table before the simulated dice are switched on. */
const PhysicsAsk = ({ foe, onStay, onOn }: IProps) => {
  const handles = useCssHandles(PhysicsAskHandles);
  const stayRef = useRef<HTMLButtonElement>(null);
  useEscapeLayer(true, onStay);

  useEffect(() => {
    stayRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <section
      className={handles.dicePhysicsAsk}
      role="dialog"
      aria-modal="true"
      aria-label="Dados com física"
      onKeyDown={(e) => trapTab(e, e.currentTarget)}
    >
      <div className={handles.dicePhysicsAskPaper}>
        <h2 className={handles.dicePhysicsAskTitle}>Dados com física</h2>
        <p className={handles.dicePhysicsAskText}>
          O que vale é a face que parar para cima: os dados batem, rolam e se
          empurram de verdade.
        </p>
        <p className={handles.dicePhysicsAskText}>
          Dado que para torto ou em cima de outro é arremessado de novo, só ele,
          até assentar. É normal ver um voando pela mesa.
        </p>
        <p className={handles.dicePhysicsAskText}>
          O jeito de chacoalhar e soltar muda o caminho dos dados, não as
          chances.
        </p>
        <p className={handles.dicePhysicsAskText}>
          Cada face continua saindo 1 vez em 6. Marés de sorte e de azar
          acontecem com ou sem física.
        </p>
        <p className={handles.dicePhysicsAskText}>
          {capitalize(theFoe(foe))} joga do mesmo jeito que você.
        </p>
        <p className={handles.dicePhysicsAskNote}>
          Pesa mais em aparelhos fracos. Se engasgar, é só desligar.
        </p>
        <div className={handles.dicePhysicsAskButtons}>
          <button
            ref={stayRef}
            type="button"
            className={handles.dicePhysicsAskStay}
            onClick={onStay}
          >
            Deixar como está
          </button>
          <button
            type="button"
            className={handles.dicePhysicsAskOn}
            onClick={onOn}
          >
            Ligar a física
          </button>
        </div>
      </div>
    </section>
  );
};

export default PhysicsAsk;
