'use client';

import { useEffect } from 'react';

interface IProps {
  forumOrigin: string;
}

/**
 * Ponte entre o embed e o modal que o hospeda: leva o Esc até ele e avisa
 * quando um modal do embed está aberto (ver `modal:inner` abaixo).
 *
 * O modal pode ser o do fórum (class-modal.js) ou o do portal, que roda na
 * origem do próprio app: cada mensagem vai para as duas origens e o navegador
 * só entrega à que for de fato a do pai.
 *
 * Com o foco dentro do iframe, a tecla nunca chega ao documento do pai, e o
 * Esc só fecharia o modal até o primeiro clique no conteúdo. Um modal do
 * próprio embed aberto fica com o Esc: ele fecha primeiro, o do pai depois.
 *
 * Não desenha nada. Fora de um iframe (acesso direto ao embed) fica inerte.
 */
const EmbedCloseBridge = ({ forumOrigin }: IProps) => {
  useEffect(() => {
    if (window.parent === window) return;
    const origins = [forumOrigin, window.location.origin].filter(Boolean);
    const post = (message: Record<string, unknown>) => {
      for (const origin of origins) {
        window.parent.postMessage({ source: 'ifdb-embed', ...message }, origin);
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // Já consumido por algo do embed (a classe aberta sobre o seletor).
      if (event.defaultPrevented) return;
      if (document.querySelector('.modal--open, [data-inner-open]')) return;
      // Edição pendente (a ficha marca `data-unsaved`): fechar perderia tudo.
      if (document.querySelector('[data-unsaved]')) return;
      post({ type: 'modal:close' });
    };
    document.addEventListener('keydown', onKeyDown);

    // Avisa o pai quando um modal do próprio embed (Progressão, Talentos…) ou
    // a camada de escolha da ficha (`data-inner-open`) abre ou fecha: no celular ele ocupa o iframe inteiro e o X do modal do
    // pai, sobre o mesmo canto, fica escondido enquanto isso. Só manda
    // mensagem quando o estado muda.
    let innerOpen = false;
    const syncInner = () => {
      const open = Boolean(
        document.querySelector('.modal--open, [data-inner-open]')
      );
      if (open === innerOpen) return;
      innerOpen = open;
      post({ type: 'modal:inner', open });
    };
    const observer = new MutationObserver(syncInner);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['class', 'data-inner-open'],
    });
    syncInner();

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      observer.disconnect();
    };
  }, [forumOrigin]);

  return null;
};

export default EmbedCloseBridge;
