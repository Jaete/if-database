'use client';

import { useRef } from 'react';
import Image from 'next/image';
import { PROFILE_AXES } from '@/lib/classView/screen';
import { thumbImageUrl } from '@/lib/imageUrl';
import type { IClassViewArchetype } from '@/lib/classView/types';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import type { IScreen } from '../useClassScreen';
import { ArrowLeftIcon } from '../../Icons';
import ClassDescription from '../../ClassDescription';
import ProfileBar from '../../ProfileBar';
import Segmented from '../../Segmented';
import ToggleChip from '../../ToggleChip';
import ToggleSwitch from '../../ToggleSwitch';
import ChoiceTag from '../../ChoiceTag';
import PowerRows from '../PowerRows';
import EditTools from '../EditTools';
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

/** Showcase (list and stage) or side by side comparison. */
const Archetypes = ({ screen }: IProps) => {
  const handles = useCssHandles(ArchetypesHandles);
  const shared = useCssHandles(ScreenHandles);
  const { view, items, edit, choice, axes, sort } = screen;
  const phone = useMediaQuery('(max-width: 640px)');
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

  const hoverTimer = useRef<number | undefined>(undefined);
  const endHover = () => window.clearTimeout(hoverTimer.current);
  const startHover = (src?: string) => {
    endHover();
    hoverTimer.current = window.setTimeout(() => preloadArt(src), HOVER_MS);
  };

  const position = (a: IClassViewArchetype) => all.indexOf(a);
  const open = (id: string) => screen.go(`arq-${id}`);
  const codex = (view.orders.length > 0 || view.domains.length > 0) &&
    screen.onOpenOrders && (
      <button
        type="button"
        className={handles.csCodex}
        onClick={screen.onOpenOrders}
      >
        <b>Ordens &amp; Domínios</b>
        <small>
          {view.orders.length} ordens deíficas, {view.domains.length} domínios
        </small>
      </button>
    );

  const head = (
    <div className={shared.csHead}>
      <div>
        <h2>Arquétipos</h2>
        <p>
          {view.archetypeLevel
            ? `Escolha a partir do nível ${view.archetypeLevel}.`
            : 'Os caminhos da classe.'}
          {rated && ' As barras descrevem o estilo de jogo, não dão bônus.'}
        </p>
      </div>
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
    </div>
  );

  if (!all.length) {
    return (
      <>
        {head}
        {codex}
        <p className={shared.csEmpty}>Nenhum arquétipo ainda.</p>
        {edit?.addArchetype && (
          <EditTools add="Arquétipo" onAdd={edit.addArchetype} />
        )}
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
        <table className={handles.csCompare}>
          <thead>
            <tr>
              <th>Arquétipo</th>
              {PROFILE_AXES.map(([key, label, short], i) => (
                <th key={key} aria-sort={sort === i ? 'descending' : undefined}>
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
      </>
    );
  }

  const roster = (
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
                {a.roles.length > 0 && <small>{a.roles.join(', ')}</small>}
                {a.requires.length > 0 && <small>Tem requisito</small>}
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
  );

  const renderStage = (a: IClassViewArchetype) => {
    const at = position(a);
    const abilities = items.filter((i) => i.scope === `a.${a.id}`);
    const exclusive = items.filter((i) => i.scope === `x.${a.id}`);
    const chosen =
      choice &&
      (choice.draftSlug === a.id ||
        (!choice.draftSlug && choice.currentSlug === a.id));
    const pencil = (target: string, fields: string[], name: string) =>
      edit?.fields && (
        <EditTools
          name={name}
          onEdit={() => edit.fields!(target, fields, name)}
        />
      );
    return (
      <>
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
        {a.image && (
          <StageArt
            key={a.image.url}
            src={a.image.url}
            alt={`Arte do arquétipo ${a.name}`}
            next={nextArt}
          />
        )}
        {a.quote && <q className={handles.csStageQuote}>{a.quote}</q>}
        <div className={handles.csStageHead}>
          <h3 className={handles.csStageName}>{a.name}</h3>
          {choice?.currentSlug === a.id && (
            <ChoiceTag kind="current">Atual</ChoiceTag>
          )}
          {choice?.draftSlug === a.id && choice.currentSlug !== a.id && (
            <ChoiceTag kind="chosen">Escolhido</ChoiceTag>
          )}
          {edit && (
            <EditTools
              name={a.name}
              onEdit={() => edit.archetype(at)}
              onRemove={
                edit.removeArchetype && (() => edit.removeArchetype!(at))
              }
            />
          )}
        </div>
        {a.roles.length > 0 && (
          <p className={handles.csStageRoles}>{a.roles.join(', ')}</p>
        )}
        <div className={handles.csStageTwo}>
          <div>
            {a.description.map((text, i) => (
              <ClassDescription key={i} text={text} />
            ))}
            <div className={handles.csStageMeta}>
              {a.requirementText && (
                <span>
                  <b>Requisito:</b> {a.requirementText}
                </span>
              )}
              {a.dc && (
                <span>
                  <b>CD:</b> {a.dc}
                </span>
              )}
              {pencil(
                `archetype:${a.id}`,
                ['requirement', 'dc'],
                `requisito e CD de ${a.name}`
              )}
            </div>
          </div>
          <div>
            {a.profile && (
              <div className={handles.csProfile}>
                {PROFILE_AXES.map(([key, label]) => (
                  <div key={key}>
                    <span aria-hidden="true">{label}</span>
                    <ProfileBar label={label} value={a.profile![key]} />
                  </div>
                ))}
              </div>
            )}
            {a.profileNote && <p className={shared.csNote}>{a.profileNote}</p>}
            {pencil(
              `archetype:${a.id}`,
              ['profile', 'profileNote'],
              `barras de ${a.name}`
            )}
            <div className={handles.csStageActs}>
              {choice ? (
                <button
                  type="button"
                  className={`${shared.csBtn} ${applyModifiers(shared.csBtn, 'primary')}`}
                  disabled={chosen}
                  onClick={() => choice.onPick(a.id)}
                >
                  {chosen ? 'Arquétipo escolhido' : 'Escolher este arquétipo'}
                </button>
              ) : screen.arc === a.id ? (
                screen.manual ? (
                  <button
                    type="button"
                    className={shared.csBtn}
                    onClick={() => screen.setArc('')}
                  >
                    {screen.sheets.length
                      ? 'Tirar da simulação'
                      : `Tirar do meu ${view.header.name}`}
                  </button>
                ) : (
                  <p className={shared.csNote}>
                    Este é o arquétipo da sua ficha.
                  </p>
                )
              ) : (
                <button
                  type="button"
                  className={`${shared.csBtn} ${applyModifiers(shared.csBtn, 'primary')}`}
                  onClick={() => {
                    screen.setArc(a.id);
                    screen.notify(
                      `${a.name} marcado. Níveis e Repertório já mostram as habilidades dele.`
                    );
                  }}
                >
                  {screen.sheets.length
                    ? 'Simular com este arquétipo'
                    : `Usar no meu ${view.header.name}`}
                </button>
              )}
            </div>
          </div>
        </div>

        {a.staff && (a.staff.pending.length > 0 || a.staff.notes?.length) ? (
          <p className={shared.csPend}>
            <b>Pendente:</b>{' '}
            {[...a.staff.pending, ...(a.staff.notes ?? [])].join(' ')}
          </p>
        ) : null}

        {(abilities.length > 0 || edit?.addPower) && (
          <>
            <h4 className={shared.csSub}>Habilidades</h4>
            <PowerRows screen={screen} items={abilities} />
            {edit?.addPower && (
              <EditTools
                add="Habilidade"
                onAdd={() => edit.addPower!(`a.${a.id}`)}
              />
            )}
          </>
        )}
        {a.sharedRules.map((rule, index) => (
          <details key={rule.id} className={shared.csFold}>
            <summary>{rule.name}</summary>
            {edit?.fields && (
              <EditTools
                name={rule.name}
                onEdit={() => edit.power(`s.${a.id}`, index)}
              />
            )}
            <ClassDescription
              text={rule.description}
              tables={rule.tables.map((t) => ({
                headers: t.head,
                rows: t.rows,
              }))}
            />
          </details>
        ))}
        {a.choices.map((c) => (
          <details key={c.id} className={shared.csFold}>
            <summary>{c.name}</summary>
            {pencil(`choice:${c.id}`, ['name', 'options'], c.name)}
            {c.options.length > 0 ? (
              <ul className={handles.csChoices}>
                {c.options.map((o) => (
                  <li key={o.id}>{o.name}</li>
                ))}
              </ul>
            ) : (
              <p className={shared.csNote}>Ainda sem opções cadastradas.</p>
            )}
          </details>
        ))}
        {exclusive.length > 0 && (
          <>
            <h4 className={shared.csSub}>
              Técnicas exclusivas, se você escolher
            </h4>
            <PowerRows screen={screen} items={exclusive} />
          </>
        )}
      </>
    );
  };

  return (
    <>
      {head}
      {codex}
      {!(phone && current) && (rated || gated) && (
        <div className={handles.csAsk}>
          {rated && (
            <>
              <span>O que você procura?</span>
              {PROFILE_AXES.map(([key, label], i) => (
                <ToggleChip
                  key={key}
                  label={label}
                  pressed={axes.includes(i)}
                  onToggle={() => screen.toggleAxis(i)}
                />
              ))}
              {gated && <i className={handles.csAskRule} />}
            </>
          )}
          {gated && (
            <ToggleSwitch
              label="Só sem requisito"
              checked={screen.freeOnly}
              onChange={screen.setFreeOnly}
            />
          )}
        </div>
      )}
      <div
        className={`${handles.csArcs}${
          current ? ` ${applyModifiers(handles.csArcs, 'has')}` : ''
        }`}
      >
        {roster}
        <div className={handles.csStage}>{current && renderStage(current)}</div>
      </div>
      {edit?.addArchetype && (
        <EditTools add="Arquétipo" onAdd={edit.addArchetype} />
      )}
    </>
  );
};

export default Archetypes;
