'use client';

import { useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { sheetSounds } from '@/lib/sheetSounds';
import { listTalentKeys } from '../useLevelDraft';
import LevelUpChoice from '../../LevelUpChoice';
import LevelUpDetail from '../../LevelUpDetail';
import TalentPickList from '../TalentPickList';
import LevelUpViewHandles from '../handles';
import type { IStepProps } from '../types';

/** A vaga "Habilidade de Arquétipo ou Talento": primeiro o ramo, depois o item. */
const BranchStep = ({ plan, draft, patch }: IStepProps) => {
  const handles = useCssHandles(LevelUpViewHandles);
  const [hover, setHover] = useState<string | null>(null);
  const branch = plan.branch;
  if (!branch) return null;
  const { archetype } = branch;
  const mode = draft.branchUse;

  const modes = [
    {
      key: 'archetype',
      title: 'Habilidade de arquétipo',
      sub: archetype.ok
        ? archetype.name
        : (archetype.reason ?? 'Indisponível agora'),
      disabled: !archetype.ok,
    },
    {
      key: 'talent',
      title: 'Um talento',
      sub:
        branch.talentScope === 'class' ? 'Só da classe' : 'Geral ou da classe',
      disabled: false,
    },
  ] as const;

  const head = (
    <>
      <div className={handles.luPaneHead}>
        <h3>Arquétipo ou talento</h3>
        <p>
          &ldquo;{branch.text}&rdquo;. Escolha o ramo e, depois, o item dele.
        </p>
      </div>
      <div
        className={handles.luModeSeg}
        role="radiogroup"
        aria-label="Ramo da vaga"
      >
        {modes.map((m) => (
          <button
            key={m.key}
            type="button"
            role="radio"
            aria-checked={mode === m.key}
            disabled={m.disabled}
            onClick={() => {
              if (mode === m.key) return;
              patch({
                branchUse: m.key,
                branchFeature: null,
                branchTalent: null,
              });
              setHover(null);
              sheetSounds.play('pick');
            }}
          >
            <b>{m.title}</b>
            <small>{m.sub}</small>
          </button>
        ))}
      </div>
    </>
  );

  if (mode === 'talent') {
    const list = plan.talentOptions
      .filter(
        (t) =>
          (branch.talentScope === 'any' || t.scope === 'class') &&
          !draft.classTalentKeys.includes(t.key) &&
          !listTalentKeys(draft).includes(t.key) &&
          !(
            plan.milestone &&
            draft.milestoneUse === 'talent' &&
            t.key === draft.milestoneTalent
          )
      )
      .sort((a, b) => Number(b.ok) - Number(a.ok));
    const focus =
      list.find((t) => t.key === hover) ??
      list.find((t) => t.key === draft.branchTalent) ??
      list[0];
    return (
      <div className={handles.luContent}>
        <div className={handles.luPane}>
          {head}
          <TalentPickList
            list={list}
            className={plan.className}
            selectedKey={draft.branchTalent}
            label="Talento da vaga"
            onHover={setHover}
            onSelect={(key) => {
              patch({ branchTalent: key });
              sheetSounds.play('pick');
            }}
          />
        </div>
        {focus && (
          <LevelUpDetail
            kind={
              focus.scope === 'general'
                ? 'Talento geral'
                : `Talento de ${plan.className}`
            }
            title={focus.name}
            body={focus.description}
            meta={
              <dl>
                <dt>Requisito</dt>
                <dd>{focus.prerequisites || 'Nenhum'}</dd>
                <dt>Situação</dt>
                <dd>
                  {focus.ok
                    ? 'Disponível'
                    : `Falta: ${focus.missing.join(', ')}`}
                </dd>
              </dl>
            }
          />
        )}
      </div>
    );
  }

  const pool = archetype.features.filter(
    (f) => !draft.archetypeFeatures.includes(f.name)
  );
  const focus =
    pool.find((f) => f.name === hover) ??
    pool.find((f) => f.name === draft.branchFeature);

  return (
    <div className={handles.luContent}>
      <div className={handles.luPane}>
        {head}
        {mode === 'archetype' && (
          <div
            className={handles.luChoices}
            role="radiogroup"
            aria-label="Habilidades do arquétipo"
          >
            {pool.map((f) => (
              <LevelUpChoice
                key={f.name}
                name={f.name}
                description={f.description}
                selected={draft.branchFeature === f.name}
                onHover={() => setHover(f.name)}
                onSelect={() => {
                  patch({ branchFeature: f.name });
                  sheetSounds.play('pick');
                }}
              />
            ))}
          </div>
        )}
      </div>
      {focus ? (
        <LevelUpDetail
          kind="Habilidade de arquétipo"
          title={focus.name}
          body={focus.description}
        />
      ) : (
        <LevelUpDetail
          kind="Arquétipo ou talento"
          title="Escolha o ramo"
          body=""
        />
      )}
    </div>
  );
};

export default BranchStep;
