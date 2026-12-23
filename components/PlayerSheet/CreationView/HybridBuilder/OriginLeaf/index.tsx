'use client';

import { useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { sheetSounds } from '@/lib/sheetSounds';
import { isRacialAptitudeTrait } from '@/lib/raceView';
import { lineageKey } from '../../../../RaceData/LineageTable';
import RaceArt from '../../../../RaceArt';
import LevelUpButton from '@/components/LevelUpButton';
import Spinner from '@/components/Spinner';
import { fixedAttributes } from '../format';
import { Tag } from '../Note';
import HybridBuilderHandles from '../handles';
import { originBlock } from '../slots';
import type { THybridBuilder } from '../useHybridBuilder';

interface IProps {
  builder: THybridBuilder;
  index: 0 | 1;
}

const ORDINAL = ['Primeira', 'Segunda'] as const;

/** One of the two origins: race, sub-race and, for some, the lineage. */
const OriginLeaf = ({ builder, index }: IProps) => {
  const handles = useCssHandles(HybridBuilderHandles);
  const [swapRace, setSwapRace] = useState(false);
  const [swapSub, setSwapSub] = useState(false);
  const { races, slots, canEdit, classified } = builder;
  const { pendingOrigin, originError } = builder;
  // The race just clicked shows at once, before its rows arrive.
  const loading = pendingOrigin?.index === index;
  const failed = originError?.index === index ? originError : null;
  const entry = slots[index];
  const slug = loading ? pendingOrigin.slug : entry?.race;
  const other = slots[index === 0 ? 1 : 0];
  const race = races.find((r) => r.slug === slug);
  const picked = entry && entry.race === slug ? entry : undefined;
  const bySlug = new Map(races.map((r) => [r.slug, r]));
  const sub = race?.subraces.find((s) => s.slug === picked?.subrace);
  const listRaces = !loading && (!race || swapRace);
  const listSubs = !sub || swapSub;
  const ordered = [...races].sort((a, b) => a.name.localeCompare(b.name, 'pt'));

  return (
    <section
      className={handles.crMixLeaf}
      aria-label={`${ORDINAL[index]} origem`}
      aria-busy={loading || undefined}
    >
      <div className={handles.crMixArt} aria-hidden="true">
        <RaceArt
          image={sub?.image ?? race?.images[0]}
          label={race?.name ?? '?'}
          crest={sub?.crest || race?.crest}
          plate={race?.managed}
        />
      </div>
      <div className={handles.crMixLeafBody}>
        <div className={handles.crMixLeafHead}>
          <small className={handles.crMixKicker}>{ORDINAL[index]} origem</small>
          <h4 className={handles.crMixLeafName}>
            {race?.name ?? 'Escolha a raça'}
          </h4>
          {race && (
            <span className={handles.crMixLeafActs}>
              <button
                type="button"
                className={handles.crMixLink}
                onClick={() => {
                  sheetSounds.play('paperSlide');
                  builder.openCodex({ slug: race.slug, name: race.name });
                }}
              >
                Ler no códice
              </button>
              <button
                type="button"
                className={handles.crMixLink}
                aria-expanded={swapRace}
                disabled={!canEdit}
                onClick={() => setSwapRace(!swapRace)}
              >
                {swapRace ? 'Manter' : 'Trocar'}
              </button>
            </span>
          )}
        </div>
        {loading && (
          <p className={handles.crMixText}>
            <Spinner>Carregando a origem…</Spinner>
          </p>
        )}
        {failed && (
          <div className={handles.crMixText} role="alert">
            <p>
              Não foi possível carregar{' '}
              {races.find((r) => r.slug === failed.slug)?.name ?? 'essa origem'}
              .
            </p>
            <LevelUpButton
              disabled={!canEdit}
              onClick={() => builder.setOrigin(index, failed.slug)}
            >
              Tentar de novo
            </LevelUpButton>
          </div>
        )}
        {listRaces && (
          <div
            className={handles.crMixRaces}
            role="radiogroup"
            aria-label={`Raça da ${ORDINAL[index].toLowerCase()} origem`}
          >
            {ordered.map((r) => {
              const why =
                originBlock({ race: r.slug }, other, bySlug) ||
                (!classified.has(r.slug) ? 'Sem classificação de herança' : '');
              return (
                <button
                  key={r.slug}
                  type="button"
                  role="radio"
                  className={handles.crMixOpt}
                  aria-checked={r.slug === slug}
                  disabled={!canEdit || !!why}
                  onClick={() => {
                    setSwapRace(false);
                    setSwapSub(false);
                    builder.setOrigin(index, r.slug);
                  }}
                >
                  <span className={handles.crMixThumb}>
                    <RaceArt
                      image={r.images[0]}
                      label={r.name}
                      crest={r.crest}
                      plate={r.managed}
                    />
                  </span>
                  <span>
                    <b className={handles.crMixOptName}>{r.name}</b>
                    {why && (
                      <small className={handles.crMixOptNote}>{why}</small>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        )}
        {!loading && race && !swapRace && race.subraces.length > 0 && (
          <div>
            <div className={handles.crMixLabel}>
              <span>Sub-raça</span>
              {sub ? (
                <button
                  type="button"
                  className={handles.crMixLink}
                  aria-expanded={swapSub}
                  disabled={!canEdit}
                  onClick={() => setSwapSub(!swapSub)}
                >
                  {swapSub ? 'Manter' : `Trocar (${race.subraces.length})`}
                </button>
              ) : (
                <Tag tone="incomplete">Falta</Tag>
              )}
            </div>
            <div
              className={handles.crMixOpts}
              role="radiogroup"
              aria-label={`Sub-raça de ${race.name}`}
            >
              {race.subraces
                .filter((s) => listSubs || s.slug === sub?.slug)
                .map((s) => {
                  const why = originBlock(
                    { race: race.slug, subrace: s.slug },
                    other,
                    bySlug
                  );
                  return (
                    <button
                      key={s.slug}
                      type="button"
                      role="radio"
                      className={handles.crMixOpt}
                      aria-checked={s.slug === sub?.slug}
                      disabled={!canEdit || !!why}
                      onClick={() => {
                        setSwapSub(false);
                        if (picked) builder.setSubrace(picked.key, s.slug);
                      }}
                    >
                      <i className={handles.crMixRadio} aria-hidden="true" />
                      <b className={handles.crMixOptName}>{s.name}</b>
                      <em className={handles.crMixOptAttr}>
                        +1 {fixedAttributes(race, s.slug)}
                      </em>
                      <small className={handles.crMixOptNote}>
                        {why ||
                          (s.traits ?? [])
                            .filter((t) => !isRacialAptitudeTrait(t))
                            .map((t) => t.name)
                            .join(' · ')}
                      </small>
                    </button>
                  );
                })}
            </div>
          </div>
        )}
        {!loading && race && !swapRace && !!race.lineages?.length && (
          <div>
            <div className={handles.crMixLabel}>
              <span>Linhagem dracônica</span>
              {!picked?.lineage && <Tag tone="incomplete">Falta</Tag>}
            </div>
            <div
              className={handles.crMixLineages}
              role="radiogroup"
              aria-label="Linhagem dracônica"
            >
              {race.lineages.map((l) => (
                <button
                  key={l.slug}
                  type="button"
                  role="radio"
                  className={handles.crMixOpt}
                  aria-checked={picked?.lineage === l.slug}
                  disabled={!canEdit}
                  onClick={() => {
                    if (picked) builder.setLineage(picked.key, l.slug);
                  }}
                >
                  <i
                    className={handles.crMixSwatch}
                    data-lineage={lineageKey(l.name)}
                    aria-hidden="true"
                  />
                  <b className={handles.crMixOptName}>{l.name}</b>
                  <small className={handles.crMixOptNote}>{l.element}</small>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};

export default OriginLeaf;
