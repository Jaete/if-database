'use client';

import { useRef, useState, type ReactNode } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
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

// Parágrafos são separados por linha em branco; o texto vem com `\n\n`.
const splitParagraphs = (text: string): string[] =>
  text
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);

// Trecho em fronteira de parágrafo sempre que possível. Se nem o primeiro
// parágrafo cabe, corta na última frase que cabe (sem reticências, por ser
// frase inteira); se não há frase razoável, corta na última palavra com "…".
const buildExcerpt = (paragraphs: string[]): string[] => {
  const kept: string[] = [];
  let used = 0;
  for (const paragraph of paragraphs) {
    if (used + paragraph.length > EXCERPT_LIMIT) break;
    kept.push(paragraph);
    used += paragraph.length;
  }
  if (kept.length > 0) return kept;

  const first = paragraphs[0] ?? '';
  // Um caractere a mais, para o lookahead do fim de frase enxergar o espaço.
  const head = first.slice(0, EXCERPT_LIMIT + 1);
  let sentenceEnd = -1;
  for (const match of head.matchAll(/[.!?](?=\s)/g)) {
    const end = match.index + 1;
    if (end <= EXCERPT_LIMIT) sentenceEnd = end;
  }
  // Frase muito curta (ex.: "Sim.") não serve de trecho: prefere palavra.
  if (sentenceEnd >= EXCERPT_LIMIT / 2) {
    return [first.slice(0, sentenceEnd)];
  }
  const wordEnd = first.lastIndexOf(' ', EXCERPT_LIMIT);
  const cut = wordEnd > 0 ? wordEnd : EXCERPT_LIMIT;
  return [`${first.slice(0, cut).trimEnd()}…`];
};

/** O painel de detalhe ao lado da escolha: o texto do que está em foco. */
const LevelUpDetail = ({ kind, title, body, meta, children }: IProps) => {
  const handles = useCssHandles(LevelUpDetailHandles);
  const [isFullOpen, setIsFullOpen] = useState(false);
  const readMoreRef = useRef<HTMLButtonElement>(null);

  const isLong = (body?.length ?? 0) > EXCERPT_LIMIT;
  const paragraphs = body ? splitParagraphs(body) : [];
  const shownParagraphs = isLong ? buildExcerpt(paragraphs) : paragraphs;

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
          shownParagraphs.map((paragraph, index) => (
            <p key={index}>{paragraph}</p>
          ))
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
            {paragraphs.map((paragraph, index) => (
              <p key={index}>{paragraph}</p>
            ))}
          </div>
        </Modal>
      ) : null}
      {children}
    </aside>
  );
};

export default LevelUpDetail;
