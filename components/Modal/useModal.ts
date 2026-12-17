'use client';

import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Modais abertos com caixa, do mais antigo ao mais novo. Só o do topo trata o
// Tab; do contrário, cada um puxaria o foco de volta para si.
const trapStack: object[] = [];

// Modais abertos, do mais antigo ao mais novo, para o Escape: só o do topo
// fecha, senão um único Escape derrubaria a pilha inteira.
const escapeStack: object[] = [];

// Tentativas de dar o foco inicial quando a caixa ainda está `visibility:
// hidden` (modal que fica montado e fechado): o estilo só vira visível no
// quadro seguinte, e `focus()` num elemento oculto não faz nada.
const FOCUS_RETRIES = 5;

// Últimos elementos que receberam foco, do mais novo ao mais antigo. Um campo
// com `autoFocus` do React ganha o foco antes de o efeito do modal rodar; sem
// este histórico, o "elemento que abriu" já seria o campo do próprio modal.
const recentFocus: HTMLElement[] = [];
const RECENT_FOCUS_MAX = 20;
if (typeof document !== 'undefined') {
  document.addEventListener(
    'focusin',
    (e) => {
      if (!(e.target instanceof HTMLElement)) return;
      const at = recentFocus.indexOf(e.target);
      if (at !== -1) recentFocus.splice(at, 1);
      recentFocus.unshift(e.target);
      recentFocus.length = Math.min(recentFocus.length, RECENT_FOCUS_MAX);
    },
    true
  );
}

export const useModal = (
  isOpen: boolean,
  onClose: () => void,
  // Quando informado, o foco entra na caixa ao abrir, fica preso nela com o
  // Tab e volta ao elemento que abriu o modal ao fechar.
  dialogRef?: RefObject<HTMLElement | null>,
  // Elemento que contém a caixa e o que mais deve entrar no ciclo do Tab (ex.:
  // a régua de seções, que fica ao lado da caixa). Padrão: só a caixa.
  scopeRef?: RefObject<HTMLElement | null>
) => {
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  // O fechamento mais recente vale, sem religar o efeito (religar mandaria
  // este modal para o topo da pilha de Escape).
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const token = {};
    escapeStack.push(token);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (escapeStack[escapeStack.length - 1] !== token) return;
      onCloseRef.current();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      const at = escapeStack.indexOf(token);
      if (at !== -1) escapeStack.splice(at, 1);
    };
  }, [isOpen]);

  useEffect(() => {
    const dialog = dialogRef?.current;
    if (!isOpen || !dialog) return;
    // O foco já pode estar dentro da caixa (`autoFocus`): então quem abriu é o
    // último elemento focado fora dela.
    const active = document.activeElement as HTMLElement | null;
    const opener =
      active && dialog.contains(active)
        ? (recentFocus.find((el) => el.isConnected && !dialog.contains(el)) ??
          null)
        : active;

    // `data-autofocus` marca o campo que abre em foco; sem ele, vai o primeiro
    // elemento focável. Se a caixa ainda estiver oculta, tenta de novo nos
    // quadros seguintes.
    let frame = 0;
    const focusInitial = (retries: number) => {
      if (dialog.contains(document.activeElement)) return;
      const first =
        dialog.querySelector<HTMLElement>(
          '[data-autofocus]:not([disabled]):not([aria-disabled="true"])'
        ) ?? dialog.querySelector<HTMLElement>(FOCUSABLE);
      (first ?? dialog).focus();
      if (!dialog.contains(document.activeElement) && retries > 0) {
        frame = requestAnimationFrame(() => focusInitial(retries - 1));
      }
    };
    focusInitial(FOCUS_RETRIES);

    const token = {};
    trapStack.push(token);

    const trap = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || trapStack[trapStack.length - 1] !== token) return;
      const scope = scopeRef?.current ?? dialog;
      const items = [...scope.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (!items.length) {
        e.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const current = document.activeElement;
      if (e.shiftKey && (current === first || !scope.contains(current))) {
        e.preventDefault();
        last.focus();
      } else if (
        !e.shiftKey &&
        (current === last || !scope.contains(current))
      ) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', trap);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('keydown', trap);
      const at = trapStack.indexOf(token);
      if (at !== -1) trapStack.splice(at, 1);
      if (opener?.isConnected) opener.focus();
    };
  }, [isOpen, dialogRef, scopeRef]);
};
