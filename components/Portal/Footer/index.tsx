'use client';

import Image from 'next/image';

import type { IPortalContent, IPortalDetail } from '@/db/portal/portal';

import { useCssHandles } from '@/hooks/useCssHandles';
import { resolvePortalHref } from '@/lib/portalView';

import SocialGlyph from '../../SocialGlyph';
import PortalFooterHandles from './handles';

interface IProps {
  content: IPortalContent;
  forumOrigin: string;
  onSelect: (detail: IPortalDetail) => void;
}

const Footer = ({ content, forumOrigin, onSelect }: IProps) => {
  const handles = useCssHandles(PortalFooterHandles);
  const { footer } = content;

  return (
    <footer className={handles.portalFooter}>
      <div className={`${handles.portalWrap} ${handles.portalFooterInner}`}>
        <a
          className={handles.portalFooterLogo}
          href="#inicio"
          aria-label="Isekai Fantasy, fórum RPG de fantasia"
        >
          <Image
            className={handles.portalFooterLogoImage}
            src={content.logo}
            width={1512}
            height={1040}
            sizes="160px"
            loading="lazy"
            alt=""
          />
        </a>
        <blockquote className={handles.portalFooterQuote}>
          {footer.quote.map((line, index) => (
            <span key={`${index}-${line}`}>
              {index > 0 && <br />}
              {line}
            </span>
          ))}
        </blockquote>
        <div className={handles.portalFooterCommunity}>
          <strong>{footer.communityTitle}</strong>
          <div
            className={handles.portalFooterSocial}
            aria-label="Canais da comunidade"
          >
            {content.socials.map((social) => {
              const target = resolvePortalHref(social.href, forumOrigin);
              if (target.kind === 'pending') {
                return (
                  <button
                    key={social.id}
                    type="button"
                    className={handles.portalFooterSocialItem}
                    aria-label={social.name}
                    onClick={() =>
                      onSelect({
                        label: 'Comunidade',
                        title: social.name,
                        copy: 'O endereço oficial deste canal ainda não foi cadastrado.',
                      })
                    }
                  >
                    <SocialGlyph icon={social.icon} />
                  </button>
                );
              }
              return (
                <a
                  key={social.id}
                  className={handles.portalFooterSocialItem}
                  aria-label={social.name}
                  href={target.href}
                  {...(target.kind !== 'anchor' && {
                    target: target.target,
                    rel: target.rel,
                  })}
                >
                  <SocialGlyph icon={social.icon} />
                </a>
              );
            })}
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
