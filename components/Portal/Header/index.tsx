'use client';

import Image from 'next/image';

import type { IPortalDetail, IPortalNavItem } from '@/db/portal/portal';

import { useCssHandles } from '@/hooks/useCssHandles';
import { resolvePortalHref } from '@/lib/portalView';
import { useHeader } from './useHeader';

import PortalHeaderHandles from './handles';

interface IProps {
  logo: string;
  items: IPortalNavItem[];
  forumOrigin: string;
  onOpenSection: (key: string) => void;
  onSelect: (detail: IPortalDetail) => void;
}

const Header = ({
  logo,
  items,
  forumOrigin,
  onOpenSection,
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
  } = useHeader(onOpenSection);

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
            const link = resolvePortalHref(item.href, forumOrigin);
            const icon = (
              <span className={handles.portalHeaderIcon} aria-hidden="true">
                {item.icon}
              </span>
            );
            if (link.kind === 'pending') {
              // Section items still open their dialog; the others say the link is missing.
              return (
                <button
                  key={item.href}
                  type="button"
                  className={handles.portalHeaderLink}
                  onClick={(event) => {
                    if (item.section) {
                      onNavClick(event, item.section);
                      return;
                    }
                    onNavClick(event);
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
                key={item.href}
                className={handles.portalHeaderLink}
                href={link.href}
                aria-current={item.href === current ? 'location' : undefined}
                {...(link.kind !== 'anchor' && {
                  target: link.target,
                  rel: link.rel,
                })}
                onClick={(event) => onNavClick(event, item.section)}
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
