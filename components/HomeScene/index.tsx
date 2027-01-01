'use client';

import { Fragment, type CSSProperties } from 'react';
import Link from 'next/link';

import type { IHomeContent } from '@/db/home/home';
import {
  isNavGroup,
  navEntriesFor,
  type INavGroup,
  type INavLink,
} from '@/lib/navEntries';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { HOME_LOGO } from '@/lib/homeContent';
import HomeSceneHandles from './handles';
import '@/styles/components/homeScene.scss';

// Top-level menu links (besides home itself) have no plate of their own.
const DIRECT_LINKS = navEntriesFor().filter(
  (entry): entry is INavLink => !isNavGroup(entry) && entry.href !== '/'
);

interface IProps {
  content: IHomeContent;
  groups: readonly INavGroup[];
  /** Entries per section, keyed by href. Shown only in the narrow list. */
  counts?: Readonly<Record<string, number>>;
  /** Editor mode: links are inert and each plate can be focused. */
  editing?: boolean;
}

/**
 * The painting with one plate per menu group; below 1000px of container it
 * becomes a band followed by a two-column list. Plates carry `data-plate` so
 * the editor can find them.
 */
const HomeScene = ({ content, groups, counts, editing = false }: IProps) => {
  const handles = useCssHandles(HomeSceneHandles);
  const { background, plates } = content;

  const artStyle = {
    '--focus-x': `${background.focus.x}%`,
    '--focus-y': `${background.focus.y}%`,
    '--focus-mobile-x': `${background.focusMobile.x}%`,
    '--focus-mobile-y': `${background.focusMobile.y}%`,
  } as CSSProperties;

  const renderLink = (
    { href, label }: INavLink,
    className: string,
    count?: number
  ) => {
    const inner = (
      <>
        <span>{label}</span>
        {count !== undefined && (
          <span className={handles.homeSceneListCount}>{count}</span>
        )}
      </>
    );
    return editing ? (
      <span className={className}>{inner}</span>
    ) : (
      <Link href={href} prefetch={false} className={className}>
        {inner}
      </Link>
    );
  };

  return (
    <div
      className={
        editing
          ? `${handles.homeScene} ${applyModifiers(handles.homeScene, 'editing')}`
          : handles.homeScene
      }
    >
      <div className={handles.homeSceneFrame}>
        {/* Plain <img>: uploaded art is already WebP and cached for good. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className={handles.homeSceneArt}
          style={artStyle}
          src={background.image}
          alt=""
          draggable={false}
          fetchPriority="high"
        />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className={handles.homeSceneLogo}
          src={HOME_LOGO}
          alt=""
          draggable={false}
        />

        <nav className={handles.homeSceneDirect} aria-label="Atalhos">
          {DIRECT_LINKS.map((link) => (
            <Fragment key={link.href}>
              {renderLink(link, handles.homeSceneDirectLink)}
            </Fragment>
          ))}
        </nav>

        <nav aria-label="Seções">
          {groups.map((group) => (
            <div
              key={group.key}
              className={
                plates[group.key].tip === 'up'
                  ? `${handles.homeScenePlate} ${applyModifiers(handles.homeScenePlate, 'up')}`
                  : handles.homeScenePlate
              }
              data-plate={group.key}
              tabIndex={editing ? 0 : undefined}
              role={editing ? 'group' : undefined}
              aria-label={editing ? `Placa ${group.label}` : undefined}
              style={
                {
                  '--plate-x': `${plates[group.key].x}%`,
                  '--plate-x-shift': `-${plates[group.key].x}%`,
                  '--plate-y': `${plates[group.key].y}%`,
                } as CSSProperties
              }
            >
              <div className={handles.homeScenePlateCard}>
                <h2 className={handles.homeScenePlateTitle}>{group.label}</h2>
                <ul className={handles.homeScenePlateLinks}>
                  {group.items.map((item) => (
                    <li key={item.href}>
                      {renderLink(item, handles.homeScenePlateLink)}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ))}
        </nav>
      </div>

      <nav className={handles.homeSceneList} aria-label="Seções">
        {DIRECT_LINKS.map((link) => (
          <Fragment key={link.href}>
            {renderLink(link, handles.homeSceneListDirect, counts?.[link.href])}
          </Fragment>
        ))}
        {groups.map((group) => (
          <div key={group.key} className={handles.homeSceneListGroup}>
            <h2 className={handles.homeSceneListTitle}>{group.label}</h2>
            <ul>
              {group.items.map((item) => (
                <li key={item.href}>
                  {renderLink(
                    item,
                    handles.homeSceneListLink,
                    counts?.[item.href]
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
    </div>
  );
};

export default HomeScene;
