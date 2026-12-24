'use client';

import { useEffect, useState } from 'react';
import type { ITalentOption } from '@/services/talentCatalog';
import {
  buildKnownTalentNames,
  ownedTalentNames,
  talentLockReasons,
} from '@/lib/talentLock';
import { loadTalentOptions } from '../../catalogs';
import { useCssHandles } from '@/hooks/useCssHandles';
import { sheetSounds } from '@/lib/sheetSounds';
import { FREE_TEXT_MAX } from '@/lib/catalogPicks';
import { formatModifier, modifierOf } from '@/lib/stats';
import LevelUpButton from '@/components/LevelUpButton';
import Spinner from '@/components/Spinner';
import LevelUpChoice from '../../LevelUpChoice';
import LevelUpDetail from '../../LevelUpDetail';
import LevelUpPill from '../../LevelUpPill';
import LevelUpViewHandles from '../../LevelUpView/handles';
import CreationViewHandles from '../handles';
import { useStep } from '../useStep';
import KitLevel1 from '../KitLevel1';
import KitLocked from '../KitLocked';
import { kitViewOf } from '../kit';

/**
 * Nível 1: a vida é automática (o máximo do dado de vida mais o modificador de
 * CON, já com a raça), sem dado nem escolha. O que sobra é escolher entre as
 * características "uma OU outra" do nível.
 */
const Level1Step = () => {
  const lu = useCssHandles(LevelUpViewHandles);
  const handles = useCssHandles(CreationViewHandles);
  const { creation, data, d, player } = useStep();
  const k = d.klass;
  const [hover, setHover] = useState<string | null>(null);
  const [talents, setTalents] = useState<ITalentOption[] | null>(null);
  const [talentsFailed, setTalentsFailed] = useState(false);
  const [talentsAttempt, setTalentsAttempt] = useState(0);
  // Texto livre em digitação, por característica.
  const [free, setFree] = useState<Record<string, string>>({});
  const classId = d.klass?.id;
  const talentTotal = d.grantTotals.talents;
  useEffect(() => {
    if (!classId || talentTotal === 0) return;
    let alive = true;
    loadTalentOptions(classId)
      .then((list) => alive && setTalents(list))
      .catch(() => alive && setTalentsFailed(true));
    return () => {
      alive = false;
    };
  }, [classId, talentTotal, talentsAttempt]);

  if (!k) {
    return (
      <div className={`${lu.luContent} ${lu.luContent}--single`}>
        <div className={lu.luPane}>
          <div className={lu.luNote}>Escolha a classe primeiro.</div>
        </div>
      </div>
    );
  }
  if (k.kit?.locked) return <KitLocked className={k.name} />;
  const kit = kitViewOf(k);
  const con = d.totals.con;
  const picks = data.creation.featureChoices ?? [];
  const options = k.featureChoices.flatMap((g) => g.options);
  // Talento travado por nível ou por outro talento aparece, mas não se escolhe.
  const general = (talents ?? []).filter((t) => t.scope === 'general');
  const known = buildKnownTalentNames(general.map((t) => t.name));
  const racial = general
    .map((t) => ({
      t,
      reasons: talentLockReasons(t, {
        level: 1,
        known,
        owned: ownedTalentNames(
          general.filter(
            (o) => o.key !== t.key && d.grants.talents.includes(o.key)
          ),
          player.grantedTalents ?? []
        ),
      }),
    }))
    .sort(
      (a, b) => Number(a.reasons.length > 0) - Number(b.reasons.length > 0)
    );
  // A class 2.0 reads its features inside the pane: only the talent is left.
  const focus = kit
    ? hover
    : (hover ?? picks.find(Boolean) ?? options[0] ?? k.autoFeatures[0]);

  // Escolhas de característica (Armeiro) e de concessão de talento (Estilo do
  // Atirador): gravadas no mesmo formato do selo da subida, sem o nível.
  const featurePicks = data.creation.featurePicks ?? [];
  const grantPicks = data.creation.grantPicks ?? [];
  const setFeature = (feature: string, value: string) => {
    if (!creation.canEdit) return;
    const rest = featurePicks.filter((p) => p.feature !== feature);
    creation.patch({
      creation: {
        featurePicks: value ? [...rest, { feature, value }] : rest,
      },
    });
  };
  const setGrant = (grant: string, names: string[]) => {
    if (!creation.canEdit) return;
    const rest = grantPicks.filter((p) => p.grant !== grant);
    creation.patch({
      creation: {
        grantPicks: [...rest, ...names.map((name) => ({ grant, name }))],
      },
    });
  };
  // O detalhe ao lado acompanha a opção sob o mouse: `grant:<id>|<nome>` ou
  // `feature:<chave>`.
  const hoverGrant = hover?.startsWith('grant:')
    ? hover.slice('grant:'.length).split('|')
    : null;
  const grantDetail = hoverGrant
    ? (() => {
        const g = k.grantPicks.find((x) => x.id === hoverGrant[0]);
        const o = g?.options.find((x) => x.name === hoverGrant[1]);
        return g && o ? { g, o } : null;
      })()
    : null;
  const featureDetail = hover?.startsWith('feature:')
    ? k.featurePicks.find((p) => p.feature === hover.slice('feature:'.length))
    : undefined;

  return (
    <div
      className={`${lu.luContent}${
        kit && !focus ? ` ${lu.luContent}--single` : ''
      }`}
    >
      <div className={lu.luPane}>
        {kit ? (
          <KitLevel1 view={kit} />
        ) : (
          <>
            <div className={lu.luPaneHead}>
              <h3>Vida e características</h3>
              <p>
                No 1º nível a vida é o <b>máximo do dado</b> mais o modificador
                de CON. Sem rolagem e sem escolha.
              </p>
            </div>
            <div className={lu.luHpReveal}>
              <div>
                <span>Vida máxima</span>
                <div>
                  <s>0</s> →{' '}
                  <b>{d.hp !== null ? d.hp : k.hitDie ? '?' : 'a definir'}</b>
                </div>
              </div>
              <div className={lu.luHpMath}>
                {k.hitDie ? (
                  d.placed ? (
                    <>
                      {k.hitDie} (d{k.hitDie} máximo) +{' '}
                      <b>{modifierOf(con.total)}</b> CON (
                      {formatModifier(con.mod)}) = <b>{d.hp}</b>
                    </>
                  ) : (
                    <>
                      {k.hitDie} (d{k.hitDie} máximo) + CON. Atribua os
                      atributos para ver o total.
                    </>
                  )
                ) : (
                  'Esta classe não tem dado de vida: a staff define a vida na revisão.'
                )}
              </div>
            </div>
            {k.hpAtFirstLevel && (
              <small className={handles.crHint}>
                O tópico da classe diz &ldquo;{k.hpAtFirstLevel}&rdquo;; vale o
                máximo do dado.
              </small>
            )}
            {k.autoFeatures.length > 0 && (
              <div className={lu.luGains}>
                {k.autoFeatures.map((name) => {
                  const text = k.featureText[name] ?? '';
                  return (
                    <button
                      key={name}
                      type="button"
                      className={lu.luGain}
                      aria-pressed={focus === name}
                      onClick={() => {
                        setHover(name);
                        sheetSounds.play('paperSlide');
                      }}
                      onMouseEnter={() => setHover(name)}
                      onFocus={() => setHover(name)}
                    >
                      <span className={lu.luGainGlyph} aria-hidden="true">
                        {name.charAt(0)}
                      </span>
                      <span className={lu.luGainKey}>Característica</span>
                      <span className={lu.luGainValue}>{name}</span>
                      <p>
                        {text
                          ? `${text.slice(0, 110)}${text.length > 110 ? '…' : ''}`
                          : 'O tópico da classe não trouxe o texto desta característica.'}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}
        {k.featureChoices.map((group, gi) => (
          <div key={gi} className={lu.luPane}>
            <div className={lu.luPaneHead}>
              <h3>Escolha uma característica</h3>
              <p>É uma opção ou a outra: destas, fica uma.</p>
            </div>
            <div className={lu.luChoices} role="radiogroup">
              {group.options.map((name) => (
                <LevelUpChoice
                  key={name}
                  name={name}
                  description={k.featureText[name]}
                  selected={picks[gi] === name}
                  onHover={() => setHover(name)}
                  onSelect={() => {
                    if (!creation.canEdit) return;
                    const next = [...picks];
                    next[gi] = name;
                    creation.patch({ creation: { featureChoices: next } });
                    sheetSounds.play('pick');
                  }}
                />
              ))}
            </div>
          </div>
        ))}
        {k.featurePicks.map((item) => {
          const value =
            featurePicks.find((p) => p.feature === item.feature)?.value ?? '';
          // Um valor que não é opção da lista foi escrito à mão: vira o chip.
          const written = value && !item.options.includes(value) ? value : '';
          const text = free[item.feature] ?? '';
          const add = () => {
            if (!text.trim()) return;
            setFeature(item.feature, text.trim());
            setFree({ ...free, [item.feature]: '' });
            sheetSounds.play('pick');
          };
          return (
            <div key={item.feature} className={lu.luPane}>
              <div className={lu.luPaneHead}>
                <h3>{item.label}</h3>
                <p>
                  <b>{item.name}</b>: escolha <b>uma</b>
                  {item.options.length > 0 && item.freeText
                    ? ' opção da lista ou escreva a sua.'
                    : item.options.length > 0
                      ? ' opção da lista.'
                      : '.'}
                </p>
              </div>
              {item.options.length > 0 && (
                <div
                  className={lu.luChoices}
                  role="radiogroup"
                  aria-label={item.label}
                >
                  {item.options.map((o) => (
                    <LevelUpChoice
                      key={o}
                      name={o}
                      selected={value === o}
                      onHover={() => setHover(`feature:${item.feature}`)}
                      onSelect={() => {
                        // Escolher de novo a mesma opção desfaz.
                        setFeature(item.feature, value === o ? '' : o);
                        sheetSounds.play(value === o ? 'unpick' : 'pick');
                      }}
                    />
                  ))}
                </div>
              )}
              {item.freeText && (
                <div className={lu.luFreeRow}>
                  <label className={lu.luFreeLabel}>
                    <span>{item.label}</span>
                    <input
                      className={lu.luFreeInput}
                      value={text}
                      maxLength={FREE_TEXT_MAX}
                      disabled={!creation.canEdit}
                      placeholder="Escreva e tecle Enter"
                      onChange={(e) =>
                        setFree({ ...free, [item.feature]: e.target.value })
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          add();
                        }
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    className={lu.luFreeAdd}
                    disabled={!creation.canEdit || !text.trim()}
                    onClick={add}
                  >
                    Usar este
                  </button>
                  {written && (
                    <span className={lu.luFreeChips}>
                      <button
                        type="button"
                        className={lu.luFreeChip}
                        disabled={!creation.canEdit}
                        onClick={() => setFeature(item.feature, '')}
                        aria-label={`Remover ${written}`}
                      >
                        {written} ×
                      </button>
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })}
        {k.grantPicks.map((grant) => {
          const mine = grantPicks
            .filter((p) => p.grant === grant.id)
            .map((p) => p.name);
          const full = mine.length >= grant.need;
          const flags = [
            grant.ignorePrerequisites === true ? 'ignora pré-requisitos' : '',
            grant.treatAs ? 'tratado como se tivesse (não ocupa vaga)' : '',
            grant.note ?? '',
          ].filter(Boolean);
          return (
            <div key={grant.id} className={lu.luPane}>
              <div className={lu.luPaneHead}>
                <h3>{grant.origin}</h3>
                <p>
                  Escolha{' '}
                  <b>
                    {grant.need} {grant.need === 1 ? 'talento' : 'talentos'}
                  </b>
                  .{flags.length > 0 && ` ${flags.join(' · ')}.`}
                </p>
              </div>
              <div
                className={lu.luChoices}
                role="group"
                aria-label={grant.origin}
              >
                {grant.options.map((o) => {
                  const on = mine.includes(o.name);
                  return (
                    <LevelUpChoice
                      key={o.name}
                      name={o.name}
                      description={
                        o.offCatalog
                          ? 'Este talento ainda não está no catálogo.'
                          : o.description
                      }
                      selected={on}
                      locked={!o.ok || (!on && full)}
                      tags={
                        o.offCatalog ? (
                          <LevelUpPill>fora do catálogo</LevelUpPill>
                        ) : undefined
                      }
                      requirement={o.ok ? undefined : o.missing.join(', ')}
                      onHover={() => setHover(`grant:${grant.id}|${o.name}`)}
                      onSelect={() => {
                        setGrant(
                          grant.id,
                          on
                            ? mine.filter((n) => n !== o.name)
                            : [...mine, o.name]
                        );
                        sheetSounds.play(on ? 'unpick' : 'pick');
                      }}
                    />
                  );
                })}
              </div>
            </div>
          );
        })}
        {talentTotal > 0 && (
          <div className={lu.luPane}>
            <div className={lu.luPaneHead}>
              <h3>Talento racial</h3>
              <p>
                {d.grantEntries
                  .filter((e) => e.kind === 'talents')
                  .map((e) => `+${e.n} · ${e.label ?? 'raça'}`)
                  .join(' · ')}
                . Um talento GERAL permitido no nível 1. Não ocupa vaga de
                marco.
              </p>
            </div>
            <div
              className={lu.luChoices}
              role="group"
              aria-label="Talento racial"
            >
              {racial.map(({ t, reasons }) => {
                const picked = d.grants.talents.includes(t.key);
                return (
                  <LevelUpChoice
                    key={t.key}
                    name={t.name}
                    description={t.description}
                    selected={picked}
                    locked={reasons.length > 0}
                    requirement={reasons.join(', ') || undefined}
                    onHover={() => setHover(`talent:${t.key}`)}
                    onSelect={() => {
                      if (!creation.canEdit) return;
                      const cur = d.grants.talents;
                      const next = picked
                        ? cur.filter((x) => x !== t.key)
                        : cur.length >= talentTotal
                          ? [...cur.slice(1), t.key]
                          : [...cur, t.key];
                      creation.patch({ grants: { talents: next } });
                      sheetSounds.play(picked ? 'unpick' : 'pick');
                    }}
                  />
                );
              })}
              {talents === null && (
                <div className={lu.luNote}>
                  {talentsFailed ? (
                    <>
                      <p role="alert">Não foi possível carregar os talentos.</p>
                      <LevelUpButton
                        onClick={() => {
                          setTalentsFailed(false);
                          setTalentsAttempt((n) => n + 1);
                        }}
                      >
                        Tentar de novo
                      </LevelUpButton>
                    </>
                  ) : (
                    <Spinner>Carregando os talentos…</Spinner>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
      {grantDetail ? (
        <LevelUpDetail
          kind={grantDetail.g.origin}
          title={grantDetail.o.name}
          body={
            grantDetail.o.offCatalog
              ? 'Este talento ainda não está no catálogo.'
              : grantDetail.o.description
          }
          meta={
            grantDetail.o.ok ? undefined : (
              <dl>
                <dt>Situação</dt>
                <dd>Falta: {grantDetail.o.missing.join(', ')}</dd>
              </dl>
            )
          }
        />
      ) : featureDetail ? (
        <LevelUpDetail
          kind={featureDetail.label}
          title={featureDetail.name}
          body={featureDetail.description}
        />
      ) : focus ? (
        <LevelUpDetail
          kind="Característica · nível 1"
          title={
            focus.startsWith('talent:')
              ? (talents?.find((t) => `talent:${t.key}` === focus)?.name ??
                'Talento racial')
              : focus
          }
          body={
            focus.startsWith('talent:')
              ? talents?.find((t) => `talent:${t.key}` === focus)?.description
              : k.featureText[focus]
          }
        />
      ) : null}
    </div>
  );
};

export default Level1Step;
