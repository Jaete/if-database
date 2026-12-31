'use client';

import { useRef, useState, type ReactNode } from 'react';
import { excerptOf } from '@/lib/gameText/excerpt';
import { parse } from '@/lib/gameText/parse';
import { useCssHandles } from '@/hooks/useCssHandles';
import GameText from '@/components/GameText';
import Modal from '@/components/Modal';
import LevelUpDetailHandles from './handles';

interface IProps {
  kind: string;
  title?: string;
  body?: string;
  meta?: ReactNode;
  children?: ReactNode;
}

// Textos acima disso viram trecho + "Ler completo". 600 cabe em uns 8 versos
// no painel de desktop. No mobile a caixa tem só 10.5rem e rola, então o botão
// fica depois do trecho, na rolagem, e não some.
const EXCERPT_LIMIT = 600;

/** O painel de detalhe ao lado da escolha: o texto do que está em foco. */
const LevelUpDetail = ({ kind, title, body, meta, children }: IProps) => {
  const handles = useCssHandles(LevelUpDetailHandles);
  const [isFullOpen, setIsFullOpen] = useState(false);
  const readMoreRef = useRef<HTMLButtonElement>(null);

  const excerpt = excerptOf(parse(body ?? ''), EXCERPT_LIMIT);
  const isLong = excerpt.truncated;

  const closeFull = () => {
    setIsFullOpen(false);
    // O Modal só esconde o overlay e o botão continua no DOM: o foco volta
    // para quem abriu, em vez de cair no início da página.
    readMoreRef.current?.focus();
  };

  return (
    <aside className={handles.luDetail} aria-live="polite">
      <span className={handles.luDetailKind}>{kind}</span>
      {title ? <h4>{title}</h4> : null}
      {meta}
      {body !== undefined ? (
        body ? (
          <GameText blocks={excerpt.blocks} />
        ) : (
          <p>Sem descrição no catálogo.</p>
        )
      ) : null}
      {isLong ? (
        <button
          ref={readMoreRef}
          type="button"
          className={handles.luDetailMore}
          onClick={() => setIsFullOpen(true)}
        >
          Ler completo
        </button>
      ) : null}
      {isLong ? (
        <Modal isOpen={isFullOpen} onClose={closeFull} title={title}>
          <div className={handles.luDetailFull}>
            <GameText text={body} />
          </div>
        </Modal>
      ) : null}
      {children}
    </aside>
  );
};

export default LevelUpDetail;
