'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { matrixKey } from '@/lib/hybrid/matrix';
import type { IHybridTrait } from '@/lib/hybrid/rules';
import { sheetSounds } from '@/lib/sheetSounds';
import { Tag } from '../Note';
import HybridBuilderHandles from '../handles';
import type { THybridBuilder } from '../useHybridBuilder';

interface IProps {
  builder: THybridBuilder;
  held: IHybridTrait;
}

/** The option a held trait asks for at creation. */
const TraitOptions = ({ builder, held }: IProps) => {
  const handles = useCssHandles(HybridBuilderHandles);
  const key = matrixKey(held.ref);
  const { choice, canEdit, commit } = builder;

  const pick = (option: string) => {
    sheetSounds.play('pick');
    commit({
      ...choice,
      traitOptions: [
        ...(choice.traitOptions ?? []).filter((o) => matrixKey(o.ref) !== key),
        { ref: held.ref, option },
      ],
    });
  };

  return (
    <div className={handles.crMixInner}>
      <div className={handles.crMixLabel}>
        <span>Escolha uma opção</span>
        {!held.option && <Tag tone="incomplete">Falta</Tag>}
      </div>
      <div
        className={handles.crMixOpts}
        role="radiogroup"
        aria-label={`Opção de ${held.ref.name}`}
      >
        {held.trait.options?.map((option) => (
          <button
            key={option.name}
            type="button"
            role="radio"
            className={handles.crMixOpt}
            aria-checked={held.option === option.name}
            disabled={!canEdit}
            onClick={() => pick(option.name)}
          >
            <i className={handles.crMixRadio} aria-hidden="true" />
            <b className={handles.crMixOptName}>{option.name}</b>
            <small className={handles.crMixOptNote}>{option.description}</small>
          </button>
        ))}
      </div>
    </div>
  );
};

export default TraitOptions;
