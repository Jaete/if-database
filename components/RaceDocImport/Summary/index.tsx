'use client';

import { useId, type CSSProperties } from 'react';
import type { IRaceDocImage, TRaceDocData } from '@/lib/raceDoc/types';
import { isConvertibleUrl } from '@/lib/raceDoc/art';
import { artLabel } from '@/lib/raceExternalArt';
import { useCssHandles } from '@/hooks/useCssHandles';
import { AlertIcon } from '../../Icons';
import RaceArt from '../../RaceArt';
import Pill from '../Pill';
import RaceDocSummaryHandles from './handles';

interface IProps {
  data: TRaceDocData;
  images: IRaceDocImage[];
  /** The slug is already taken: the document would replace (or be refused). */
  taken: boolean;
}

const ACCESS: Record<string, string> = {
  convencional: 'Convencional',
  restrito: 'Restrito',
  exclusivo: 'Exclusivo',
};

const host = (url: string) => {
  try {
    const parsed = new URL(url);
    return `${parsed.hostname}${parsed.pathname}`;
  } catch {
    return url;
  }
};

/** What was read from the document: identity, counts, sub-races and arts. */
const Summary = ({ data, images, taken }: IProps) => {
  const handles = useCssHandles(RaceDocSummaryHandles);
  const titleId = useId();
  const shared = data.traits.length + (data.baseOnlyTraits?.length ?? 0);
  const lineages = data.lineages ?? [];
  const evolutions = data.evolutions ?? [];
  const convertible = images.filter((image) =>
    isConvertibleUrl(image.url)
  ).length;

  return (
    <section className={handles.raceDocSum} aria-labelledby={titleId}>
      <div className={handles.raceDocSumHead}>
        <span className={handles.raceDocThumb}>
          <RaceArt image={data.images[0]} label={data.name} plate />
        </span>
        <div className={handles.raceDocSumId}>
          <span className={handles.raceDocCap}>
            {taken
              ? 'Lida do documento · endereço já em uso'
              : 'Raça nova · lida do documento'}
          </span>
          <h2 id={titleId}>{data.name}</h2>
          <p className={handles.raceDocSlug}>
            endereço <b>/races/{data.slug}</b>
          </p>
          <div className={handles.raceDocKick}>
            {data.access && (
              <Pill tone="acc">
                Acesso {ACCESS[data.access]?.toLowerCase() ?? data.access}
              </Pill>
            )}
            {data.rarity && <Pill>Raridade: {data.rarity}</Pill>}
          </div>
          <dl className={handles.raceDocCounts}>
            <div>
              <dt>Sub-raças</dt>
              <dd>{data.subraces.length}</dd>
            </div>
            <div>
              <dt>Compartilhadas</dt>
              <dd>
                {shared}
                <small>habil.</small>
              </dd>
            </div>
            <div>
              <dt>Evoluções</dt>
              <dd>{evolutions.length}</dd>
            </div>
            <div>
              <dt>Linhagens</dt>
              <dd>{lineages.length}</dd>
            </div>
            <div>
              <dt>Imagens</dt>
              <dd>
                {images.length}
                {convertible > 0 && <small>{convertible} convertíveis</small>}
              </dd>
            </div>
          </dl>
        </div>
      </div>

      <div className={handles.raceDocSumCols}>
        <div className={handles.raceDocSumCol}>
          <h3>Sub-raças e evolução</h3>
          {data.subraces.length + evolutions.length === 0 ? (
            <p className={handles.raceDocSumNote}>
              Raça sem sub-raças nem evoluções.
            </p>
          ) : (
            <ul className={handles.raceDocSubList}>
              {[
                ...data.subraces.map((sub) => ({ ...sub, evo: false })),
                ...evolutions.map((evo) => ({ ...evo, evo: true })),
              ].map((item) => (
                <li
                  key={`${item.evo ? 'evo' : 'sub'}-${item.slug}`}
                  className={handles.raceDocSubRow}
                >
                  <span className={handles.raceDocThumb}>
                    <RaceArt image={item.image} label={item.name} plate />
                  </span>
                  <span className={handles.raceDocSubName}>
                    <b>{item.name}</b>
                    <small>
                      {item.evo
                        ? `evolução${
                            'origin' in item && item.origin
                              ? ` de ${item.origin}`
                              : ''
                          }`
                        : item.epithet}
                    </small>
                  </span>
                  <span className={handles.raceDocSubCount}>
                    {item.traits.length}
                    <small>habil.</small>
                  </span>
                  <span className={handles.raceDocSubApt}>
                    {item.evo &&
                    item.access &&
                    item.access !== 'convencional' ? (
                      <Pill tone="warn">{ACCESS[item.access]}</Pill>
                    ) : (
                      (item.abilityBonusOverride ||
                        item.abilityScoreIncrease) && (
                        <span>
                          {item.abilityBonusOverride ||
                            item.abilityScoreIncrease}
                        </span>
                      )
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {lineages.length > 0 && (
            <div className={handles.raceDocLineages}>
              <b>Linhagens:</b>
              {lineages.map((lineage) => (
                <span key={lineage.slug}>
                  <i
                    className={handles.raceDocSwatch}
                    style={
                      { '--raceDocSwatch': lineage.color } as CSSProperties
                    }
                  />
                  {lineage.name} · {lineage.element}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className={handles.raceDocSumCol} id="raceDocImages">
          <h3>Imagens encontradas</h3>
          {images.length === 0 ? (
            <p className={handles.raceDocSumNote}>
              O documento não traz nenhuma imagem.
            </p>
          ) : (
            <ul
              className={handles.raceDocImgGrid}
              // Scrolls sideways on narrow screens: keyboard users need focus.
              tabIndex={0}
              aria-label="Imagens encontradas"
            >
              {images.map((image) => (
                <li key={image.where} className={handles.raceDocImgCard}>
                  <span className={handles.raceDocThumb}>
                    <RaceArt
                      image={{ url: image.url, focus: image.focus }}
                      label={data.name}
                    />
                  </span>
                  <span className={handles.raceDocImgWhere}>
                    {artLabel(image.where, data)}
                  </span>
                  <span className={handles.raceDocImgHost} title={image.url}>
                    {host(image.url)}
                  </span>
                  {isConvertibleUrl(image.url) ? (
                    <Pill>Será convertida</Pill>
                  ) : (
                    <Pill tone="warn" icon={<AlertIcon />}>
                      Outro site · fica externa
                    </Pill>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
};

export default Summary;
