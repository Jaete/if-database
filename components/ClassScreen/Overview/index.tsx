'use client';

import { useContext, type ReactNode } from 'react';
import Image from 'next/image';
import { ATTRIBUTE_LABELS } from '@/lib/levelUp';
import { thumbImageUrl } from '@/lib/imageUrl';
import { isMagicClass, MAX_CLASS_LEVEL } from '@/lib/classView/screen';
import { ROW_FIELDS } from '@/lib/classKitEdits';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { IScreen } from '../useClassScreen';
import type { IScreenMeta } from '../types';
import { PencilIcon, PlusIcon } from '../../Icons';
import GameText from '../../GameText';
import GlossaryText from '../../GlossaryText';
import { TextLinkContext } from '../../GameText/textLink';
import EditTools from '../EditTools';
import Folio from '../Folio';
import type { IFolioFit } from '../Folio/useFolio';
import ScreenHandles from '../handles';
import OverviewHandles from './handles';
import '@/styles/components/classOverview.scss';

interface IProps {
  screen: IScreen;
  meta?: IScreenMeta;
  /** Edition 1: the stored description, editable in place. */
  about?: ReactNode;
}

interface IFact {
  label: string;
  value: ReactNode;
  tool?: ReactNode;
}

/** Longer values are not a number to show big: they go to the list, whole. */
const TILE_LENGTH = 12;
/** The least the art keeps when the presentation is long. */
const ART_MIN = 112;
const THUMB_WIDTH = 110;
const THUMB_ROW = 64;

const attributeName = (key: string) =>
  ATTRIBUTE_LABELS[key as keyof typeof ATTRIBUTE_LABELS]?.[0] ?? key;

const gapOf = (box: HTMLElement) =>
  parseFloat(getComputedStyle(box).rowGap) || 0;

const heightOf = (box: HTMLElement, part: string) =>
  box.querySelector<HTMLElement>(`[data-part="${part}"]`)?.offsetHeight ?? 0;

const presentationFit: IFolioFit = {
  // Edition 1 art is portrait: it sits beside the text, not above it.
  available: (box) =>
    box.clientHeight -
    heightOf(box, 'title') -
    (box.dataset.portrait === undefined
      ? ART_MIN + 2 * gapOf(box)
      : gapOf(box)),
};

/** "Visão geral": identity, art, the facts and the way to each page. */
const Overview = ({ screen, meta, about }: IProps) => {
  const handles = useCssHandles(OverviewHandles);
  const mentions = useContext(TextLinkContext);
  const shared = useCssHandles(ScreenHandles);
  const { view, edit, chapters, openPage } = screen;
  const { header } = view;
  const archetypes = view.archetypes.filter((a) => !a.reserved);

  const pencil = (target: string, fields: string[], name: string) =>
    edit?.fields && (
      <EditTools
        name={name}
        onEdit={() => edit.fields!(target, fields, name)}
      />
    );
  const classPencil = (label: string, field: string) =>
    pencil('class', [field], label);
  /** A row of the class document; some are fields of the class. */
  const rowPencil = (label: string) => {
    const field = Object.keys(ROW_FIELDS).find(
      (key) => ROW_FIELDS[key] === label
    );
    return field
      ? classPencil(label, field)
      : pencil(`info:${label}`, ['value'], label);
  };

  const tiles: IFact[] = [];
  const facts: IFact[] = [];
  const fact = (label: string, value: ReactNode, tool?: ReactNode) => {
    if (value) facts.push({ label, value, tool });
  };
  const tile = (label: string, value?: string, tool?: ReactNode) => {
    if (!value) return;
    (value.length <= TILE_LENGTH ? tiles : facts).push({ label, value, tool });
  };

  tile('Dado de Vida', header.hitDie, classPencil('Dado de Vida', 'hitDie'));
  tile(
    'Dado de Energia',
    header.energy &&
      `${header.energy.die}${
        header.energy.resource && !header.energy.die.includes('(')
          ? ` (${header.energy.resource})`
          : ''
      }`,
    pencil('class', ['energyDie', 'resourceLabel'], 'Dado de Energia')
  );
  tile(
    'Conjuração',
    view.spellcastingAbility && attributeName(view.spellcastingAbility)
  );
  fact(
    'PV no 1º nível',
    header.hpAtFirstLevel,
    classPencil('PV no 1º nível', 'hpAtFirstLevel')
  );
  fact(
    'PV por nível',
    header.hpPerLevel,
    classPencil('PV por nível', 'hpPerLevel')
  );
  fact('Atributos', header.attributes, rowPencil('Atributos'));
  [...header.proficiencies, ...header.facts].forEach((f) =>
    fact(f.label, f.value, rowPencil(f.label))
  );
  if (view.archetypeLevel) {
    fact(
      'Nível do arquétipo',
      `A partir do nível ${view.archetypeLevel}`,
      classPencil('nível do arquétipo', 'archetypeLevel')
    );
  }
  fact('Equipamento inicial', header.equipment.join('; '));
  if (meta?.aliases?.length) {
    fact('Também escrita como', meta.aliases.join(', '));
  }
  if (meta?.sourceUrl) {
    fact(
      'Fonte',
      <>
        <a href={meta.sourceUrl} target="_blank" rel="noopener noreferrer">
          tópico no fórum
        </a>
        {meta.importedAt &&
          `, importada em ${new Date(meta.importedAt).toLocaleDateString('pt-BR', { timeZone: 'UTC' })}`}
      </>
    );
  }
  if (meta?.unparsed) {
    fact(
      'Importação',
      'O texto deste tópico não pôde ser estruturado com segurança: só a progressão por nível foi importada.'
    );
  }

  // The tagline opens the presentation, unless the text already starts with it.
  const { tagline } = header;
  const paragraphs =
    view.edition === 1
      ? tagline
        ? [tagline]
        : []
      : tagline &&
          !header.presentation.some((p) => p.startsWith(tagline.slice(0, 30)))
        ? [tagline, ...header.presentation]
        : header.presentation;

  const kind =
    (meta?.isSpellcaster ?? isMagicClass(view))
      ? 'Classe mágica'
      : 'Classe marcial';
  const players = meta?.playerCount ?? 0;

  const captions: Record<string, string> = {
    regras: 'PV, recursos, ações e limites da classe',
    niveis: 'O que entra em cada um',
    arquetipos: 'Os caminhos da classe',
    habilidades: 'Da classe e de cada arquétipo',
    tecnicas: chapters.find((c) => c.id === 'tecnicas')?.question ?? '',
    magias: 'A lista inteira, por círculo',
  };
  const shortcuts = chapters.filter((c) => c.id in captions);

  const factsFit: IFolioFit = {
    available: (box) =>
      box.clientHeight - (tiles.length ? heightOf(box, 'vit') + gapOf(box) : 0),
    // The thumbs take what is left, when there is room for all of them.
    done: (box, height) => {
      const thumbs = box.querySelector<HTMLElement>('[data-part="thumbs"]');
      if (!thumbs) return;
      const left =
        box.clientHeight -
        (tiles.length ? heightOf(box, 'vit') + gapOf(box) : 0) -
        height -
        gapOf(box);
      const columns = Math.max(
        1,
        Math.floor((box.clientWidth + 6) / (THUMB_WIDTH + 6))
      );
      thumbs.hidden =
        left < Math.ceil(archetypes.length / columns) * THUMB_ROW + 40;
    },
    reset: (box) => {
      const thumbs = box.querySelector<HTMLElement>('[data-part="thumbs"]');
      if (thumbs) thumbs.hidden = false;
    },
  };

  const hasPresentation = paragraphs.length > 0 || !!about;

  return (
    <div className={handles.csOv}>
      <section
        className={`${handles.csOvId}${
          view.edition === 1
            ? ` ${applyModifiers(handles.csOvId, 'portrait')}`
            : ''
        }`}
        data-portrait={view.edition === 1 ? '' : undefined}
      >
        <div data-part="title">
          <div className={handles.csOvTitle}>
            <h1 className={handles.csOvName}>{header.name}</h1>
            {header.roles.length > 0 && <p>{header.roles.join(', ')}</p>}
            {pencil('class', ['name', 'roles'], 'nome e papéis')}
          </div>
          {meta && (
            <ul className={handles.csOvKicker}>
              <li>{kind}</li>
              <li>
                {players === 0
                  ? 'Nenhum jogador'
                  : players === 1
                    ? '1 jogador'
                    : `${players} jogadores`}
              </li>
              {header.isUnique && (
                <li className={handles.csOvBadge}>
                  {meta.takenBy
                    ? `Classe única · ${meta.takenBy.name}`
                    : 'Classe única, sem dono'}
                </li>
              )}
            </ul>
          )}
          {!meta && header.isUnique && (
            <p className={handles.csOvBadge}>Classe única</p>
          )}
          {!header.selectable && (
            <p className={shared.csPend}>
              Esta classe está {header.unavailableReason ?? 'fechada'} e não
              aceita fichas novas.
            </p>
          )}
        </div>

        <div className={handles.csOvArt}>
          {header.image ? (
            <Image
              className={handles.csOvImage}
              src={header.image.url}
              alt={header.image.alt}
              width={1280}
              height={720}
              unoptimized
              priority
            />
          ) : (
            <span className={handles.csOvNoArt} aria-hidden="true">
              {header.name[0]}
            </span>
          )}
          {edit && (
            <button
              type="button"
              className={handles.csOvImageBtn}
              onClick={edit.overview}
            >
              {header.image ? <PencilIcon /> : <PlusIcon />}
              {header.image ? 'Trocar imagem' : 'Imagem'}
            </button>
          )}
        </div>

        {hasPresentation && (
          <Folio max={1} fit={presentationFit} className={handles.csOvPres}>
            {edit?.fields && view.edition === 2 && (
              <span className={handles.csOvPresTool}>
                {pencil(
                  'class',
                  ['identity', 'presentation'],
                  'identidade e apresentação'
                )}
              </span>
            )}
            {paragraphs.map((text, i) => (
              <GameText key={i} text={text} staff={!!view.staff} />
            ))}
            {about}
          </Folio>
        )}
      </section>

      <section className={handles.csOvFx} aria-label="Ficha rápida">
        {tiles.length > 0 && (
          <dl className={handles.csOvVit} data-part="vit">
            {tiles.map((t) => (
              <div key={t.label}>
                <dt>{t.label}</dt>
                <dd>
                  <b>{t.value}</b>
                  {t.tool}
                </dd>
              </div>
            ))}
          </dl>
        )}
        {facts.length > 0 && (
          <Folio max={1} fit={factsFit}>
            <dl className={handles.csOvFacts}>
              {facts.map((f, i) => (
                <div key={`${f.label}-${i}`} className={handles.csOvFact}>
                  <dt data-hd={f.label}>
                    {mentions ? (
                      mentions(f.label, (rest) => <GlossaryText text={rest} />)
                    ) : (
                      <GlossaryText text={f.label} />
                    )}
                  </dt>
                  <dd>
                    <span>
                      {typeof f.value === 'string' ? (
                        <GlossaryText text={f.value} />
                      ) : (
                        f.value
                      )}
                    </span>
                    {f.tool}
                  </dd>
                </div>
              ))}
            </dl>
          </Folio>
        )}
        {archetypes.length > 0 && (
          <div className={handles.csOvThumbs} data-part="thumbs">
            <h2>
              Os caminhos
              <span>
                {archetypes.length}{' '}
                {archetypes.length > 1 ? 'arquétipos' : 'arquétipo'}
              </span>
            </h2>
            <ul>
              {archetypes.map((a) => (
                <li key={a.id}>
                  <button
                    type="button"
                    className={handles.csOvThumb}
                    title={a.name}
                    onClick={() => screen.go(`arq-${a.id}`)}
                  >
                    {a.image ? (
                      <Image
                        src={thumbImageUrl(a.image.url, 320)}
                        alt=""
                        width={320}
                        height={180}
                        unoptimized
                      />
                    ) : (
                      <span aria-hidden="true">{a.name[0]}</span>
                    )}
                    <span>{a.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {shortcuts.length > 0 && (
        <nav className={handles.csOvGo} aria-label="Páginas da classe">
          {shortcuts.map((c) => (
            <a
              key={c.id}
              href={`#${c.id}`}
              className={handles.csOvCard}
              onClick={(event) => {
                event.preventDefault();
                openPage(c.id);
              }}
            >
              <span className={handles.csOvCount}>
                {c.id === 'niveis' ? MAX_CLASS_LEVEL : c.count || ''}
              </span>
              <b>{c.label}</b>
              <small>{captions[c.id]}</small>
            </a>
          ))}
        </nav>
      )}
    </div>
  );
};

export default Overview;
