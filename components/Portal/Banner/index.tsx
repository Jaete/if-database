'use client';

import Image from 'next/image';

import type { IPortalContent, IPortalDetail } from '@/db/portal/portal';

import { useCssHandles } from '@/hooks/useCssHandles';
import { PORTAL_HOME_COUNTS as HOME } from '@/lib/portalLimits';

import Card from '../Card';
import CenterTitle from '../CenterTitle';
import PortalBannerHandles from './handles';

interface IProps {
  content: IPortalContent;
  onSelect: (detail: IPortalDetail) => void;
}

const Banner = ({ content, onSelect }: IProps) => {
  const handles = useCssHandles(PortalBannerHandles);
  const { hero } = content;

  return (
    <div className={handles.portalBanner}>
      <section className={handles.portalHero} aria-labelledby="titulo">
        <div className={handles.portalHeroInner}>
          <h1 id="titulo">
            <Image
              className={handles.portalHeroLogo}
              src={content.logo}
              width={1512}
              height={1040}
              sizes="(max-width: 687px) 48vw, 330px"
              alt="Isekai Fantasy"
              priority
            />
          </h1>
          <p className={handles.portalHeroLabel}>{hero.label}</p>
          <p className={handles.portalHeroText}>
            {hero.lines.map((line, index) => (
              <span key={`${index}-${line}`}>
                {index > 0 && <br />}
                {line}
              </span>
            ))}
          </p>
        </div>
      </section>
      <section
        className={handles.portalJourney}
        id="guia"
        aria-labelledby="guia-titulo"
      >
        <div className={handles.portalWrap}>
          <CenterTitle id="guia-titulo" variant="journey">
            {content.journeyTitle}
          </CenterTitle>
          <div className={handles.portalBannerSteps}>
            {content.steps.slice(0, HOME.steps).map((step) => (
              <Card
                key={step.id}
                variant="step"
                title={step.title}
                subtitle={step.subtitle}
                image={step.image}
                symbol={step.symbol}
                focusY={step.focusY}
                onSelect={() =>
                  onSelect({
                    label: content.labels.steps,
                    title: step.title,
                    copy: step.copy,
                    action: step.action,
                  })
                }
              />
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};

export default Banner;
