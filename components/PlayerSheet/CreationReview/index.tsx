'use client';

import { useEffect, useRef, useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { sheetSounds } from '@/lib/sheetSounds';
import { ATTRIBUTES } from '@/lib/creation';
import { ATTRIBUTE_LABELS } from '@/lib/levelUp';
import { formatModifier } from '@/lib/stats';
import { plainIssue } from '@/lib/hybrid/builder';
import { ClassSigilIcon, CheckIcon, LockIcon } from '../../Icons';
import CopyFichaTag from '../../CopyFichaTag';
import LevelUpButton from '@/components/LevelUpButton';
import LevelUpPill from '../LevelUpPill';
import LevelUpViewHandles from '../LevelUpView/handles';
import SoundButton from '../SoundButton';
import CreationViewHandles from '../CreationView/handles';
import { kitRows, kitViewOf, skipsSpells } from '../CreationView/kit';
import { derive } from '../CreationView/derive';
import { useCreation } from '../CreationContext';
import { useCatalogRequest } from '../CatalogLayerContext';
import MixSummary from './MixSummary';
import { deliveryText } from '@/lib/creationShop';
import '@/styles/components/levelUp.scss';
import '@/styles/components/creation.scss';

const STEPS = [
  ['identidade', 'Identidade'],
  ['raca', 'Raça'],
  ['classe', 'Classe'],
  ['atributos', 'Atributos'],
  ['nivel1', 'Nível 1'],
  ['pericias', 'Perícias'],
  ['magias', 'Magias'],
  ['equipamento', 'Equipamento'],
  ['historia', 'História'],
] as const;

const when = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    dateStyle: 'short',
    timeStyle: 'short',
  });

/**
 * A revisão da staff, em três colunas: o checklist conferido pelo servidor, a
 * ficha inteira (os vazios em itálico) e o histórico com as rolagens
 * auditáveis. "Aprovar" trava a ficha; "Devolver" pede observações.
 */
const CreationReview = () => {
  const lu = useCssHandles(LevelUpViewHandles);
  const handles = useCssHandles(CreationViewHandles);
  const creation = useCreation();
  const catalog = useCatalogRequest();
  const { data, player, close, busy } = creation;
  const [returning, setReturning] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [notes, setNotes] = useState('');
  const [flags, setFlags] = useState<string[]>([]);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    rootRef.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      // Closing would not stop what was already sent.
      if (event.key === 'Escape' && !event.defaultPrevented && !busy) {
        event.preventDefault();
        close();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [close, busy]);

  if (!data || !player) return null;
  const d = derive(data, player);
  const required = data.issues.filter((i) => i.kind === 'required');
  const soft = data.issues.filter((i) => i.kind === 'recommended');
  const gilRolls = data.rolls.filter((r) => r.kind === 'gil');
  const gil = gilRolls.find((r) => r.classSlug === d.klass?.slug);
  const attr = data.rolls.find((r) => r.kind === 'attributes');
  const kit = kitViewOf(d.klass);
  const { origin } = data;
  const sheet = player as { sex?: string; kingdom?: string };
  const sexName = (sex?: string | null) =>
    sex === 'F' ? 'Feminino' : sex === 'M' ? 'Masculino' : '';
  const evolutionName =
    origin.decision?.evolution?.name ?? origin.offer?.evolution.name ?? '';
  const evolutionText = origin.pending
    ? `${evolutionName} (aguardando resposta)`
    : origin.decision?.status === 'accepted'
      ? `${evolutionName} (${
          origin.decision.by === 'staff' ? 'concedida pela staff' : 'aceita'
        })`
      : origin.decision && evolutionName
        ? `${evolutionName} (recusada)`
        : 'Nenhuma';
  const originFields: [string, string][] =
    origin.required || origin.city || origin.decision
      ? [
          ['Sexo', sexName(sheet.sex)],
          [
            'Origem',
            origin.city
              ? `${origin.city.name}${
                  origin.city.by === 'choice' ? ' (escolhida, sem rolagem)' : ''
                }`
              : origin.cleared
                ? 'Removida pela staff'
                : '',
          ],
          ['Evolução', evolutionText],
          ['Reino', sheet.kingdom ?? ''],
        ]
      : [];
  const steps = (
    origin.required
      ? [STEPS[0], ['origem', 'Origem'] as const, ...STEPS.slice(1)]
      : [...STEPS]
  ).filter(([id]) => id !== 'magias' || !skipsSpells(data.context.klass));

  const spells = (player.playerSpellcasting?.spellLevels ?? []).flatMap((l) =>
    (l.spells ?? []).map(
      (s) => `${s.name} (${l.level === 0 ? 'truque' : `${l.level}º`})`
    )
  );
  const skills = (
    (player.proficiencies?.skills ?? []) as {
      name: string;
      proficient?: boolean;
    }[]
  )
    .filter((s) => s.proficient)
    .map((s) => s.name);
  const hybrid = data.context.hybrid;
  const reviews = (hybrid?.issues ?? []).filter((i) => i.level === 'review');
  const narratorItems = reviews.length;
  const canAdjust =
    creation.isStaff &&
    (creation.status === 'submitted' || creation.status === 'returned');
  // Deciding is an adjustment: the grants part over the sheet, then
  // "Salvar e aprovar".
  const decide = () => {
    creation.startAdjust();
    catalog.open({ kind: 'race', focus: 'mixed', part: 'concessoes' });
  };
  const fields: [string, string][] = [
    ['Nome', String(player.name ?? '')],
    ['Epíteto', String(player.subtitle ?? '')],
    ...originFields,
    ['Raça', String(player.race ?? '')],
    ['Classe', String(player.class ?? '')],
    ...(kit
      ? kitRows(kit, data.creation.kit)
          .filter((r) => r.step !== 'equipamento')
          .map((r): [string, string] => [r.label, r.value])
      : []),
    [
      'Atributos',
      d.placed
        ? ATTRIBUTES.map(
            (k) =>
              `${ATTRIBUTE_LABELS[k][0]} ${d.totals[k].total} (${formatModifier(d.totals[k].mod)})`
          ).join(' · ')
        : '',
    ],
    ['Vida', d.hp !== null ? String(d.hp) : ''],
    [
      'Deslocamento',
      d.speed.walk !== undefined
        ? [
            `${d.speed.walk} m`,
            d.speed.fly !== undefined && `voo ${d.speed.fly} m`,
            d.speed.swim !== undefined && `natação ${d.speed.swim} m`,
            d.speed.climb !== undefined && `escalada ${d.speed.climb} m`,
            d.speed.burrow !== undefined && `escavação ${d.speed.burrow} m`,
          ]
            .filter(Boolean)
            .join(' · ')
        : '',
    ],
    [
      'Características escolhidas',
      (data.creation.featureChoices ?? []).join(', '),
    ],
    // Escolhas do nível 1 que não são "uma OU outra": uma linha por escolha,
    // com o rótulo da característica ou o nome da origem da concessão.
    ...(d.klass?.featurePicks ?? []).map((item): [string, string] => [
      item.label,
      (data.creation.featurePicks ?? []).find((p) => p.feature === item.feature)
        ?.value ?? '',
    ]),
    ...(d.klass?.grantPicks ?? []).map((grant): [string, string] => [
      grant.origin,
      (data.creation.grantPicks ?? [])
        .filter((p) => p.grant === grant.id)
        .map((p) => p.name)
        .join(', '),
    ]),
    ['Perícias', skills.join(', ')],
    ['Idiomas', ((player.languages ?? []) as string[]).join(', ')],
    ...(skipsSpells(d.klass)
      ? []
      : [['Magias', spells.join(', ')] as [string, string]]),
    ...(kit
      ? kitRows(kit, data.creation.kit)
          .filter((r) => r.step === 'equipamento')
          .map((r): [string, string] => [r.label, r.value])
      : []),
    ['Equipamento', String(player.equipment?.backpack ?? '')],
    ['Compras na loja', deliveryText(data.creation.shop?.granted)],
    ['Gil', gil || kit ? String(player.equipment?.gil ?? '') : ''],
    ['Aparência', String(player.appearance ?? '')],
    ['História', String(player.backstory ?? '')],
    ['Narração', String(player.narrationStyle ?? '')],
    ['Retrato', player.image ? 'Enviado' : ''],
  ];

  return (
    <div
      ref={rootRef}
      tabIndex={-1}
      className={lu.luView}
      role="dialog"
      aria-label="Revisão da ficha"
    >
      <div className={lu.luViewTop}>
        <ClassSigilIcon className={lu.luViewEmblem} />
        <div className={lu.luViewHead}>
          <small>{player.ownerUsername}</small>
          <h2>
            Revisão <span>{String(player.name ?? 'sem nome')}</span>
            <LevelUpPill tone={creation.status === 'approved' ? 'ok' : 'gold'}>
              {creation.status === 'submitted'
                ? 'aguardando aprovação'
                : creation.status === 'returned'
                  ? 'devolvida'
                  : creation.status === 'approved'
                    ? 'aprovada'
                    : 'em criação'}
            </LevelUpPill>
          </h2>
        </div>
        <div className={lu.luViewTopRight}>
          <CopyFichaTag playerId={String(player._id)} />
          <SoundButton place="down" />
          <LevelUpButton variant="ghost" onClick={close}>
            Sair
          </LevelUpButton>
        </div>
      </div>
      <div className={handles.crReview} inert={confirm || undefined}>
        <section className={handles.crReviewCol} aria-label="Checklist">
          <h3>Checklist</h3>
          <ul className={handles.crIssues}>
            {required.length === 0 && (
              <li className={handles.crIssue} data-kind="ok">
                <CheckIcon width={12} height={12} /> Obrigatório completo
              </li>
            )}
            {required.map((i, n) => (
              <li
                key={`r${n}`}
                className={handles.crIssue}
                data-kind="required"
              >
                {i.message}
              </li>
            ))}
            {canAdjust &&
              reviews.map((i) => (
                <li
                  key={i.message}
                  className={handles.crIssue}
                  data-kind="review"
                >
                  <span>{plainIssue(i.message)}</span>
                  <LevelUpButton
                    disabled={required.length > 0}
                    onClick={decide}
                  >
                    Decidir
                  </LevelUpButton>
                </li>
              ))}
            {soft.map((i, n) => (
              <li
                key={`s${n}`}
                className={handles.crIssue}
                data-kind="recommended"
              >
                {i.message}
              </li>
            ))}
          </ul>
        </section>
        <section className={handles.crReviewCol} aria-label="A ficha">
          <h3>A ficha</h3>
          <dl className={handles.crFieldList}>
            {fields.map(([label, value]) => (
              <div key={label} className={handles.crFieldItem}>
                <dt>{label}</dt>
                {label === 'Raça' && hybrid ? (
                  <dd>
                    <MixSummary
                      hybrid={hybrid}
                      parents={data.context.parents}
                      player={player}
                    />
                  </dd>
                ) : (
                  <dd data-empty={!value || undefined}>{value || 'vazio'}</dd>
                )}
              </div>
            ))}
          </dl>
        </section>
        <section className={handles.crReviewCol} aria-label="Histórico">
          <h3>Histórico</h3>
          <ul className={handles.crHistory}>
            {origin.roll && (
              <li>
                <LockIcon width={11} height={11} /> <b>Origem rolada</b>{' '}
                {when(origin.roll.at)} por {origin.roll.byUsername}
                <small>
                  1d10 → {origin.roll.face} · {origin.roll.city.name} · sexo{' '}
                  {sexName(origin.roll.sex)} · {origin.roll.rollId}
                </small>
              </li>
            )}
            {origin.decision && evolutionName && (
              <li>
                <LockIcon width={11} height={11} />{' '}
                <b>
                  Evolução {evolutionName}{' '}
                  {origin.decision.status === 'refused'
                    ? 'recusada'
                    : origin.decision.by === 'staff'
                      ? 'concedida'
                      : 'aceita'}
                </b>
                <small>
                  {origin.decision.by === 'staff'
                    ? 'definida pela staff'
                    : `oferta da origem · ${origin.roll?.rollId ?? ''}`}
                </small>
              </li>
            )}
            {attr && (
              <li>
                <LockIcon width={11} height={11} /> <b>Atributos rolados</b>{' '}
                {when(attr.at)} por {attr.byUsername}
                <small>
                  {attr.sets.map((s) => `[${s.join(' ')}]`).join(' ')} →{' '}
                  {attr.sums.join(', ')} · {attr.rollId}
                </small>
              </li>
            )}
            {gilRolls.map((g) => (
              <li key={g.rollId}>
                <LockIcon width={11} height={11} /> <b>Gil rolado</b>{' '}
                {g.classSlug === d.klass?.slug
                  ? '(classe atual)'
                  : '(outra classe)'}{' '}
                {when(g.at)} por {g.byUsername}
                <small>
                  {g.classSlug} · {g.formula}: [{g.sets[0]?.join(' ')}] →{' '}
                  {g.sums[0]} · {g.rollId}
                </small>
              </li>
            ))}
            {[...data.review].reverse().map((r, i) => (
              <li key={i}>
                <b>
                  {r.kind === 'submit'
                    ? 'Enviada'
                    : r.kind === 'approve'
                      ? 'Aprovada'
                      : 'Devolvida'}
                </b>{' '}
                {when(r.at)} por {r.by}
                {r.notes && <small>{r.notes}</small>}
                {r.steps && r.steps.length > 0 && (
                  <small>Passos marcados: {r.steps.join(', ')}</small>
                )}
              </li>
            ))}
            {!attr &&
              !origin.roll &&
              !origin.decision &&
              gilRolls.length === 0 &&
              data.review.length === 0 && <li>Nada registrado ainda.</li>}
          </ul>
        </section>
      </div>
      <div className={lu.luFoot}>
        <div className={lu.luFootProg}>
          <span>
            {required.length === 0
              ? narratorItems > 0
                ? `Pronta para aprovar. ${
                    narratorItems === 1
                      ? '1 item espera o narrador e não impede'
                      : `${narratorItems} itens esperam o narrador e não impedem`
                  } a aprovação.`
                : 'Pronta para aprovar'
              : `${required.length} pendência(s) obrigatória(s)`}
          </span>
        </div>
        {creation.isStaff && creation.status !== 'approved' ? (
          <div className={lu.luFootActs}>
            <LevelUpButton onClick={() => setReturning(true)}>
              Devolver com observações
            </LevelUpButton>
            {(creation.status === 'submitted' ||
              creation.status === 'returned') && (
              <LevelUpButton
                disabled={required.length > 0}
                onClick={creation.startAdjust}
              >
                Aprovar com ajustes
              </LevelUpButton>
            )}
            <LevelUpButton
              variant="primary"
              size="lg"
              disabled={required.length > 0}
              onClick={() => {
                setConfirm(true);
                sheetSounds.play('paperSlide');
              }}
            >
              Aprovar ficha
            </LevelUpButton>
          </div>
        ) : null}
      </div>
      {returning && (
        <div className={lu.luVeil}>
          <div
            className={lu.luSealDlg}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="cr-return-title"
          >
            <h3 id="cr-return-title">Devolver com observações</h3>
            <label className={handles.crField}>
              <span>Observações para a dona da ficha *</span>
              <textarea
                className={handles.crTextarea}
                rows={5}
                value={notes}
                maxLength={4000}
                onChange={(e) => setNotes(e.target.value)}
              />
            </label>
            <fieldset className={handles.crStepFlags}>
              <legend>Passos a corrigir (opcional)</legend>
              {steps.map(([id, label]) => (
                <label key={id}>
                  <input
                    type="checkbox"
                    checked={flags.includes(id)}
                    onChange={(e) =>
                      setFlags((prev) =>
                        e.target.checked
                          ? [...prev, id]
                          : prev.filter((f) => f !== id)
                      )
                    }
                  />
                  {label}
                </label>
              ))}
            </fieldset>
            {creation.error && (
              <p role="alert" className={lu.luError}>
                {creation.error}
              </p>
            )}
            <div className={lu.luDialogActs}>
              <LevelUpButton
                disabled={busy}
                onClick={() => setReturning(false)}
              >
                Cancelar
              </LevelUpButton>
              <LevelUpButton
                variant="danger"
                disabled={!notes.trim()}
                busy={busy}
                onClick={() => void creation.returnSheet(notes.trim(), flags)}
              >
                {busy ? 'Devolvendo…' : 'Devolver'}
              </LevelUpButton>
            </div>
          </div>
        </div>
      )}
      {confirm && (
        <div className={lu.luVeil}>
          <div
            className={lu.luSealDlg}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="cr-approve-title"
          >
            <h3 id="cr-approve-title">Aprovar a ficha?</h3>
            <ul className={lu.luWarnList}>
              <li>
                <b>A ficha trava.</b> A dona só poderá subir de nível; só um
                admin altera o resto.
              </li>
            </ul>
            {creation.error && (
              <p role="alert" className={lu.luError}>
                {creation.error}
              </p>
            )}
            <div className={lu.luDialogActs}>
              <LevelUpButton disabled={busy} onClick={() => setConfirm(false)}>
                Voltar
              </LevelUpButton>
              <LevelUpButton
                variant="primary"
                size="lg"
                busy={busy}
                onClick={() => void creation.approve()}
              >
                {busy ? 'Aprovando…' : 'Aprovar'}
              </LevelUpButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default CreationReview;
