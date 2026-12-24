'use client';

import { useEffect, useRef } from 'react';
import { trapTab } from '@/lib/trapTab';
import { useCssHandles } from '@/hooks/useCssHandles';
import { useEscapeLayer } from '@/hooks/useEscapeLayer';
import AskLeaveHandles from './handles';

interface IProps {
  onStay: () => void;
  onLeave: () => void;
}

const AskLeave = ({ onStay, onLeave }: IProps) => {
  const handles = useCssHandles(AskLeaveHandles);
  const stayRef = useRef<HTMLButtonElement>(null);
  useEscapeLayer(true, onStay);

  useEffect(() => {
    stayRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <section
      className={handles.diceAsk}
      role="dialog"
      aria-modal="true"
      aria-label="Sair da partida"
      onKeyDown={(e) => trapTab(e, e.currentTarget)}
    >
      <div className={handles.diceAskPaper}>
        <h2 className={handles.diceAskTitle}>Levantar da mesa?</h2>
        <p className={handles.diceAskText}>
          A partida não fica guardada. Se sair agora, ela termina sem vencedor.
        </p>
        <div className={handles.diceAskButtons}>
          <button
            ref={stayRef}
            type="button"
            className={handles.diceAskStay}
            onClick={onStay}
          >
            Continuar jogando
          </button>
          <button type="button" className={handles.diceAskGo} onClick={onLeave}>
            Levantar
          </button>
        </div>
      </div>
    </section>
  );
};

export default AskLeave;
