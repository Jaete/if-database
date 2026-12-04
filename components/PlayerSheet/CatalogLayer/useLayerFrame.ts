'use client';

import { useEffect, useRef } from 'react';

/**
 * A moldura de toda camada de escolha: o foco entra nela, o resto da ficha
 * (menu, painel, cabeçalho) fica inerte enquanto ela está aberta, o Esc volta
 * uma tela, e ao sair o foco volta para quem a abriu.
 *
 * Devolve a ref do elemento raiz da camada.
 */
export const useLayerFrame = (back: () => void) => {
  const rootRef = useRef<HTMLDivElement>(null);

  const backRef = useRef(back);
  useEffect(() => {
    backRef.current = back;
  });

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const root = rootRef.current;
    root?.focus({ preventScroll: true });
    // Armadilha de foco: o resto da ficha fica inerte e volta ao fechar.
    const inerted = Array.from(root?.parentElement?.children ?? []).filter(
      (el): el is HTMLElement => el !== root && el instanceof HTMLElement
    );
    for (const el of inerted) {
      el.inert = true;
      el.setAttribute('aria-hidden', 'true');
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      // Um modal ou um detalhe do próprio catálogo (a roda da classe, um
      // aviso) fica com o Esc.
      if (document.querySelector('.modal--open')) return;
      event.preventDefault();
      backRef.current();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      for (const el of inerted) {
        el.inert = false;
        el.removeAttribute('aria-hidden');
      }
      opener?.focus?.({ preventScroll: true });
    };
  }, []);

  return rootRef;
};
