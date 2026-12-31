'use client';

import type { ReactNode } from 'react';
import Image from 'next/image';
import { ATTRIBUTE_LABELS } from '@/lib/levelUp';
import { thumbImageUrl } from '@/lib/imageUrl';
import {
  isMagicClass,
  MAX_CLASS_LEVEL,
  totalsUntil,
} from '@/lib/classView/screen';
import { KIND_INFO } from '@/lib/classView/usage';
import { ROW_FIELDS } from '@/lib/classKitEdits';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { IScreen } from '../useClassScreen';
import type { IScreenMeta } from '../types';
import { ChevronRightIcon, PencilIcon, PlusIcon } from '../../Icons';
import EditTools from '../EditTools';
import ScreenHandles from '../handles';
import CoverHandles from './handles';
import '@/styles/components/classCover.scss';

interface IProps {
  screen: IScreen;
  meta?: IScreenMeta;
  about?: ReactNode;
  candidate?: ReactNode;
}

const attributeName = (key: string) =>
  ATTRIBUTE_LABELS[key as keyof typeof ATTRIBUTE_LABELS]?.[0] ?? key;

/** The "Classe" chapter: identity, shortcuts, art and the facts. */
const Cover = ({ screen, meta, about, candidate }: IProps) => {
  const handles = useCssHandles(CoverHandles);
  const shared = useCssHandles(ScreenHandles);
  const { view, items, edit, chapters, go } = screen;
  const { header } = view;

  const archetypes = view.archetypes.filter((a) => !a.reserved);
  const picks = totalsUntil(view, MAX_CLASS_LEVEL).techniques;
  const stanceUsers = (stance: string) =>
    items.filter((i) => i.power.tags.includes(`Postura ${stance}`)).length;

  const figure = (id: string): ReactNode => {
    if (id === 'niveis') {
      return Array.from({ length: MAX_CLASS_LEVEL }, (_, i) => (
        <i
          key={i}
          className={`${handles.csGoLevel}${
            i < screen.level
              ? ` ${applyModifiers(handles.csGoLevel, 'on')}`
              : ''
          }`}
        >
          {i + 1}
        </i>
      ));
    }
    if (id === 'arquetipos') {
      const art = archetypes.filter((a) => a.image).slice(0, 4);
      if (art.length) {
        // The fewer the arts, the wider each cell of the card.
        const width = art.length === 1 ? 960 : art.length === 2 ? 640 : 320;
        return art.map((a) => (
          <Image
            key={a.id}
            src={thumbImageUrl(a.image!.url, width)}
            alt=""
            width={320}
            height={180}
            unoptimized
          />
        ));
      }
      return count(archetypes.length, 'caminhos');
    }
    if (id === 'repertorio') {
      const moments = (['standard', 'bonus', 'reaction'] as const).map(
        (kind) => [
          items.filter((i) => i.kinds.includes(kind)).length,
          KIND_INFO[kind].name.replace('Ação ', ''),
        ]
      );
      if (moments.some(([n]) => n)) {
        return moments.map(([n, label]) => count(n as number, label as string));
      }
      return count(items.filter((i) => !i.linked).length, 'opções');
    }
    return count(view.staff?.pendings.length ?? 0, 'itens em aberto');
  };

  const count = (n: number, label: string) => (
    <span key={label} className={handles.csGoCount}>
      <b>{n}</b>
      {label}
    </span>
  );

  const pencil = (target: string, fields: string[], name: string) =>
    edit?.fields && (
      <EditTools
        name={name}
        onEdit={() => edit.fields!(target, fields, name)}
      />
    );

  const facts: [string, ReactNode, boolean?, ReactNode?][] = [];
  const fact = (
    label: string,
    value: ReactNode,
    big?: boolean,
    tool?: ReactNode
  ) => {
    if (value) facts.push([label, value, big, tool]);
  };
  const classFact = (label: string, field: string) =>
    pencil('class', [field], label);
  /** A row of the class document; some are fields of the class. */
  const rowFact = (label: string) => {
    const field = Object.keys(ROW_FIELDS).find(
      (key) => ROW_FIELDS[key] === label
    );
    return field
      ? classFact(label, field)
      : pencil(`info:${label}`, ['value'], label);
  };
  fact(
    'Dado de Vida',
    header.hitDie,
    true,
    classFact('Dado de Vida', 'hitDie')
  );
  fact(
    'Dado de Energia',
    header.energy &&
      `${header.energy.die}${
        header.energy.resource && !header.energy.die.includes('(')
          ? ` (${header.energy.resource})`
          : ''
      }`,
    true,
    pencil('class', ['energyDie', 'resourceLabel'], 'Dado de Energia')
  );
  fact(
    'PV no 1º nível',
    header.hpAtFirstLevel,
    false,
    classFact('PV no 1º nível', 'hpAtFirstLevel')
  );
  fact(
    'PV por nível',
    header.hpPerLevel,
    false,
    classFact('PV por nível', 'hpPerLevel')
  );
  fact('Atributos', header.attributes, false, rowFact('Atributos'));
  fact(
    'Conjuração',
    view.spellcastingAbility && attributeName(view.spellcastingAbility)
  );
  [...header.proficiencies, ...header.facts].forEach((f) =>
    fact(f.label, f.value, false, rowFact(f.label))
  );
  if (archetypes.length) {
    fact(
      'Arquétipo',
      <>
        <button
          type="button"
          className={shared.csLink}
          onClick={() => go('arquetipos')}
        >
          {archetypes.length} {archetypes.length > 1 ? 'caminhos' : 'caminho'}
        </button>
        {view.archetypeLevel
          ? `, a partir do nível ${view.archetypeLevel}`
          : ''}
      </>,
      false,
      classFact('nível do arquétipo', 'archetypeLevel')
    );
  }
  if (picks) {
    fact(
      'Técnicas',
      <>
        <button
          type="button"
          className={shared.csLink}
          onClick={() => screen.showRepertoire({ tab: 'tec' })}
        >
          {picks} {picks > 1 ? 'escolhas' : 'escolha'}
        </button>{' '}
        até o nível {MAX_CLASS_LEVEL}
      </>
    );
  }

  // Edition 1 shows the whole description in its own, editable, section.
  const lead =
    view.edition === 2
      ? (header.tagline ?? header.presentation[0])
      : header.tagline;
  const rest =
    view.edition === 2 ? header.presentation.slice(header.tagline ? 0 : 1) : [];
  const kind =
    (meta?.isSpellcaster ?? isMagicClass(view))
      ? 'Classe mágica'
      : 'Classe marcial';
  const players = meta?.playerCount ?? 0;
  const shortcuts = chapters.slice(1);
  const staffNotes = view.stances.flatMap((s) => s.staff?.pending ?? []);

  return (
    <>
      {candidate}
      <div className={handles.csTitleRow}>
        <h1 className={shared.csTitle}>{header.name}</h1>
        {header.roles.length > 0 && <p>{header.roles.join(', ')}</p>}
        {pencil('class', ['name', 'roles'], 'nome e papéis')}
      </div>
      {meta && (
        <ul className={handles.csKicker}>
          <li>{kind}</li>
          <li>
            {players === 0
              ? 'Nenhum jogador'
              : players === 1
                ? '1 jogador'
                : `${players} jogadores`}
          </li>
          {header.isUnique && (
            <li className={handles.csBadge}>
              {meta.takenBy
                ? `Classe única · ${meta.takenBy.name}`
                : 'Classe única, sem dono'}
            </li>
          )}
        </ul>
      )}
      {!header.selectable && (
        <p className={shared.csPend}>
          Esta classe está {header.unavailableReason ?? 'fechada'} e não aceita
          fichas novas.
        </p>
      )}

      {shortcuts.length > 0 && (
        <div className={handles.csGo}>
          <h2>O que você quer saber?</h2>
          <nav aria-label="Atalhos para os capítulos">
            {shortcuts.map((c) => (
              <a
                key={c.id}
                href={`#${c.id}`}
                className={handles.csGoCard}
                onClick={(event) => {
                  event.preventDefault();
                  go(c.id);
                }}
              >
                <span
                  className={`${handles.csGoFig}${
                    c.id === 'niveis'
                      ? ` ${applyModifiers(handles.csGoFig, 'levels')}`
                      : ''
                  }`}
                  aria-hidden="true"
                >
                  {figure(c.id)}
                </span>
                <b className={handles.csGoName}>{c.label}</b>
                <ChevronRightIcon className={handles.csGoArrow} />
                <small>{c.question}</small>
              </a>
            ))}
          </nav>
        </div>
      )}

      <div
        className={`${handles.csCover}${
          view.edition === 1
            ? ` ${applyModifiers(handles.csCover, 'portrait')}`
            : ''
        }${
          header.image || edit
            ? ''
            : ` ${applyModifiers(handles.csCover, 'plain')}`
        }`}
      >
        {(header.image || edit || view.stances.length > 0) && (
          <div className={handles.csCoverArt}>
            {header.image && (
              <Image
                className={handles.csCoverImage}
                src={header.image.url}
                alt={header.image.alt}
                width={1280}
                height={720}
                unoptimized
                priority
              />
            )}
            {edit && (
              <button
                type="button"
                className={handles.csImageBtn}
                onClick={edit.overview}
              >
                {header.image ? <PencilIcon /> : <PlusIcon />}
                {header.image ? 'Trocar imagem' : 'Imagem'}
              </button>
            )}
            {view.stances.length > 0 && (
              <>
                <div className={handles.csStances}>
                  {view.stances.map((s) => (
                    <div key={s.id}>
                      <h3>
                        {s.name}{' '}
                        {pencil(`stance:${s.id}`, ['name', 'summary'], s.name)}
                      </h3>
                      <p>
                        {s.summary}{' '}
                        {stanceUsers(s.name) > 0 && (
                          <button
                            type="button"
                            className={shared.csLink}
                            onClick={() =>
                              screen.showRepertoire({
                                tag: `Postura ${s.name}`,
                              })
                            }
                          >
                            {stanceUsers(s.name)} habilidades pedem esta postura
                          </button>
                        )}
                      </p>
                    </div>
                  ))}
                </div>
                {view.stanceSwitch && (
                  <p className={shared.csNote}>
                    {view.stanceSwitch.text}{' '}
                    {pencil('class', ['stanceSwitch'], 'troca de postura')}
                  </p>
                )}
                {staffNotes.length > 0 && (
                  <p className={shared.csPend}>
                    <b>Pendente:</b> {[...new Set(staffNotes)].join(' ')}
                  </p>
                )}
              </>
            )}
          </div>
        )}

        <div>
          {lead && (
            <p className={shared.csLede}>
              {lead}{' '}
              {pencil(
                'class',
                ['identity', 'presentation'],
                'identidade e apresentação'
              )}
            </p>
          )}
          <dl className={handles.csFacts}>
            {facts.map(([label, value, big, tool], i) => (
              <div key={`${label}-${i}`} className={handles.csFact}>
                <dt>{label}</dt>
                <dd
                  className={
                    [big && handles.csFactBig, tool && handles.csEditable]
                      .filter(Boolean)
                      .join(' ') || undefined
                  }
                >
                  {tool ? <span>{value}</span> : value}
                  {tool}
                </dd>
              </div>
            ))}
          </dl>
          {header.equipment.length > 0 && (
            <details className={shared.csFold}>
              <summary>Equipamento inicial</summary>
              <ul className={handles.csEquip}>
                {header.equipment.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </details>
          )}
          {edit && (
            <button
              type="button"
              className={shared.csBtn}
              onClick={edit.overview}
            >
              Editar ficha da classe
            </button>
          )}
        </div>
      </div>

      {about}

      {(rest.length > 0 || view.sharedRules.length > 0) && (
        <>
          <h2 className={shared.csSub}>Antes de jogar</h2>
          {rest.length > 0 && (
            <details className={shared.csFold}>
              <summary>Apresentação completa</summary>
              {pencil('class', ['presentation'], 'apresentação')}
              {rest.map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </details>
          )}
          {view.sharedRules.length > 0 && (
            <details className={shared.csFold}>
              <summary>Regras que valem para toda a classe</summary>
              {pencil('class', ['rules'], 'regras da classe')}
              <ul className={handles.csRules}>
                {view.sharedRules.map((rule, i) => (
                  <li key={i}>{rule}</li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}

      {meta && (
        <div className={handles.csSource}>
          {meta.unparsed && (
            <p>
              O texto deste tópico não pôde ser estruturado com segurança: só a
              progressão por nível foi importada.
            </p>
          )}
          {!!meta.aliases?.length && (
            <p>Também escrita como {meta.aliases.join(', ')}.</p>
          )}
          {meta.sourceUrl && (
            <p>
              Fonte:{' '}
              <a
                href={meta.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                tópico no fórum
              </a>
              {meta.importedAt &&
                `, importada em ${new Date(meta.importedAt).toLocaleDateString('pt-BR', { timeZone: 'UTC' })}`}
            </p>
          )}
        </div>
      )}
    </>
  );
};

export default Cover;
