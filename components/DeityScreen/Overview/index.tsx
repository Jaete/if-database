'use client';

import Image from 'next/image';
import Link from 'next/link';
import type IDeity from '@/db/deities/deity';
import type { IDeityRelations, TDeityCategory } from '@/db/deities/deity';
import { useCssHandles } from '@/hooks/useCssHandles';
import { imageSourceProps } from '@/lib/imageUrl';
import OverviewHandles from './handles';

interface IProps {
  deity: IDeity;
  registered: string[];
  basePath: string;
}

// [goddess, god, unknown]
const CATEGORY_LABELS: Record<TDeityCategory, [string, string, string]> = {
  maior: ['Deusa Maior', 'Deus Maior', 'Maior'],
  antigo: ['Deusa Antiga', 'Deus Antigo', 'Antigo'],
  novo: ['Deusa Nova', 'Deus Novo', 'Novo'],
};

const categoryLabel = ({ category, gender }: IDeity) =>
  CATEGORY_LABELS[category][gender === 'f' ? 0 : gender === 'm' ? 1 : 2];

/** Commas outside parentheses, epithets ("..., o Destruidor") kept. */
const splitRelations = (text: string) =>
  text.split(/,(?![^()]*\))(?!\s*(?:o|a)\s)/).map((item) => item.trim());

const Overview = ({ deity, registered, basePath }: IProps) => {
  const handles = useCssHandles(OverviewHandles);
  const filled = (list: [string, string | undefined][]) =>
    list.filter(([, value]) => value);

  const vitals = filled([
    ['Categoria', categoryLabel(deity)],
    ['Nível de Poder', deity.powerLevel],
    ['Tendência', deity.tendency],
    ['Plano de Origem', deity.plane],
  ]);
  const sacred = filled([
    ['Artefato', deity.artifact],
    ['Gema Sagrada', deity.sacredGem],
    ['Cor Sagrada', deity.sacredColor],
    ['Mês Sagrado', deity.sacredMonth],
    ['Símbolo Sagrado', deity.sacredSymbol],
    ['Elemento Associado', deity.element],
  ]);
  const relations = (
    [
      ['Divindades Aliadas', deity.allies],
      ['Divindades Rivais', deity.rivals],
    ] satisfies [string, IDeityRelations][]
  ).filter(([, relation]) => relation?.text);
  const refs = relations.flatMap(([, relation]) => relation.refs);

  // Listed by name only when every piece of the line is one: otherwise the
  // line is shown as written.
  const names = ({ text, refs: list }: IDeityRelations) => {
    const pieces = splitRelations(text);
    if (!list.length || pieces.length !== list.length) return <p>{text}</p>;
    return (
      <ul className={handles.deityNames}>
        {pieces.map((piece, i) => (
          <li key={piece}>
            {registered.includes(list[i].slug) ? (
              <Link href={`${basePath}/${list[i].slug}`} prefetch={false}>
                {piece}
              </Link>
            ) : (
              piece
            )}
          </li>
        ))}
      </ul>
    );
  };

  return (
    <article className={handles.deityFace}>
      {deity.image && (
        <figure className={handles.deityArt}>
          {/* `fill` needs a relative box, and the figure is sticky. */}
          <span className={handles.deityArtBox}>
            <Image
              className={handles.deityArtImg}
              src={deity.image}
              alt={`Arte de ${deity.name}`}
              fill
              sizes="(max-width: 640px) 100vw, 640px"
              {...imageSourceProps(deity.image)}
              loading="eager"
              fetchPriority="high"
            />
          </span>
        </figure>
      )}
      <div>
        <h1 className={handles.deityName}>{deity.name}</h1>
        <p className={handles.deitySummary}>{deity.summary}</p>
        <dl className={handles.deityVitals}>
          {vitals.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>

        {deity.titles.length > 0 && (
          <section className={handles.deityBlock}>
            <h2>Títulos</h2>
            <ul className={handles.deityTitles}>
              {deity.titles.map((title) => (
                <li key={title}>{title}</li>
              ))}
            </ul>
          </section>
        )}

        {deity.portfolio.length > 0 && (
          <section className={handles.deityBlock}>
            <h2>Portfólio</h2>
            <ul className={handles.deityChips}>
              {deity.portfolio.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>
        )}

        {relations.length > 0 && (
          <section className={handles.deityBlock}>
            <div className={handles.deityRelations}>
              {relations.map(([label, relation]) => (
                <div key={label}>
                  <h2>{label}</h2>
                  {names(relation)}
                </div>
              ))}
            </div>
            {refs.length > 0 &&
              !refs.some((ref) => registered.includes(ref.slug)) && (
                <p className={handles.deityHint}>
                  Estas divindades ainda não têm página no Panteão.
                </p>
              )}
          </section>
        )}

        {sacred.length > 0 && (
          <section className={handles.deityBlock}>
            <h2>Sagrado a {deity.name}</h2>
            <dl className={handles.deitySacred}>
              {sacred.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
      </div>
    </article>
  );
};

export default Overview;
