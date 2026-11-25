'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { formatModifier } from '@/lib/stats';
import { catalogItemNoun } from '@/lib/catalogPicks';
import { ATTRIBUTE_LABELS } from '@/lib/levelUp';
import type { ILevelPlan } from '@/lib/levelUp';
import LevelUpViewHandles from '../handles';
import type { IStepProps } from '../types';
import {
  catalogPickedCount,
  conModOf,
  hpGainFor,
  stepDone,
  stepsOf,
  type StepId,
} from '../useLevelDraft';

interface IProps extends IStepProps {
  onGo: (id: StepId) => void;
}

/** O resumo do nível, com link para cada passo que ainda falta. */
const ReviewStep = ({ plan, draft, onGo }: IProps) => {
  const handles = useCssHandles(LevelUpViewHandles);
  const steps = stepsOf(plan, draft);
  const required = steps.filter((s) => s.required);
  const missing = required.filter((s) => !stepDone(plan, draft, s.id));
  const gain = hpGainFor(plan, draft);
  const talentName = (key: string | null) =>
    plan.talentOptions.find((t) => t.key === key)?.name ?? '';

  const row = (
    key: string,
    value: React.ReactNode,
    step?: StepId,
    ok = true,
    id: string = key
  ) => (
    <div
      key={id}
      className={`${handles.luReviewRow}${ok ? '' : ` ${handles.luReviewRow}--miss`}`}
    >
      <span data-k>{key}</span>
      <span data-v>{value}</span>
      {step ? (
        <button type="button" onClick={() => onGo(step)}>
          {ok ? 'alterar' : 'resolver'}
        </button>
      ) : (
        <span />
      )}
    </div>
  );

  // Lista com vaga "item ou talento": uma linha por escolha (o tipo no small)
  // e uma linha "resolver" por vaga ainda vazia.
  const catalogRows = (
    id: StepId,
    title: string,
    slug: string,
    cat: ILevelPlan['catalogPicks'][number]
  ) => {
    const noun = catalogItemNoun(cat.name).split(' ')[0];
    const itemKind = noun.charAt(0).toUpperCase() + noun.slice(1);
    const talentNoun =
      cat.orTalent === 'class'
        ? `talento de ${plan.className.toLowerCase()}`
        : 'talento';
    const rows = [
      ...(draft.catalogPicks[slug] ?? []).map((name) => ({
        name,
        kind: itemKind,
      })),
      ...(draft.catalogTalents[slug] ?? []).map((key) => ({
        name: talentName(key),
        kind: 'Talento',
      })),
    ].map((r) =>
      row(
        title,
        <>
          {r.name} <small>{r.kind}</small>
        </>,
        id,
        true,
        `cat-${id}-${r.kind}-${r.name}`
      )
    );
    const open = Math.max(0, cat.need - catalogPickedCount(draft, slug));
    for (let i = 0; i < open; i++) {
      rows.push(
        row(
          title,
          `Falta a vaga: ${noun} ou ${talentNoun}`,
          id,
          false,
          `cat-${id}-miss-${i}`
        )
      );
    }
    return rows;
  };

  const points = Object.entries(draft.points)
    .filter(([, v]) => v)
    .map(
      ([k, v]) =>
        `${ATTRIBUTE_LABELS[k as keyof typeof ATTRIBUTE_LABELS][0]} +${v}`
    )
    .join(', ');

  return (
    <div className={`${handles.luContent} ${handles.luContent}--single`}>
      <div className={handles.luPane}>
        <div className={handles.luPaneHead}>
          <h3>Resumo do nível {plan.level}</h3>
          <p>
            {missing.length ? (
              <>
                Faltam <b>{missing.map((s) => s.title).join(', ')}</b>. O botão
                Selar liga quando tudo estiver pronto.
              </>
            ) : (
              'Tudo pronto. Ao selar, o nível é gravado na ficha e as escolhas ficam fixas.'
            )}
          </p>
        </div>
        <div className={handles.luReview}>
          {plan.proficiency.to !== null &&
            row(
              'Proficiência',
              plan.proficiency.from === plan.proficiency.to ||
                plan.proficiency.from === null ? (
                <>
                  +{plan.proficiency.to} <small>sem mudança</small>
                </>
              ) : (
                <>
                  +{plan.proficiency.from} → <b>+{plan.proficiency.to}</b>
                </>
              )
            )}
          {plan.autoFeatures.map((f) =>
            row(
              'Característica',
              <>
                {f.name} <small>automática</small>
              </>,
              undefined,
              true,
              `auto-${f.name}`
            )
          )}
          {plan.featureChoices.length > 0 &&
            row(
              'Característica',
              draft.features.every(Boolean)
                ? draft.features.join(', ')
                : 'Falta escolher a característica',
              'carac',
              stepDone(plan, draft, 'carac')
            )}
          {plan.archetype &&
            row(
              'Arquétipo',
              stepDone(plan, draft, 'arquetipo')
                ? [
                    (() => {
                      const slug =
                        draft.archetypeSlug ?? plan.archetype.currentSlug;
                      return (
                        plan.archetype.archetypes.find((x) => x.slug === slug)
                          ?.name ?? slug
                      );
                    })(),
                    ...draft.archetypeFeatures,
                  ]
                    .filter(Boolean)
                    .join(', ')
                : 'Falta escolher o arquétipo e as habilidades',
              'arquetipo',
              stepDone(plan, draft, 'arquetipo')
            )}
          {steps.some((s) => s.id === 'talento') &&
            row(
              'Talento',
              stepDone(plan, draft, 'talento')
                ? draft.classTalentKeys.map(talentName).join(', ')
                : 'Falta escolher o talento da classe',
              'talento',
              stepDone(plan, draft, 'talento')
            )}
          {steps
            .filter((s) => s.id.startsWith('cat:'))
            .flatMap((s) => {
              const slug = s.id.slice(4);
              const cat = plan.catalogPicks.find((c) => c.slug === slug);
              if (cat?.orTalent) return catalogRows(s.id, s.title, slug, cat);
              return [
                row(
                  s.title,
                  stepDone(plan, draft, s.id)
                    ? [
                        ...(draft.catalogPicks[slug] ?? []),
                        ...(draft.catalogTalents[slug] ?? []).map(talentName),
                      ].join(', ')
                    : `Falta escolher em ${s.title}`,
                  s.id,
                  stepDone(plan, draft, s.id),
                  `cat-${s.id}`
                ),
              ];
            })}
          {steps
            .filter((s) => s.id.startsWith('grant:'))
            .map((s) =>
              row(
                s.title,
                stepDone(plan, draft, s.id)
                  ? (draft.grantPicks[s.id.slice(6)] ?? []).join(', ')
                  : `Falta escolher em ${s.title}`,
                s.id,
                stepDone(plan, draft, s.id),
                `grant-${s.id}`
              )
            )}
          {steps
            .filter((s) => s.id.startsWith('feat:'))
            .map((s) =>
              row(
                s.title,
                stepDone(plan, draft, s.id)
                  ? draft.featurePicks[s.id.slice(5)]
                  : `Falta escolher em ${s.title}`,
                s.id,
                stepDone(plan, draft, s.id),
                `feat-${s.id}`
              )
            )}
          {plan.branch &&
            row(
              'Arquétipo ou talento',
              stepDone(plan, draft, 'ramo')
                ? draft.branchUse === 'archetype'
                  ? `Habilidade: ${draft.branchFeature}`
                  : `Talento: ${talentName(draft.branchTalent)}`
                : 'Falta escolher o ramo e o item',
              'ramo',
              stepDone(plan, draft, 'ramo')
            )}
          {plan.milestone &&
            row(
              'Marco',
              stepDone(plan, draft, 'marco')
                ? draft.milestoneUse === 'attribute'
                  ? points
                  : `Talento: ${talentName(draft.milestoneTalent)}`
                : 'Falta distribuir os pontos ou escolher o talento',
              'marco',
              stepDone(plan, draft, 'marco')
            )}
          {plan.cantrips.need > 0 &&
            row(
              'Truques',
              stepDone(plan, draft, 'truques')
                ? draft.cantripIds
                    .map(
                      (id) =>
                        plan.cantrips.options.find((o) => o.id === id)?.name
                    )
                    .join(', ')
                : `Falta escolher ${plan.cantrips.need - draft.cantripIds.length}`,
              'truques',
              stepDone(plan, draft, 'truques')
            )}
          {plan.spells.adds.length > 0 &&
            row(
              'Magias',
              plan.spells.need === 0
                ? 'Nada novo para preparar'
                : draft.spellIds.length >= plan.spells.need
                  ? draft.spellIds
                      .map(
                        (id) =>
                          plan.spells.options.find((o) => o.id === id)?.name
                      )
                      .join(', ')
                  : `Falta preparar ${plan.spells.need - draft.spellIds.length}`,
              'magias',
              stepDone(plan, draft, 'magias')
            )}
          {row(
            'Vida',
            gain !== null ? (
              <>
                {plan.hp.current} → <b>{plan.hp.current + gain}</b>{' '}
                <small>
                  (
                  {plan.hp.mode === 'manual'
                    ? 'informada'
                    : draft.hpMode === 'roll'
                      ? `d${plan.hp.die} rolado: ${plan.hp.roll?.result}`
                      : `fixo ${plan.hp.fixed}`}
                  {plan.hp.mode === 'dice'
                    ? `, CON ${formatModifier(conModOf(plan, draft))}`
                    : ''}
                  )
                </small>
              </>
            ) : (
              'Falta escolher entre valor fixo e rolagem'
            ),
            'vida',
            gain !== null
          )}
        </div>
      </div>
    </div>
  );
};

export default ReviewStep;
