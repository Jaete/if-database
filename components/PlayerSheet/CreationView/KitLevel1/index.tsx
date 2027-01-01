'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { sheetSounds } from '@/lib/sheetSounds';
import { ATTRIBUTE_LABELS, type IKitPlanChoice } from '@/lib/levelUp';
import { formatModifier } from '@/lib/stats';
import { withoutPreamble } from '@/lib/classRules/sheetView';
import type { IKitCreationView } from '@/services/kitCreation.service';
import ClassDescription from '../../../ClassDescription';
import KitChoiceSets from '../../KitChoiceSets';
import LevelUpChoice from '../../LevelUpChoice';
import LevelUpViewHandles from '../../LevelUpView/handles';
import CreationViewHandles from '../handles';
import { choiceValues, heldTechniques } from '../kit';
import { useStep } from '../useStep';
import '@/styles/components/kitFlow.scss';

interface IProps {
  view: IKitCreationView;
}

/** Level 1 of a class 2.0: pools, internal choices and the second save. */
const KitLevel1 = ({ view }: IProps) => {
  const lu = useCssHandles(LevelUpViewHandles);
  const handles = useCssHandles(CreationViewHandles);
  const { creation, data, player, d } = useStep();
  const k = d.klass!;
  const picks = data.creation.kit;
  const pb = k.proficiencyBonus;
  const chi = (player as { chi?: { max?: number } }).chi?.max;
  const { fixed, choose } = view.savingThrows;

  const choices: IKitPlanChoice[] = view.choices.map((c) => ({
    setId: c.setId,
    name: c.name,
    due: c.due,
    missing: c.due,
    chosen: [],
    options: c.options,
    freeText: c.freeText,
    ...(c.power ? { powerId: c.power.id } : {}),
    ...(c.within ? { within: c.within } : {}),
  }));

  const setChoice = (setId: string, next: string[]) => {
    if (!creation.canEdit) return;
    // A new Order drops the domains and the weapon of the old one.
    const nested = new Set(
      view.choices.filter((c) => c.within?.setId === setId).map((c) => c.setId)
    );
    creation.patch({
      creation: {
        kit: {
          // Sent along: the server judges both together, and a technique that
          // left the class would be refused.
          techniques: heldTechniques(view, picks),
          choices: [
            ...(picks?.choices ?? []).filter(
              (c) => c.setId !== setId && !nested.has(c.setId)
            ),
            ...next.map((optionId) => ({ setId, optionId })),
          ],
        },
      },
    });
  };

  return (
    <>
      <div className={lu.luPaneHead}>
        <h3>Nível 1 de {k.name}</h3>
        <p>
          No primeiro nível, vida{view.hasEnergy && ' e Chi'} entram pelo valor
          máximo do dado.
        </p>
      </div>
      <dl className={handles.crStats}>
        <div>
          <dt>Vida</dt>
          <dd>{d.hp ?? '?'}</dd>
          <small>
            {d.placed
              ? `${k.hitDie} ${formatModifier(d.totals.con.mod)} CON`
              : 'Atribua os atributos'}
          </small>
        </div>
        {view.hasEnergy && (
          <div>
            <dt>Chi</dt>
            <dd>{d.placed && chi !== undefined ? chi : '?'}</dd>
            <small>
              Máximo do dado + {ATTRIBUTE_LABELS[view.energyAttribute][0]}
            </small>
          </div>
        )}
        <div>
          <dt>Proficiência</dt>
          <dd>+{pb}</dd>
        </div>
      </dl>
      {choices.length > 0 && (
        <KitChoiceSets
          choices={choices}
          values={choiceValues(picks)}
          onChange={setChoice}
          powers={view.choices.flatMap((c) => c.power ?? [])}
        />
      )}
      {choose.length > 0 && (
        <section className={handles.crKitBlock}>
          <div className={lu.luPaneHead}>
            <h3>Salvaguardas</h3>
            <p>
              {fixed.length > 0 &&
                `${fixed.map((key) => ATTRIBUTE_LABELS[key][1]).join(' e ')} já é sua. `}
              Escolha a segunda.
            </p>
          </div>
          <div
            className={lu.luChoices}
            role="group"
            aria-label="Segunda salvaguarda"
          >
            {choose.map((key) => (
              <LevelUpChoice
                key={key}
                name={ATTRIBUTE_LABELS[key][1]}
                description={
                  d.placed
                    ? `${formatModifier(d.totals[key].mod + pb)} com proficiência`
                    : ATTRIBUTE_LABELS[key][0]
                }
                selected={picks?.saveChoice === key}
                onHover={() => {}}
                onSelect={() => {
                  if (!creation.canEdit || picks?.saveChoice === key) return;
                  creation.patch({ creation: { kit: { saveChoice: key } } });
                  sheetSounds.play('pick');
                }}
              />
            ))}
          </div>
        </section>
      )}
      {(k.autoFeatures.length > 0 || view.proficiencies.length > 0) && (
        <details className={handles.crMore}>
          <summary>
            O que já vem com a classe
            <span>{k.autoFeatures.join(', ')}</span>
          </summary>
          {k.autoFeatures.map((name) => (
            <details key={name} className={handles.crMini}>
              <summary>{name}</summary>
              <ClassDescription
                text={withoutPreamble(k.featureText[name] ?? '')}
              />
            </details>
          ))}
          {view.proficiencies.length > 0 && (
            <dl className={handles.crProfs}>
              {view.proficiencies.map((p) => (
                <div key={p.label}>
                  <dt>{p.label}</dt>
                  <dd>{p.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </details>
      )}
    </>
  );
};

export default KitLevel1;
