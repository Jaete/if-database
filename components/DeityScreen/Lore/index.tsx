'use client';

import type IDeity from '@/db/deities/deity';
import { useCssHandles } from '@/hooks/useCssHandles';
import { useLoreSpy } from './useLoreSpy';
import GameText from '../../GameText';
import LoreHandles from './handles';

interface IProps {
  deity: IDeity;
}

/** The whole lore in one scroll, in the order of the post. */
const Lore = ({ deity }: IProps) => {
  const handles = useCssHandles(LoreHandles);
  const { ref, current } = useLoreSpy();

  // Raças and Classes are part of the section they come under.
  const chapters: IDeity['sections'][] = [];
  deity.sections.forEach((section) => {
    if (section.sub && chapters.length) {
      chapters[chapters.length - 1].push(section);
    } else chapters.push([section]);
  });

  return (
    <article ref={ref} className={handles.deityLore}>
      <div>
        <h1 className={handles.deityHeading}>Lore de {deity.name}</h1>
        {chapters.map(([head, ...subs]) => (
          <section
            key={head.key}
            id={`lore-${head.key}`}
            className={handles.deityLoreSection}
            data-lore-section=""
          >
            <h2>{head.title}</h2>
            <GameText text={head.text} />
            {subs.map((sub) => (
              <div key={sub.key}>
                <h3>{sub.title}</h3>
                <GameText text={sub.text} />
              </div>
            ))}
          </section>
        ))}
      </div>
      <nav className={handles.deityToc} aria-label="Seções do lore">
        {chapters.map(([head], i) => (
          <a
            key={head.key}
            href={`#lore-${head.key}`}
            aria-current={i === current ? 'true' : undefined}
          >
            {head.title}
          </a>
        ))}
      </nav>
    </article>
  );
};

export default Lore;
