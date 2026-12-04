'use client';

import { useLayoutEffect, useRef, useState } from 'react';

/**
 * O "Ver mais" de um texto longo, no mesmo molde do resumo da raça: recolhido,
 * o CSS limita a altura a `lines` linhas; aberto, a altura máxima vira a altura
 * real em px (`max-height` não anima até `none`). Um `ResizeObserver` refaz a
 * conta quando a largura muda, e o botão só aparece se o texto passa do limite.
 */
export function useItemClamp(text: string, lines: number) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const [fullHeight, setFullHeight] = useState(0);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      setFullHeight(el.scrollHeight);
      const collapsed = parseFloat(getComputedStyle(el).lineHeight) * lines;
      setOverflows(el.scrollHeight > collapsed + 1);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [text, lines]);

  const open = expanded && overflows;
  return {
    ref,
    open,
    overflows,
    toggle: () => setExpanded((value) => !value),
    style: open ? { maxHeight: `${fullHeight}px` } : undefined,
  };
}
