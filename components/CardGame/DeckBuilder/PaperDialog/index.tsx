'use client';

import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { useEscapeLayer } from '@/hooks/useEscapeLayer';
import PaperDialogHandles from './handles';

export interface IDialogAction {
  label: string;
  /** Runs after the dialog closes. */
  run?: () => void;
  /** Keeps the dialog open: `run` changes what it shows. */
  stay?: boolean;
  /** Written as a link rather than a label. */
  quiet?: boolean;
}

interface IProps {
  label: string;
  /** A sheet of paper with a title, or bare over the table. */
  variant: 'sheet' | 'bare';
  title?: string;
  actions: IDialogAction[];
  onClose: () => void;
  children: ReactNode;
}

/** A dialog inside the scene, so it scales with the table. */
const PaperDialog = ({
  label,
  variant,
  title,
  actions,
  onClose,
  children,
}: IProps) => {
  const handles = useCssHandles(PaperDialogHandles);
  const firstRef = useRef<HTMLButtonElement>(null);
  useEscapeLayer(true, onClose);

  useEffect(() => {
    firstRef.current?.focus();
  }, []);

  // Tab stays in the dialog: the scene behind it is inert, the page is not.
  const trapTab = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Tab') return;
    const buttons = event.currentTarget.querySelectorAll('button');
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    const edge = event.shiftKey ? first : last;
    if (document.activeElement !== edge) return;
    event.preventDefault();
    (event.shiftKey ? last : first)?.focus();
  };

  return (
    <>
      <div
        className={handles.deckBuilderVeil}
        aria-hidden="true"
        onClick={onClose}
      />
      <section
        className={`${handles.deckBuilderDialog} ${handles.deckBuilderDialog}--${variant}`}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        onKeyDown={trapTab}
      >
        {title && <h2 className={handles.deckBuilderDialogTitle}>{title}</h2>}
        <div className={handles.deckBuilderDialogText}>{children}</div>
        <div className={handles.deckBuilderDialogActions}>
          {actions.map((action, index) => (
            <button
              key={action.label}
              ref={index ? undefined : firstRef}
              type="button"
              className={
                action.quiet
                  ? handles.deckBuilderDialogLink
                  : handles.deckBuilderDialogAction
              }
              onClick={() => {
                if (!action.stay) onClose();
                action.run?.();
              }}
            >
              {action.label}
            </button>
          ))}
        </div>
      </section>
    </>
  );
};

export default PaperDialog;
