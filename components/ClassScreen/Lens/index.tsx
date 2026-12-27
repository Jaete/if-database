'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { MAX_CLASS_LEVEL } from '@/lib/classView/screen';
import { thumbImageUrl } from '@/lib/imageUrl';
import type { IScreen } from '../useClassScreen';
import Dropdown from '../../Dropdown';
import LevelStepper from '../../LevelStepper';
import ScreenHandles from '../handles';
import LensHandles from './handles';

interface IProps {
  screen: IScreen;
  /** The one-line version under the top bar on narrow screens. */
  compact?: boolean;
}

/** "My <class>": the level and archetype the whole page adjusts to. */
const Lens = ({ screen, compact }: IProps) => {
  const handles = useCssHandles(LensHandles);
  const shared = useCssHandles(ScreenHandles);
  const { view, sheets, sheet, manual, level, arc } = screen;
  const { name } = view.header;
  const archetypes = view.archetypes.filter((a) => !a.reserved);
  const arcName = archetypes.find((a) => a.id === arc)?.name;

  const pips = (
    <span className={handles.csLensPips} aria-hidden="true">
      {Array.from({ length: MAX_CLASS_LEVEL }, (_, i) => (
        <i
          key={i}
          className={`${handles.csLensPip}${
            i < level ? ` ${applyModifiers(handles.csLensPip, 'on')}` : ''
          }`}
        />
      ))}
    </span>
  );

  if (!manual) {
    return (
      <div
        className={`${handles.csLens} ${applyModifiers(handles.csLens, 'sheet')}`}
      >
        <strong className={handles.csLensTitle}>Meu {name}</strong>
        <div className={handles.csLensWho}>
          {sheets.length > 1 ? (
            <Dropdown
              label="Ficha"
              value={sheet.id}
              onChange={screen.chooseSheet}
              options={sheets.map((s) => ({ value: s.id, label: s.name }))}
            />
          ) : (
            <b>{sheet.name}</b>
          )}
          {pips}
          <span>
            Nível {level}
            {arcName ? `, ${arcName}` : ''}
          </span>
        </div>
        <button
          type="button"
          className={shared.csBtn}
          onClick={screen.simulate}
        >
          Simular<span className={handles.csLensLong}> outro</span>
        </button>
        <span className={handles.csLensNote}>
          Vem da sua ficha. A página inteira se ajusta a ela.
        </span>
      </div>
    );
  }

  const withArc = archetypes.length > 0;
  return (
    <div
      className={`${handles.csLens}${
        sheets.length ? '' : ` ${applyModifiers(handles.csLens, 'solo')}`
      }${withArc ? '' : ` ${applyModifiers(handles.csLens, 'noarc')}`}`}
    >
      <strong className={handles.csLensTitle}>
        {sheets.length ? 'Simulação' : `Meu ${name}`}
      </strong>
      <LevelStepper
        value={level}
        min={1}
        max={MAX_CLASS_LEVEL}
        onChange={screen.setLevel}
      />
      {pips}
      {withArc && (
        <Dropdown
          label="Arquétipo"
          value={arc}
          onChange={(next) => {
            screen.setArc(next);
            if (screen.chapter === 'arquetipos') screen.setStage(next);
          }}
          searchLabel={archetypes.length > 8 ? 'Procurar arquétipo' : undefined}
          options={[
            { value: '', label: 'Sem arquétipo' },
            ...archetypes.map((a) => ({
              value: a.id,
              label: a.name,
              hint: a.roles.join(', ') || undefined,
              image: a.image && thumbImageUrl(a.image.url, 320),
            })),
          ]}
        />
      )}
      {sheets.length ? (
        <>
          <button
            type="button"
            className={shared.csBtn}
            onClick={screen.backToSheet}
            aria-label={`Voltar à ficha de ${sheet.name}`}
          >
            <span className={handles.csLensLong}>Voltar à </span>ficha
          </button>
          <span className={handles.csLensNote}>
            Só muda esta página. A ficha de {sheet.name} fica como está.
          </span>
        </>
      ) : (
        !compact && (
          <span className={handles.csLensNote}>
            Marque à mão e a página se ajusta. Nada é gravado.
          </span>
        )
      )}
    </div>
  );
};

export default Lens;
