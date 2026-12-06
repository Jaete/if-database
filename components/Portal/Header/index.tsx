'use client';

import Image from 'next/image';

import type {
  IPortalDetail,
  IPortalNavItem,
  PortalViewer,
} from '@/db/portal/portal';

import { useCssHandles } from '@/hooks/useCssHandles';
import { resolveNavHref } from '@/lib/portalView';
import { useHeader } from './useHeader';

import PortalHeaderHandles from './handles';

interface IProps {
  logo: string;
  items: IPortalNavItem[];
  forumOrigin: string;
  onOpenSection: (key: string) => void;
  onOpenViewer: (key: PortalViewer) => void;
  onSelect: (detail: IPortalDetail) => void;
}

const Header = ({
  logo,
  items,
  forumOrigin,
  onOpenSection,
  onOpenViewer,
  onSelect,
}: IProps) => {
  const handles = useCssHandles(PortalHeaderHandles);
  const {
    open,
    hidden,
    current,
    headerRef,
    menuRef,
    toggleMenu,
    show,
    onNavClick,
  } = useHeader(onOpenSection, onOpenViewer);

  return (
    <header
      ref={headerRef}
      className={`${handles.portalHeader}${hidden ? ` ${handles.portalHeader}--hidden` : ''}`}
      onFocus={show}
    >
      <div className={`${handles.portalWrap} ${handles.portalHeaderBar}`}>
        <a
          className={handles.portalHeaderLogo}
          href="#inicio"
          aria-label="Isekai Fantasy, início"
        >
          <Image
            className={handles.portalHeaderLogoImage}
            src={logo}
            width={1512}
            height={1040}
            sizes="88px"
            alt=""
          />
        </a>
        <button
          ref={menuRef}
          type="button"
          className={handles.portalHeaderMenu}
          aria-expanded={open}
          aria-controls="nav"
          onClick={toggleMenu}
        >
          Menu
        </button>
        <nav
          id="nav"
          className={`${handles.portalHeaderNav}${open ? ` ${handles.portalHeaderNav}--open` : ''}`}
          aria-label="Navegação principal"
        >
          {items.map((item) => {
            const link = resolveNavHref(item, forumOrigin);
            const icon = (
              <span className={handles.portalHeaderIcon} aria-hidden="true">
                {item.icon}
              </span>
            );
            const popup = item.viewer || item.section ? 'dialog' : undefined;
            if (link.kind === 'pending') {
              // Section and viewer items still open; the others say the link is missing.
              return (
                <button
                  key={item.id}
                  type="button"
                  className={handles.portalHeaderLink}
                  aria-haspopup={popup}
                  onClick={(event) => {
                    if (onNavClick(event, item)) return;
                    onSelect({
                      label: 'Menu',
                      title: item.label,
                      copy: 'Este link ainda não foi cadastrado.',
                    });
                  }}
                >
                  {icon}
                  {item.label}
                </button>
              );
            }
            return (
              <a
                key={item.id}
                className={handles.portalHeaderLink}
                href={link.href}
                aria-current={item.href === current ? 'location' : undefined}
                aria-haspopup={popup}
                {...(link.kind !== 'anchor' && {
                  target: link.target,
                  rel: link.rel,
                })}
                onClick={(event) => onNavClick(event, item)}
              >
                {icon}
                {item.label}
              </a>
            );
          })}
        </nav>
      </div>
    </header>
  );
};

export default Header;
