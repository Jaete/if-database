'use client';

import Link from 'next/link';
import type { MouseEvent, ReactNode } from 'react';
import type IDeificOrder from '@/db/deificOrders/deificOrder';
import type IDeity from '@/db/deities/deity';
import { DEITY_TOPIC_URL } from '@/lib/pantheon/roster';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { DEITY_PAGES, useDeityScreen } from './useDeityScreen';
import ClassScreenHandles from '../ClassScreen/handles';
import { ArrowLeftIcon, ExternalLinkIcon } from '../Icons';
import Devotion from './Devotion';
import Lore from './Lore';
import Order from './Order';
import Overview from './Overview';
import DeityScreenHandles from './handles';
import '@/styles/components/classScreen.scss';
import '@/styles/components/deityScreen.scss';

interface IProps {
  deity: IDeity;
  order?: IDeificOrder;
  /** Slugs of the deities that have a page. */
  registered: string[];
  /** Where the Pantheon lives. The embed uses `/embed/pantheon`. */
  basePath?: string;
  /** `page`: with the app menu. `layer`: over another page. */
  variant?: 'page' | 'embed' | 'layer';
  /** The open page, when the URL hash belongs to the page underneath. */
  hash?: string;
  /** Takes the place of the link back to the Pantheon. */
  lead?: ReactNode;
}

/** The deity page: the class screen's shell with four pages. */
const DeityScreen = ({
  deity,
  order,
  registered,
  basePath = '/pantheon',
  variant = 'page',
  hash,
  lead,
}: IProps) => {
  const shell = useCssHandles(ClassScreenHandles);
  const handles = useCssHandles(DeityScreenHandles);
  const { rootRef, page } = useDeityScreen(hash);
  const modifier = { page: 'inset', embed: 'compact', layer: '' }[variant];
  // Inside the forum's modal, changing pages must not pile up history.
  const replaceHash = (event: MouseEvent<HTMLElement>) => {
    const href = (event.target as Element).closest('a')?.getAttribute('href');
    if (variant !== 'embed' || !href?.startsWith('#')) return;
    event.preventDefault();
    window.location.replace(href);
  };

  const links = (className: string, rail: boolean) =>
    DEITY_PAGES.map((p) => (
      <a
        key={p.id}
        href={`#${p.id}`}
        className={className}
        aria-current={p.id === page ? 'page' : undefined}
      >
        <b>{rail ? p.label : p.short}</b>
        {rail && <small>{p.question}</small>}
      </a>
    ));

  return (
    <div
      ref={rootRef}
      className={`${shell.cs}${modifier ? ` ${applyModifiers(shell.cs, modifier)}` : ''} ${handles.deity}`}
      onClick={replaceHash}
    >
      <div className={shell.csFrame}>
        <div className={shell.csTop}>
          {lead ?? (
            <Link
              href={basePath}
              className={shell.csBack}
              // One small page, fetched ahead: going back is instant.
              prefetch={true}
              aria-label="Voltar para o Panteão"
            >
              <ArrowLeftIcon />
              <span className={shell.csBackLabel}>Panteão</span>
            </Link>
          )}
          <a
            className={handles.deityTopic}
            href={`${DEITY_TOPIC_URL}${deity.sourcePostId ? `#${deity.sourcePostId}` : ''}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            Tópico no fórum
            <ExternalLinkIcon />
          </a>
        </div>

        <div className={shell.csShell} data-deity-scroll="">
          <aside className={shell.csRail}>
            <b className={shell.csRailName}>{deity.name}</b>
            <nav className={shell.csRailNav} aria-label="Páginas da divindade">
              {links(shell.csRailLink, true)}
            </nav>
          </aside>

          <div className={shell.csMain} data-deity-scroll="">
            {page === 'divindade' && (
              <Overview
                deity={deity}
                registered={registered}
                basePath={basePath}
              />
            )}
            {page === 'lore' && <Lore deity={deity} />}
            {page === 'devocao' && <Devotion deity={deity} />}
            {page === 'ordem' && (
              <Order
                deity={deity}
                order={order}
                newTabLinks={variant !== 'page'}
              />
            )}
          </div>
        </div>

        <nav className={shell.csBottom} aria-label="Páginas da divindade">
          {links(shell.csBottomLink, false)}
        </nav>
      </div>
    </div>
  );
};

export default DeityScreen;
