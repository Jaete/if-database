'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { PROFILE_AXES } from '@/lib/classView/screen';
import { thumbImageUrl } from '@/lib/imageUrl';
import type { IClassViewArchetype } from '@/lib/classView/types';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { IScreen } from '../useClassScreen';
import { ArrowLeftIcon } from '../../Icons';
import ProfileBar from '../../ProfileBar';
import Segmented from '../../Segmented';
import ToggleChip from '../../ToggleChip';
import ToggleSwitch from '../../ToggleSwitch';
import Folio from '../Folio';
import PagedTable from '../PagedTable';
import Reader from '../Reader';
import EditTools from '../EditTools';
import Powers from './Powers';
import Stage from './Stage';
import StageArt from './StageArt';
import { preloadArt } from './preloadArt';
import ScreenHandles from '../handles';
import ArchetypesHandles from './handles';
import '@/styles/components/classArchetypes.scss';

interface IProps {
  screen: IScreen;
}

const score = (a: IClassViewArchetype, axis: number) =>
  a.profile?.[PROFILE_AXES[axis][0]] ?? 0;

/** A mouse only crossing the list does not download every art. */
const HOVER_MS = 100;

/** From this width, text and abilities stand side by side. */
const SPLIT_WIDTH = 940;
/** The text leaves at least this much height to the art. */
const ART_MIN = 110;
const ART_GAP = 12;

const artRoom = {
  available: (box: HTMLElement) =>
    box.clientHeight - (box.dataset.art === undefined ? 0 : ART_MIN + ART_GAP),
  done: (box: HTMLElement) => {
    const text = box.lastElementChild as HTMLElement | null;
    const height = Math.min(
      (box.clientWidth * 9) / 16,
      box.clientHeight - (text?.offsetHeight ?? 0) - ART_GAP
    );
    box.style.setProperty('--cs-art', `${Math.max(ART_MIN, height)}px`);
  },
};

/** Showcase (list and stage) or side by side comparison. */
const Archetypes = ({ screen }: IProps) => {
  const handles = useCssHandles(ArchetypesHandles);
  const shared = useCssHandles(ScreenHandles);
  const { view, edit, choice, axes, sort } = screen;
  const gridRef = useRef<HTMLDivElement>(null);
  const [split, setSplit] = useState(true);
  /** One column: the list or the archetype, as the stylesheet says. */
  const [phone, setPhone] = useState(false);
  const all = view.archetypes;
  const rated = all.some((a) => a.profile);
  const gated = all.some((a) => a.requires.length);
  const compare = screen.compare && rated;

  let list = screen.freeOnly ? all.filter((a) => !a.requires.length) : all;
  if (axes.length) {
    list = [...list].sort((a, b) =>
      axes.reduce((sum, i) => sum + score(b, i) - score(a, i), 0)
    );
  }
  const playable = list.filter((a) => !a.reserved);
  const wanted =
    screen.stage ||
    (phone ? '' : choice?.draftSlug || screen.arc || playable[0]?.id);
  const current = all.find((a) => a.id === wanted && !a.reserved);

  const following = current ? playable.indexOf(current) + 1 : 0;
  const nextArt = following ? playable[following]?.image?.url : undefined;

  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const sizes = new ResizeObserver(() => {
      setSplit(grid.clientWidth >= SPLIT_WIDTH);
      setPhone(!!getComputedStyle(grid).getPropertyValue('--cs-one'));
    });
    sizes.observe(grid);
    return () => sizes.disconnect();
  }, [compare]);

  const hoverTimer = useRef<number | undefined>(undefined);
  const endHover = () => window.clearTimeout(hoverTimer.current);
  const startHover = (src?: string) => {
    endHover();
    hoverTimer.current = window.setTimeout(() => preloadArt(src), HOVER_MS);
  };

  const open = (id: string) => screen.go(`arq-${id}`);
  const hasCodex =
    (view.orders.length > 0 || view.domains.length > 0) && screen.onOpenOrders;
  const controls = !(phone && current) && !compare;

  const head = (
    <div
      className={`${shared.csHead} ${applyModifiers(shared.csHead, 'tight')}`}
    >
      <div>
        <h2>Arquétipos</h2>
        <p>
          {rated
            ? 'As barras são estilo, não bônus.'
            : view.archetypeLevel
              ? `Escolha a partir do nível ${view.archetypeLevel}.`
              : 'Os caminhos da classe.'}
        </p>
      </div>
      <div className={handles.csAsk}>
        {controls &&
          rated &&
          PROFILE_AXES.map(([key, label], i) => (
            <ToggleChip
              key={key}
              label={label}
              pressed={axes.includes(i)}
              onToggle={() => screen.toggleAxis(i)}
            />
          ))}
        {controls && gated && (
          <ToggleSwitch
            label="Só sem requisito"
            checked={screen.freeOnly}
            onChange={screen.setFreeOnly}
          />
        )}
        {rated && (
          <Segmented
            label="Como ver os arquétipos"
            value={compare ? 'compare' : 'show'}
            onChange={(v) => screen.setCompare(v === 'compare')}
            options={[
              { value: 'show', label: 'Vitrine' },
              { value: 'compare', label: 'Comparar' },
            ]}
          />
        )}
        {hasCodex && (
          <button
            type="button"
            className={handles.csCodex}
            title={`${view.orders.length} ordens deíficas, ${view.domains.length} domínios`}
            onClick={screen.onOpenOrders}
          >
            Ordens &amp; Domínios
          </button>
        )}
        {edit?.addArchetype && (
          <EditTools add="Arquétipo" onAdd={edit.addArchetype} />
        )}
      </div>
    </div>
  );

  if (!all.length) {
    return (
      <>
        {head}
        <p className={shared.csEmpty}>Nenhum arquétipo ainda.</p>
      </>
    );
  }

  if (compare) {
    const sorted =
      sort >= 0
        ? [...playable].sort((a, b) => score(b, sort) - score(a, sort))
        : playable;
    return (
      <>
        {head}
        <div className={handles.csCompareBox}>
          <PagedTable
            label="Páginas da comparação"
            pageLabel={(from, to) => `${from + 1}–${to + 1}`}
          >
            <table className={handles.csCompare}>
              <thead>
                <tr>
                  <th>Arquétipo</th>
                  {PROFILE_AXES.map(([key, label, short], i) => (
                    <th
                      key={key}
                      aria-sort={sort === i ? 'descending' : undefined}
                    >
                      <button
                        type="button"
                        title={`Ordenar por ${label}`}
                        aria-label={`Ordenar por ${label}`}
                        onClick={() => screen.setSort(sort === i ? -1 : i)}
                      >
                        <span className={handles.csCompareFull}>{label}</span>
                        <span className={handles.csCompareShort}>{short}</span>
                        {sort === i ? ' ↓' : ''}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sorted.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <button
                        type="button"
                        className={shared.csLink}
                        onClick={() => open(a.id)}
                      >
                        {a.name}
                      </button>
                      <small>{a.roles.join(', ')}</small>
                    </td>
                    {PROFILE_AXES.map(([key, label]) => (
                      <td key={key}>
                        {a.profile && (
                          <ProfileBar label={label} value={a.profile[key]} />
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </PagedTable>
        </div>
      </>
    );
  }

  const roster = (
    <Folio
      max={1}
      min={120}
      densities={['', '1', '2']}
      reveal={current ? all.indexOf(current) : 0}
    >
      <ul className={handles.csRoster}>
        {list.map((a) =>
          a.reserved ? (
            <li key={a.id}>
              <div className={handles.csShut}>
                <span>{a.index}</span>
                <span>
                  <b>{a.name}</b>
                  <small>Reservado. O jogador não vê esta linha.</small>
                </span>
              </div>
            </li>
          ) : (
            <li key={a.id}>
              <button
                type="button"
                className={handles.csRosterBtn}
                aria-current={current?.id === a.id ? 'true' : undefined}
                onClick={() => open(a.id)}
                onPointerEnter={(e) => {
                  if (e.pointerType === 'mouse') startHover(a.image?.url);
                }}
                onPointerLeave={endHover}
              >
                <span className={handles.csRosterThumb} aria-hidden="true">
                  {a.image ? (
                    <Image
                      src={thumbImageUrl(a.image.url, 320)}
                      alt=""
                      width={320}
                      height={180}
                      unoptimized
                    />
                  ) : (
                    a.name[0]
                  )}
                </span>
                <span className={handles.csRosterText}>
                  <b>{a.name}</b>
                  {a.roles.length > 0 && (
                    <small className={handles.csRosterRoles}>
                      {a.roles.join(', ')}
                    </small>
                  )}
                  {a.requires.length > 0 && <small>Tem requisito</small>}
                  {screen.arc === a.id && !choice && <small>O seu</small>}
                  {choice?.currentSlug === a.id && <small>Atual</small>}
                  {choice?.draftSlug === a.id && <small>Escolhido</small>}
                  {a.profile &&
                    axes.map((i) => (
                      <span key={i} className={handles.csRosterBar}>
                        <ProfileBar
                          label={PROFILE_AXES[i][1]}
                          value={score(a, i)}
                        />
                      </span>
                    ))}
                </span>
              </button>
            </li>
          )
        )}
      </ul>
    </Folio>
  );

  const reading = screen.beside ? screen.byKey.get(screen.beside) : undefined;
  const reader = reading && current && (
    <Reader
      key={reading.key}
      screen={screen}
      item={reading}
      variant="column"
      back={`Voltar a ${current.name}`}
    />
  );
  const art = current?.image && (
    <StageArt
      key={current.image.url}
      src={current.image.url}
      alt={`Arte do arquétipo ${current.name}`}
      next={nextArt}
    />
  );

  return (
    <>
      {head}
      <div
        ref={gridRef}
        className={[
          handles.csArcs,
          current && applyModifiers(handles.csArcs, 'has'),
          !split && applyModifiers(handles.csArcs, 'joined'),
        ]
          .filter(Boolean)
          .join(' ')}
      >
        {roster}
        {current && split && (
          <>
            {reader || (
              <div
                key={current.id}
                className={handles.csStage}
                data-art={current.image ? '' : undefined}
                data-reader-home=""
                tabIndex={-1}
              >
                {phone && (
                  <button
                    type="button"
                    className={handles.csStageBack}
                    onClick={() => screen.go('arquetipos')}
                  >
                    <ArrowLeftIcon />
                    Todos os arquétipos
                  </button>
                )}
                {art}
                <Folio max={1} min={180} fit={artRoom}>
                  <Stage screen={screen} archetype={current} />
                </Folio>
              </div>
            )}
            <div key={`powers-${current.id}`} className={handles.csArcPowers}>
              <Folio max={1} min={180} densities={['', '2', '1']}>
                <Powers screen={screen} archetype={current} />
              </Folio>
            </div>
          </>
        )}
        {current &&
          !split &&
          (reader || (
            <div
              key={current.id}
              className={handles.csStage}
              data-reader-home=""
              tabIndex={-1}
            >
              {phone && (
                <button
                  type="button"
                  className={handles.csStageBack}
                  onClick={() => screen.go('arquetipos')}
                >
                  <ArrowLeftIcon />
                  Todos os arquétipos
                </button>
              )}
              <Folio max={1} min={180} densities={['', '2', '1']}>
                {art}
                <Stage screen={screen} archetype={current} />
                <Powers screen={screen} archetype={current} />
              </Folio>
            </div>
          ))}
      </div>
    </>
  );
};

export default Archetypes;
