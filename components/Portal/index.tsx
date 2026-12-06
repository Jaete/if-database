'use client';

import type { CSSProperties } from 'react';

import type { IPortalContent } from '@/db/portal/portal';

import { useCssHandles } from '@/hooks/useCssHandles';
import { usePortal } from './usePortal';
import { bannerBlock } from '@/lib/portalView';

import Banner from './Banner';
import Block from './Block';
import DetailDialog from './DetailDialog';
import Footer from './Footer';
import Header from './Header';
import ViewerDialog from './ViewerDialog';
import PortalHandles from './handles';

import '@/styles/components/portal.scss';

interface IProps {
  content: IPortalContent;
  // Prefix for forum-relative links (socials, dialog actions).
  forumOrigin: string;
  // Strip shown above the page (draft preview).
  previewLabel?: string;
}

const Portal = ({ content, forumOrigin, previewLabel }: IProps) => {
  const handles = useCssHandles(PortalHandles);
  const {
    dialog,
    openDetail,
    openIndex,
    openSection,
    close,
    viewer,
    openViewer,
    closeViewer,
  } = usePortal(content);

  // The Guide moves into the banner only when it opens the page alone.
  const banner = bannerBlock(content);
  const rows = banner ? content.rows.slice(1) : content.rows;

  // Hero/footer art come from data, so they reach the SCSS as custom properties.
  const artVars = {
    '--portal-hero': `url(${JSON.stringify(content.hero.image)})`,
    '--portal-footer': `url(${JSON.stringify(content.footer.image)})`,
  } as CSSProperties;

  return (
    <div id="inicio" className={handles.portal} style={artVars}>
      {previewLabel && (
        <p role="status" className={handles.portalPreview}>
          {previewLabel}
        </p>
      )}
      <Header
        logo={content.logo}
        items={content.nav}
        forumOrigin={forumOrigin}
        onOpenSection={openSection}
        onOpenViewer={openViewer}
        onSelect={openDetail}
      />
      <main>
        <Banner content={content} steps={banner} onSelect={openDetail} />
        <div className={`${handles.portalWrap} ${handles.portalContent}`}>
          {rows.map((row) => {
            const blocks = row.blocks.filter((block) => block !== null);
            // A pair holding one block shows it at full width; an empty row is gone.
            if (blocks.length === 0) return null;
            const kind =
              row.kind === 'pair' && blocks.length === 2 ? 'pair' : 'single';
            return (
              <div
                key={row.id}
                className={`${handles.portalHomeRow} ${handles.portalHomeRow}--${kind}`}
              >
                {blocks.map((block) => (
                  <Block
                    key={block.id}
                    block={block}
                    paired={kind === 'pair'}
                    forumOrigin={forumOrigin}
                    onSelect={openDetail}
                    onOpenIndex={openIndex}
                  />
                ))}
              </div>
            );
          })}
        </div>
      </main>
      <Footer
        content={content}
        forumOrigin={forumOrigin}
        onSelect={openDetail}
      />
      <DetailDialog
        entry={dialog}
        forumOrigin={forumOrigin}
        onSelect={openDetail}
        onClose={close}
      />
      <ViewerDialog viewer={viewer} onClose={closeViewer} />
    </div>
  );
};

export default Portal;
