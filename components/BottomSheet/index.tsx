'use client';

import {
  useEffect,
  useRef,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { useCssHandles } from '@/hooks/useCssHandles';
import { useModal } from '../Modal/useModal';
import BottomSheetHandles from './handles';
import '@/styles/components/bottomSheet.scss';

interface IProps {
  isOpen: boolean;
  onClose: () => void;
  /** Nome da folha para leitor de tela (também aparece como título). */
  title: string;
  children: ReactNode;
}

const FOCUSABLE = 'button:not(:disabled), a[href], input:not(:disabled)';

const Sheet = ({ onClose, title, children }: Omit<IProps, 'isOpen'>) => {
  const handles = useCssHandles(BottomSheetHandles);
  const sheetRef = useRef<HTMLDivElement>(null);
  useModal(true, onClose);

  // Foco na entrada: o item atual, ou o primeiro; ao fechar, volta a quem abriu.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const sheet = sheetRef.current;
    const target =
      sheet?.querySelector<HTMLElement>('[aria-current]') ??
      sheet?.querySelector<HTMLElement>(FOCUSABLE);
    target?.focus();
    return () => opener?.focus();
  }, []);

  // Setas percorrem os itens; Tab não sai da folha.
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // Um filho (ex.: o índice de seções) já tratou a tecla: não mover de novo.
    if (event.defaultPrevented) return;
    const items = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)
    );
    if (items.length === 0) return;
    const index = items.indexOf(document.activeElement as HTMLElement);
    const move = (next: number) => {
      event.preventDefault();
      items[(next + items.length) % items.length].focus();
    };
    if (event.key === 'ArrowDown') move(index + 1);
    else if (event.key === 'ArrowUp') move(index - 1);
    else if (event.key === 'Home') move(0);
    else if (event.key === 'End') move(items.length - 1);
    else if (event.key === 'Tab') {
      if (event.shiftKey && index <= 0) move(items.length - 1);
      else if (!event.shiftKey && index === items.length - 1) move(0);
    }
  };

  return (
    <div className={handles.bottomSheetOverlay} onClick={onClose}>
      <div
        ref={sheetRef}
        className={handles.bottomSheet}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className={handles.bottomSheetGrab} aria-hidden="true" />
        <p className={handles.bottomSheetTitle}>{title}</p>
        <div className={handles.bottomSheetBody}>{children}</div>
      </div>
    </div>
  );
};

/** Folha que sobe do rodapé (celular): lista de ações ou de seções. */
const BottomSheet = ({ isOpen, onClose, title, children }: IProps) => {
  // Mesma razão do Modal: `document` não existe no servidor.
  const isClient = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );
  if (!isClient || !isOpen) return null;

  return createPortal(
    <Sheet onClose={onClose} title={title}>
      {children}
    </Sheet>,
    document.body
  );
};

export default BottomSheet;
