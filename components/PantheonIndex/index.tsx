'use client';

import { useState, type ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import type { IRosterDeity, IRosterGroup } from '@/lib/pantheon/roster';
import { DEITY_INTRO } from '@/lib/pantheon/roster';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import SearchBox from '../SearchBox';
import Segmented from '../Segmented';
import PantheonIndexHandles from './handles';
import '@/styles/components/pantheonIndex.scss';

export interface IPantheonDeity extends IRosterDeity {
  slug: string;
  /** Only registered deities have a page; the others are empty niches. */
  page?: { image?: string; keywords: string };
}

export interface IPantheonGroup extends Omit<IRosterGroup, 'deities'> {
  deities: IPantheonDeity[];
}

interface IProps {
  groups: IPantheonGroup[];
  /** Where the deity pages live. The embed uses `/embed/pantheon`. */
  basePath?: string;
  /** Controls of the top bar, which otherwise only holds the menu button. */
  bar?: ReactNode;
}

const CATEGORIES = [
  { value: '', label: 'Todas' },
  { value: 'maior', label: 'Maiores' },
  { value: 'antigo', label: 'Antigos' },
  { value: 'novo', label: 'Novos' },
];

const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const PantheonIndex = ({ groups, basePath = '/pantheon', bar }: IProps) => {
  const handles = useCssHandles(PantheonIndexHandles);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');

  const all = groups.flatMap((group) => group.deities);
  const q = fold(query.trim());
  const shown = groups
    .filter((group) => !category || group.category === category)
    .map((group) => ({
      ...group,
      total: group.deities.length,
      deities: group.deities.filter((d) =>
        fold(
          [d.name, d.epithet, d.subtitle, d.page?.keywords].join(' ')
        ).includes(q)
      ),
    }))
    .filter((group) => group.deities.length);

  const card = (deity: IPantheonDeity) => (
    <>
      <span className={handles.pantheonNiche}>
        {deity.page?.image ? (
          <Image
            className={handles.pantheonArt}
            src={deity.page.image}
            alt=""
            fill
            sizes="(max-width: 600px) 50vw, 240px"
            // The route that makes a missing copy answers with a redirect.
            unoptimized={deity.page.image.startsWith('/api/deities/')}
          />
        ) : (
          <i className={handles.pantheonInitial} aria-hidden="true">
            {deity.name[0]}
          </i>
        )}
      </span>
      <b className={handles.pantheonName}>{deity.name}</b>
      {deity.epithet && (
        <em className={handles.pantheonEpithet}>{deity.epithet}</em>
      )}
      <small className={handles.pantheonSubtitle}>{deity.subtitle}</small>
    </>
  );

  return (
    <div className={handles.pantheon}>
      {/* Without controls it only holds the app's floating menu button. */}
      <div className={handles.pantheonBar}>{bar}</div>
      <div className={handles.pantheonBody}>
        <header className={handles.pantheonHead}>
          <div>
            <h1 className={handles.pantheonTitle}>Panteão</h1>
            <p className={handles.pantheonCount}>
              {all.length} divindades de Terralém.{' '}
              {all.filter((d) => d.page).length} com página.
            </p>
          </div>
          <div className={handles.pantheonTools}>
            <div className={handles.pantheonSearch}>
              <SearchBox
                value={query}
                onChange={setQuery}
                label="Buscar divindade"
                placeholder="Buscar por nome ou assunto"
              />
            </div>
            <Segmented
              label="Categoria"
              value={category}
              options={CATEGORIES}
              onChange={setCategory}
            />
          </div>
        </header>

        {shown.map((group) => (
          <section key={group.category} className={handles.pantheonGroup}>
            <header className={handles.pantheonGroupHead}>
              <h2 className={handles.pantheonGroupTitle}>
                {group.title}
                <span className={handles.pantheonGroupTotal}>
                  {group.total}
                </span>
              </h2>
              <p className={handles.pantheonGroupText}>{group.description}</p>
            </header>
            <ul
              className={`${handles.pantheonWall}${
                group.category === 'novo'
                  ? ` ${applyModifiers(handles.pantheonWall, 'six')}`
                  : ''
              }`}
            >
              {group.deities.map((deity) => (
                <li key={deity.slug}>
                  {deity.page ? (
                    <Link
                      href={`${basePath}/${deity.slug}`}
                      prefetch={false}
                      className={`${handles.pantheonGod} ${applyModifiers(handles.pantheonGod, 'open')}`}
                    >
                      {card(deity)}
                    </Link>
                  ) : (
                    <div className={handles.pantheonGod}>
                      {card(deity)}
                      <span className={handles.pantheonSr}>
                        Ainda sem página
                      </span>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}

        {!shown.length && (
          <p className={handles.pantheonEmpty} role="status">
            Nenhuma divindade encontrada.
          </p>
        )}

        <details className={handles.pantheonAbout}>
          <summary>Sobre os seres divinos</summary>
          <div className={handles.pantheonAboutText}>
            {DEITY_INTRO.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>
        </details>
      </div>
    </div>
  );
};

export default PantheonIndex;
