'use client';

import { useState } from 'react';
import type { IEvolution, ISubrace } from '@/db/races/race.d';
import { evolutionKey } from '@/lib/hybrid/matrix';
import { isRacialAptitudeTrait } from '@/lib/raceView';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { ChevronDownIcon, ChevronUpIcon, PencilIcon } from '../../Icons';
import RaceArt from '../../RaceArt';
import RaceBadge from '../../RaceBadge';
import RaceButton from '../../RaceButton';
import RaceIconButton from '../../RaceIconButton';
import RaceTags from '../../RaceTags';
import Abilities from '../Abilities';
import Compare from '../Compare';
import Prose from '../Prose';
import { LORE_FIELDS } from '../fields';
import SubracePanelHandles from '../SubracePanel/handles';
import type { IRaceActions, IRaceView } from '../types';

interface IProps {
  race: IRaceView;
  sub: ISubrace | IEvolution;
  /** Evolução racial: sem arte repetida e fora da criação. */
  evolution?: boolean;
  onSelect?: (slug: string) => void;
  actions: IRaceActions;
}

const fold = (text: string) =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** O painel de uma sub-raça ou evolução da raça 2.0. */
const RacePanel = ({ race, sub, evolution, onSelect, actions }: IProps) => {
  const handles = useCssHandles(SubracePanelHandles);
  const [onlyOwn, setOnlyOwn] = useState(false);
  const canEdit = actions.canEdit;

  const subs = evolution ? (race.evolutions ?? []) : race.subraces;
  const index = subs.findIndex((s) => s.slug === sub.slug);
  const prev = evolution ? undefined : subs[index - 1];
  const next = evolution ? undefined : subs[index + 1];
  const move = evolution ? actions.moveEvo : actions.moveSub;
  const headArt = evolution ? undefined : (sub.image ?? race.images[0]);
  const borrowed = !evolution && !sub.image;

  // As habilidades da raça que valem aqui: as não substituídas, sem o pacote
  // de aptidões (que é um bloco fechado da sub-raça).
  const replaced = sub.traits
    .filter((t) => t.meta?.replaces)
    .map((t) => ({ old: t.meta?.replaces as string, by: t.name }));
  const gone = new Set(replaced.map((r) => fold(r.old)));
  const kept = race.traits.filter(
    (t) =>
      !gone.has(fold(t.name)) &&
      !isRacialAptitudeTrait(t) &&
      !(t.table && /^sub-?ra[cç]a/i.test(t.table.head[0] ?? ''))
  );
  const notPassed = evolution ? [] : (race.baseOnlyTraits ?? []);
  const lore = LORE_FIELDS.filter(({ name }) => sub[name]);

  const goPrevNext = (slug: string) => {
    onSelect?.(slug);
    document.getElementById('sub-racas')?.scrollIntoView({ block: 'start' });
  };

  return (
    <article
      id={evolution ? 'race-evopanel' : 'race-subpanel'}
      className={handles.racePanel}
      role="tabpanel"
      aria-labelledby={`${evolution ? 'race-door' : 'race-tab'}-${sub.slug}`}
      tabIndex={-1}
    >
      <header
        className={`${handles.racePanelHead}${
          headArt ? '' : ` ${applyModifiers(handles.racePanelHead, 'noart')}`
        }`}
      >
        {headArt && (
          <div className={handles.racePanelArt}>
            <RaceArt
              key={headArt.url}
              image={headArt}
              label={sub.name}
              crest={sub.crest || race.crest}
              alt={sub.image ? `Arte de ${sub.name}` : undefined}
              borrowed={borrowed}
              plate={!borrowed}
            />
          </div>
        )}
        {canEdit && (
          <div className={handles.racePanelTools}>
            <RaceIconButton
              small
              onArt
              off={index === 0}
              label={`Subir ${sub.name}`}
              icon={<ChevronUpIcon />}
              onClick={() => move(-1)}
            />
            <RaceIconButton
              small
              onArt
              off={index === subs.length - 1}
              label={`Descer ${sub.name}`}
              icon={<ChevronDownIcon />}
              onClick={() => move(1)}
            />
            <RaceButton
              small
              icon={<PencilIcon />}
              onClick={
                evolution ? actions.editEvoIdentity : actions.editSubIdentity
              }
            >
              {evolution ? 'Nome, origem e arte' : 'Nome, grupo e arte'}
            </RaceButton>
          </div>
        )}
        <div>
          <div className={handles.racePanelKicker}>
            <span>
              {evolution
                ? `Evolução racial de ${race.name}${
                    (sub as IEvolution).origin
                      ? ` · Raça original: ${(sub as IEvolution).origin}`
                      : ''
                  }`
                : `Sub-raça ${index + 1} de ${subs.length} · ${race.name}`}
            </span>
            {!evolution && sub.group && <span>{sub.group}</span>}
          </div>
          <h3>{sub.name}</h3>
          {sub.epithet && (
            <p className={handles.racePanelEpithet}>{sub.epithet}</p>
          )}
          {sub.aka && (
            <p className={handles.racePanelAka}>
              Nome histórico: <b>{sub.aka}</b>
            </p>
          )}
          <div className={handles.racePanelTags}>
            <RaceTags profile={sub} outOfCreation={evolution} />
          </div>
        </div>
      </header>

      <div className={handles.racePanelBody}>
        <section
          className={handles.racePanelSec}
          aria-label="Informações específicas"
        >
          <h4>
            Informações específicas
            <span className={handles.racePanelSecTools}>
              {canEdit && (
                <RaceIconButton
                  small
                  label={`Editar traços de ${sub.name}`}
                  icon={<PencilIcon />}
                  onClick={
                    evolution ? actions.editEvoInfo : actions.editSubInfo
                  }
                />
              )}
              <label className={handles.racePanelOnly}>
                <input
                  type="checkbox"
                  checked={onlyOwn}
                  onChange={(e) => setOnlyOwn(e.target.checked)}
                />{' '}
                Só o que muda
              </label>
            </span>
          </h4>
          <Compare
            race={race}
            sub={sub}
            evolution={evolution}
            onlyChanges={onlyOwn}
          />
        </section>

        <section
          className={handles.racePanelSec}
          aria-label={
            evolution
              ? 'Características evolutivas'
              : 'Características exclusivas'
          }
        >
          <h4>
            {evolution
              ? 'Características evolutivas'
              : 'Características exclusivas'}
            <span className={handles.racePanelLegend}>
              <RaceBadge kind="excl">
                {evolution ? 'Da evolução' : 'Desta sub-raça'}
              </RaceBadge>
            </span>
          </h4>
          {sub.traits.length > 0 || canEdit ? (
            <Abilities
              traits={sub.traits}
              scope={evolution ? 'evo' : 'sub'}
              subrace={evolution ? evolutionKey(sub.slug) : sub.slug}
              actions={actions}
            />
          ) : (
            <p className={handles.racePanelEmpty}>
              Nenhuma habilidade própria.
            </p>
          )}
          {(kept.length > 0 || replaced.length > 0 || notPassed.length > 0) && (
            <div className={handles.racePanelStrip}>
              <span>
                {evolution
                  ? `Da raça de origem · ${race.name}`
                  : `Herdadas de ${race.name}`}
              </span>
              <div>
                {kept.map((t) => (
                  <a key={t.name} href="#habilidades">
                    {t.name}
                  </a>
                ))}
              </div>
              {replaced.length > 0 && (
                <p>
                  Substituídas:{' '}
                  {replaced.map((r, i) => (
                    <span key={r.old}>
                      {i > 0 && '; '}
                      <s>{r.old}</s> por {r.by}
                    </span>
                  ))}
                  .
                </p>
              )}
              {notPassed.length > 0 && (
                <p>
                  Não recebe as habilidades só da raça base:{' '}
                  {notPassed.map((t, i) => (
                    <span key={t.name}>
                      {i > 0 && ', '}
                      <s>{t.name}</s>
                    </span>
                  ))}
                  .
                </p>
              )}
            </div>
          )}
        </section>

        {(lore.length > 0 || canEdit) && (
          <section
            className={`${handles.racePanelSec} ${handles.racePanelLore}`}
            aria-label="Apresentação"
          >
            <h4>
              Apresentação
              {canEdit && (
                <RaceIconButton
                  small
                  label={`Editar texto de ${sub.name}`}
                  icon={<PencilIcon />}
                  onClick={
                    evolution ? actions.editEvoLore : actions.editSubLore
                  }
                />
              )}
            </h4>
            {lore.length > 0 ? (
              lore.map(({ name, label }, i) => (
                <div key={name}>
                  {i > 0 && <h5>{label}</h5>}
                  <Prose text={sub[name] ?? ''} />
                </div>
              ))
            ) : (
              <p className={handles.racePanelEmpty}>Sem texto próprio.</p>
            )}
          </section>
        )}
      </div>

      {!evolution && (
        <footer className={handles.racePanelFoot}>
          <RaceButton
            disabled={!prev}
            onClick={() => prev && goPrevNext(prev.slug)}
          >
            ← {prev ? prev.name : 'Anterior'}
          </RaceButton>
          <RaceButton
            disabled={!next}
            onClick={() => next && goPrevNext(next.slug)}
          >
            {next ? next.name : 'Próxima'} →
          </RaceButton>
        </footer>
      )}
    </article>
  );
};

export default RacePanel;
