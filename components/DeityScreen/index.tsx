'use client';

import Link from 'next/link';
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
}

/** The deity page: the class screen's shell with four pages. */
const DeityScreen = ({ deity, order, registered }: IProps) => {
  const shell = useCssHandles(ClassScreenHandles);
  const handles = useCssHandles(DeityScreenHandles);
  const { rootRef, page } = useDeityScreen();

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
      className={`${shell.cs} ${applyModifiers(shell.cs, 'inset')} ${handles.deity}`}
    >
      <div className={shell.csFrame}>
        <div className={shell.csTop}>
          <Link
            href="/pantheon"
            className={shell.csBack}
            prefetch={false}
            aria-label="Voltar para o Panteão"
          >
            <ArrowLeftIcon />
            <span className={shell.csBackLabel}>Panteão</span>
          </Link>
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
              <Overview deity={deity} registered={registered} />
            )}
            {page === 'lore' && <Lore deity={deity} />}
            {page === 'devocao' && <Devotion deity={deity} />}
            {page === 'ordem' && <Order deity={deity} order={order} />}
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
