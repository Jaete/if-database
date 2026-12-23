'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { evaluateChoice } from '@/lib/hybrid/builder';
import type { IHybridResult, IHybridTrait } from '@/lib/hybrid/rules';
import { hybridBiology, hybridSpeed } from '@/lib/hybrid/sheet';
import { matrixKey } from '@/lib/hybrid/matrix';
import { isCreationChoiceTrait } from '@/lib/raceView';
import LevelUpViewHandles from '../../../LevelUpView/handles';
import { originName, speedText } from '../format';
import { Tag } from '../Note';
import TraitOptions from '../TraitOptions';
import TraitText from '../TraitText';
import HybridBuilderHandles from '../handles';
import { withStrongBlood } from '../slots';
import type { THybridBuilder } from '../useHybridBuilder';

interface IProps {
  builder: THybridBuilder;
  result: IHybridResult;
}

/** Each origin as it would be if it were the dominant one. */
const BloodPart = ({ builder, result }: IProps) => {
  const lu = useCssHandles(LevelUpViewHandles);
  const handles = useCssHandles(HybridBuilderHandles);
  const { choice, slots, book, canEdit } = builder;

  const card = (key: string) => {
    const preview = evaluateChoice(
      { ...withStrongBlood(choice, key), hybridTraits: [] },
      book!
    );
    const origin = preview.origins.find((o) => o.key === key);
    if (!origin) return null;
    const on = choice.dominantParent === key;
    const given = preview.traits.filter((t) => t.via === 'strongBlood');
    const limits = given.filter((t) => t.row?.strong === 'limitation');
    const gifts = given.filter((t) => !limits.includes(t));
    const speed = speedText(hybridSpeed(preview, book!.rows));
    const size = hybridBiology(preview).size;

    const trait = (held: IHybridTrait) => {
      // The option lives in the evaluation of the real choice.
      const real = result.traits.find(
        (t) => matrixKey(t.ref) === matrixKey(held.ref)
      );
      return (
        <div key={matrixKey(held.ref)} className={handles.crMixTrait}>
          <h5 className={handles.crMixTraitName}>
            {held.ref.name}
            {held.row?.strong === 'limitation' && (
              <Tag tone="warning">Limitação</Tag>
            )}
            {held.row?.strong === 'structural' && <Tag>Anatomia</Tag>}
          </h5>
          <TraitText text={held.trait.description} />
          {on && real && isCreationChoiceTrait(real.trait) && (
            <TraitOptions builder={builder} held={real} />
          )}
        </div>
      );
    };

    return (
      <section
        key={key}
        className={`${handles.crMixBlood}${
          on ? ` ${applyModifiers(handles.crMixBlood, 'on')}` : ''
        }`}
      >
        <button
          type="button"
          role="radio"
          className={handles.crMixBloodPick}
          aria-checked={on}
          disabled={!canEdit}
          onClick={() => builder.setBlood(key)}
        >
          <i className={handles.crMixRadio} aria-hidden="true" />
          <span>
            <b className={handles.crMixBloodName}>{origin.race.name}</b>
            <small className={handles.crMixBloodSub}>
              {originName(origin)}
            </small>
          </span>
          {on && <Tag tone="accent">Sangue Forte</Tag>}
        </button>
        <div className={handles.crMixBloodBody}>
          <p className={handles.crMixFacts}>
            <span>
              Tamanho <b>{size || 'a staff confirma'}</b>
            </span>
            <span>
              Base <b>{speed || 'a staff confirma'}</b>
            </span>
          </p>
          <div className={handles.crMixLabel}>Vem de graça</div>
          {gifts.length > 0 ? (
            gifts.map(trait)
          ) : (
            <p className={handles.crMixText}>
              Nenhuma habilidade compartilhada.
            </p>
          )}
          {limits.length > 0 && (
            <>
              <div className={handles.crMixLabel}>Vem junto, sem escolha</div>
              {limits.map(trait)}
            </>
          )}
        </div>
      </section>
    );
  };

  return (
    <>
      <div className={lu.luPaneHead}>
        <h3>Sangue Forte</h3>
        <p>
          A raça dominante dá de graça as habilidades compartilhadas dela, o
          corpo e as limitações. O que vier da outra raça custa pontos.
        </p>
      </div>
      <div
        className={handles.crMixPair}
        role="radiogroup"
        aria-label="Raça dominante"
      >
        {slots.map((entry) => entry && card(entry.key))}
      </div>
    </>
  );
};

export default BloodPart;
