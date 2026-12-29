'use client';

import { Fragment } from 'react';
import Image from 'next/image';

import type { PortalViewer } from '@/db/portal/portal';
import type { ForumViewer, IForumAlerts } from '@/lib/forumSession';
import type { AlertOp } from '@/lib/portalAlerts';
import type { IHeaderItem } from './navItems';

import { useCssHandles } from '@/hooks/useCssHandles';
import { useHeader } from './useHeader';

import { UserIcon } from '../../Icons';
import AlertsBell from '../AlertsBell';
import FloatingActions from './FloatingActions';
import QuickActions from './QuickActions';
import { ACCOUNT_ITEMS, BLANK_AVATAR, SITE_ITEMS } from './navItems';
import PortalHeaderHandles from './handles';

interface IProps {
  forumOrigin: string;
  // null while the forum has not answered yet.
  viewer: ForumViewer | null;
  simple: boolean;
  bridged: boolean;
  onSimpleChange: (on: boolean) => void;
  onLogout: () => void;
  onOpenViewer: (key: PortalViewer) => void;
  alerts?: IForumAlerts;
  onAlertsChange: (op: AlertOp, ids: string[]) => void;
}

/** Copy of the forum's top bar (.menulateral, .nav-top, "Ações rápidas"). */
const Header = ({
  forumOrigin,
  viewer,
  simple,
  bridged,
  onSimpleChange,
  onLogout,
  onOpenViewer,
  alerts,
  onAlertsChange,
}: IProps) => {
  const handles = useCssHandles(PortalHeaderHandles);
  const { headerRef, hidden, show, onItemClick } = useHeader({
    simple,
    bridged,
    onOpenViewer,
    onLogout,
  });

  const loggedIn = viewer?.loggedIn === true;
  // Until the forum answers, the account links stay out (no flash of "Entrar").
  const account = viewer ? ACCOUNT_ITEMS[loggedIn ? 'in' : 'out'] : [];
  const avatar = viewer
    ? (viewer.loggedIn && viewer.avatar) || BLANK_AVATAR
    : null;
  const forum = (path: string) => forumOrigin + path;
  const quickActions = {
    forumOrigin,
    loggedIn,
    staff: viewer?.loggedIn === true && Boolean(viewer.admin || viewer.staff),
    simple,
    onSimpleChange,
  };
  // The quick actions go right before "Sair" ("Registrar-se" for guests).
  const quickActionsBefore = loggedIn ? 'sair' : 'registrar';

  const renderItem = (item: IHeaderItem, separated = false) => (
    <li
      key={item.id}
      className={`${handles.portalHeaderItem}${separated ? ` ${handles.portalHeaderItem}--separated` : ''}`}
    >
      <a
        className={`${handles.portalHeaderLink}${item.highlight ? ` ${handles.portalHeaderLink}--highlight` : ''}`}
        href={forum(item.href)}
        target="_top"
        rel={item.logout ? 'nofollow' : undefined}
        aria-haspopup={item.viewer ? 'dialog' : undefined}
        onClick={(event) => onItemClick(event, item)}
      >
        <item.icon className={handles.portalHeaderIcon} />
        {item.label}
      </a>
    </li>
  );

  return (
    <>
      <header
        ref={headerRef}
        className={`${handles.portalHeader}${hidden ? ` ${handles.portalHeader}--hidden` : ''}`}
        onFocus={show}
      >
        <div className={handles.portalHeaderBar}>
          <div className={handles.portalHeaderUser}>
            <span className={handles.portalHeaderAvatar}>
              {avatar ? (
                <Image
                  className={handles.portalHeaderAvatarImage}
                  src={avatar}
                  width={50}
                  height={50}
                  unoptimized
                  alt=""
                />
              ) : (
                <UserIcon className={handles.portalHeaderAvatarIcon} />
              )}
            </span>
            <p className={handles.portalHeaderWelcome}>
              <span className={handles.portalHeaderHello}>Boas-vindas</span>
              <span className={handles.portalHeaderName}>
                {viewer?.loggedIn ? viewer.username : viewer ? 'Anonymous' : ''}
              </span>
            </p>
          </div>
          <nav
            className={handles.portalHeaderNav}
            aria-label="Navegação do fórum"
          >
            <ul className={handles.portalHeaderList}>
              {account.map((item) =>
                item.id === quickActionsBefore ? (
                  <Fragment key={item.id}>
                    <QuickActions {...quickActions} />
                    {renderItem(item)}
                  </Fragment>
                ) : (
                  renderItem(item)
                )
              )}
              {SITE_ITEMS.map((item, index) => renderItem(item, index === 0))}
            </ul>
          </nav>
        </div>
        {alerts && (
          <AlertsBell
            key={alerts.userId}
            forumOrigin={forumOrigin}
            userId={alerts.userId}
            dismissed={alerts.dismissed}
            seen={alerts.seen}
            read={alerts.read}
            onMark={onAlertsChange}
          />
        )}
        <div className={handles.portalHeaderStrip}>
          <p className={handles.portalHeaderCrumb}>
            <a
              className={handles.portalHeaderCrumbLink}
              href={forum('/forum')}
              target="_top"
            >
              Isekai Fantasy RPG
            </a>
          </p>
        </div>
      </header>
      {viewer && <FloatingActions {...quickActions} />}
    </>
  );
};

export default Header;
