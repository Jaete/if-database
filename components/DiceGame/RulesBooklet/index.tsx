'use client';

import { useEffect, useRef } from 'react';
import { scoreAll } from '@/lib/diceGame/rules';
import { groupList } from '@/lib/diceGame/text';
import { useCssHandles } from '@/hooks/useCssHandles';
import { useEscapeLayer } from '@/hooks/useEscapeLayer';
import HowSteps from '../HowSteps';
import { RULES_TABLE } from '../rulesTable';
import RulesBookletHandles from './handles';

interface IProps {
  onClose: () => void;
}

/** How to play, in a little book over everything. Mounted only while open. */
const RulesBooklet = ({ onClose }: IProps) => {
  const handles = useCssHandles(RulesBookletHandles);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const shutRef = useRef<HTMLButtonElement>(null);
  useEscapeLayer(true, onClose);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const opener = document.activeElement as HTMLElement | null;
    dialog.showModal();
    shutRef.current?.focus({ preventScroll: true });
    return () => {
      dialog.close();
      opener?.focus({ preventScroll: true });
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className={handles.diceBooklet}
      aria-label="Regras do jogo"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      // Only the backdrop: the pages and the button cover the dialog itself.
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className={handles.diceBookletPages}>
        <section className={handles.diceBookletPage}>
          <h2 className={handles.diceBookletTitle}>Como se joga</h2>
          <HowSteps />
          <p className={handles.diceBookletNote}>
            Quem guardar a meta primeiro leva a mesa.
          </p>
        </section>
        <section className={handles.diceBookletPage}>
          <h2 className={handles.diceBookletTitle}>O que vale ponto</h2>
          <table className={handles.diceBookletScores}>
            <tbody>
              {RULES_TABLE.map((row) => (
                <tr key={row.key}>
                  <td>
                    {row.label}
                    {row.example && (
                      <small>
                        {groupList(scoreAll(row.dice)!.groups)} = {row.example}
                      </small>
                    )}
                  </td>
                  <td>{row.points}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className={handles.diceBookletNote}>
            Trincas e sequências precisam sair na mesma jogada.
          </p>
        </section>
      </div>
      <button
        ref={shutRef}
        type="button"
        className={handles.diceBookletShut}
        onClick={onClose}
      >
        Fechar o livro
      </button>
    </dialog>
  );
};

export default RulesBooklet;
