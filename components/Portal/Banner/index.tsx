'use client';

import Image from 'next/image';

import type {
  IPortalContent,
  IPortalDetail,
  IPortalStepsBlock,
} from '@/db/portal/portal';

import { useCssHandles } from '@/hooks/useCssHandles';
import { homeItems } from '@/lib/portalView';

import Card from '../Card';
import CenterTitle from '../CenterTitle';
import PortalBannerHandles from './handles';

interface IProps {
  content: IPortalContent;
  // The Guide shown inside the banner (first block of the first single row), if any.
  steps: IPortalStepsBlock | null;
  onSelect: (detail: IPortalDetail) => void;
}

const Banner = ({ content, steps, onSelect }: IProps) => {
  const handles = useCssHandles(PortalBannerHandles);
  const { hero } = content;

  return (
    <div
      className={`${handles.portalBanner}${steps ? '' : ` ${handles.portalBanner}--plain`}`}
    >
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
      {steps && (
        <section
          className={handles.portalJourney}
          id={steps.id}
          aria-labelledby={`${steps.id}-titulo`}
        >
          <div className={handles.portalWrap}>
            <CenterTitle id={`${steps.id}-titulo`} variant="journey">
              {steps.title}
            </CenterTitle>
            <div className={handles.portalBannerSteps}>
              {homeItems(steps).map((step) => (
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
                      label: steps.label,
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
      )}
    </div>
  );
};

export default Banner;
