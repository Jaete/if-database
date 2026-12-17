'use client';

import { useId, useRef, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { useCssHandles, applyModifiers } from '@/hooks/useCssHandles';
import { useModal } from './useModal';
import SectionRail from '@/components/SectionRail';
import ModalHandles from './handles';
import '@/styles/components/modal.scss';

interface IProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  // Mostra uma régua de atalhos para as seções do conteúdo, descobertas a
  // partir dos `.section` renderizados aqui dentro.
  sectionRail?: boolean;
  // Sobretítulo acima do título (ex.: o nome da classe).
  eyebrow?: string;
  // Faixa abaixo do título, ainda dentro do cabeçalho (ex.: troca de seção).
  headerExtra?: React.ReactNode;
  // `sheet`: modal largo, sem respiro no conteúdo (quem o preenche cuida do
  // próprio) e folha de tela cheia no mobile.
  variant?: 'default' | 'sheet';
  // Classe extra na casca, para o dono do conteúdo tematizá-lo.
  className?: string;
}

const Modal = ({
  isOpen,
  onClose,
  title,
  children,
  sectionRail,
  eyebrow,
  headerExtra,
  variant = 'default',
  className,
}: IProps) => {
  const handles = useCssHandles(ModalHandles);
  const contentRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  // `document` não existe na renderização do servidor, e o portal é avaliado
  // já no render. Funcionava enquanto todo chamador montava o Modal só depois
  // de abri-lo, por um clique; quem o deixa montado fechado derrubava a
  // página inteira.
  //
  // `useSyncExternalStore` é o que dá a resposta certa nos dois lados: no
  // servidor e na hidratação devolve `false`, e só depois dela passa a `true`.
  // Um `typeof document` simples responderia `true` já na hidratação, e o
  // cliente montaria um overlay que não existe no HTML do servidor.
  const isClient = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );
  // Só depois da hidratação a caixa existe no DOM para receber o foco.
  useModal(isOpen && isClient, onClose, dialogRef, shellRef);
  if (!isClient) return null;

  const overlayClass = isOpen
    ? `${handles.overlay} ${applyModifiers(handles.overlay, 'visible')}`
    : handles.overlay;

  // Portal to body so fixed-position is relative to viewport
  const modalContent = (
    <div className={overlayClass}>
      {/* A casca não tem overflow nem transform: serve de sistema de
          coordenadas para a régua, que o `overflow: hidden` do modal cortaria. */}
      <div
        ref={shellRef}
        className={`${handles.modalShell}${
          sectionRail ? ` ${applyModifiers(handles.modalShell, 'railed')}` : ''
        }${
          variant === 'sheet'
            ? ` ${applyModifiers(handles.modalShell, 'sheet')}`
            : ''
        }${className ? ` ${className}` : ''}`}
      >
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={title ? titleId : undefined}
          tabIndex={-1}
          className={`${handles.modal}${isOpen ? ` ${applyModifiers(handles.modal, 'open')}` : ''}`}
          onClick={(e) => e.stopPropagation()}
        >
          <header className={handles.header}>
            {eyebrow ? (
              <div className={handles.titleGroup}>
                <p className={handles.eyebrow}>{eyebrow}</p>
                {title && (
                  <h2 id={titleId} className={handles.title}>
                    {title}
                  </h2>
                )}
              </div>
            ) : (
              title && (
                <h2 id={titleId} className={handles.title}>
                  {title}
                </h2>
              )
            )}
            <button
              className={handles.closeButton}
              onClick={onClose}
              aria-label="Fechar"
            >
              &times;
            </button>
            {headerExtra && (
              <div className={handles.headerExtra}>{headerExtra}</div>
            )}
          </header>
          <div className={handles.content} ref={contentRef}>
            {children}
          </div>
        </div>

        {sectionRail && (
          <SectionRail containerRef={contentRef} isEnabled={isOpen} />
        )}
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
};

export default Modal;
