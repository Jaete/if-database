'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { holdNavigation } from '@/lib/navigationGuard';
import { isNavGroup } from '@/lib/navEntries';
import { roleLabel } from '@/lib/roles';
import { useNavDrawer } from './useNavDrawer';
import Drawer from '../Drawer';
import ThemeSwitch from '../ThemeSwitch';
import Accounts from './Accounts';
import { ChevronRightIcon, CloseIcon, LogOutIcon, UserIcon } from '../Icons';
import NavDrawerHandles from './handles';
import '@/styles/components/navDrawer.scss';

const NavDrawer = () => {
  const handles = useCssHandles(NavDrawerHandles);
  const router = useRouter();
  const {
    user,
    navEntries,
    openGroup,
    enterGroup,
    leaveGroup,
    returnedFrom,
    isActive,
    closeDrawer,
    handleLogout,
    isLoggingOut,
  } = useNavDrawer();

  const itemClass = (active: boolean) =>
    active
      ? `${handles.navItem} ${applyModifiers(handles.navItem, 'active')}`
      : handles.navItem;

  const renderLink = ({ href, label }: { href: string; label: string }) => (
    <Link
      key={href}
      href={href}
      prefetch={false}
      onClick={closeDrawer}
      onNavigate={(event) => {
        if (holdNavigation(() => router.push(href))) event.preventDefault();
      }}
      aria-current={isActive(href) ? 'page' : undefined}
      className={itemClass(isActive(href))}
    >
      <span className={handles.navItemLabel}>{label}</span>
      <ChevronRightIcon className={handles.navItemChevron} />
    </Link>
  );

  // The shared DrawerHeader/DrawerContent pair is skipped on purpose: this drawer
  // needs edge-to-edge rows and a footer pinned to the bottom, which their own
  // padding works against.
  return (
    <Drawer side="left" eventKey="nav-drawer" id="nav-drawer">
      <div className={handles.navDrawerHeader}>
        <span className={handles.navDrawerBrand}>Isekai Fantasy</span>
        <button
          type="button"
          className={handles.navDrawerClose}
          onClick={closeDrawer}
          aria-label="Fechar menu"
        >
          <CloseIcon />
        </button>
      </div>

      <nav className={handles.navDrawerNav}>
        {openGroup ? (
          <div key={openGroup.key} className={handles.navSubdrawer}>
            <button
              type="button"
              className={handles.navSubBack}
              onClick={leaveGroup}
              aria-label={`Voltar ao menu (${openGroup.label})`}
              autoFocus
            >
              <ChevronRightIcon className={handles.navSubBackIcon} />
              <span>{openGroup.label}</span>
            </button>
            {openGroup.items.map(renderLink)}
          </div>
        ) : (
          navEntries.map((entry) =>
            isNavGroup(entry) ? (
              <button
                key={entry.key}
                type="button"
                className={itemClass(
                  entry.items.some((item) => isActive(item.href))
                )}
                onClick={() => enterGroup(entry.key)}
                autoFocus={entry.key === returnedFrom}
              >
                <span className={handles.navItemLabel}>{entry.label}</span>
                <ChevronRightIcon className={handles.navItemChevron} />
              </button>
            ) : (
              renderLink(entry)
            )
          )
        )}
      </nav>

      <div className={handles.navDrawerFooter}>
        <ThemeSwitch />

        <Accounts currentId={user?.forumUserId}>
          {user?.avatarUrl ? (
            // Hospedado no CDN do fórum, fora do next/image por ser um host
            // externo que não vale configurar em remotePatterns para um ícone.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={user.avatarUrl}
              alt=""
              className={handles.navAccountAvatar}
              loading="lazy"
            />
          ) : (
            <UserIcon className={handles.navAccountIcon} />
          )}
          <span className={handles.navAccountText}>
            <span className={handles.navAccountName}>
              {user?.username ?? '—'}
            </span>
            <span className={handles.navAccountMeta}>
              {[user?.role ? roleLabel(user.role) : null, user?.provider]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </span>
        </Accounts>

        <button
          type="button"
          className={handles.navLogout}
          onClick={() => {
            // Signing out unmounts the screen, so it is asked about too.
            if (holdNavigation(handleLogout)) closeDrawer();
            else void handleLogout();
          }}
          disabled={isLoggingOut}
        >
          <LogOutIcon className={handles.navLogoutIcon} />
          {isLoggingOut ? 'Saindo...' : 'Sair'}
        </button>
      </div>
    </Drawer>
  );
};

export default NavDrawer;
