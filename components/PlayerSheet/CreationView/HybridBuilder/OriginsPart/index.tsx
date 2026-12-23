'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { sheetSounds } from '@/lib/sheetSounds';
import { useCatalogRequest } from '../../../CatalogLayerContext';
import LevelUpViewHandles from '../../../LevelUpView/handles';
import OriginLeaf from '../OriginLeaf';
import HybridBuilderHandles from '../handles';
import type { THybridBuilder } from '../useHybridBuilder';

const OriginsPart = ({ builder }: { builder: THybridBuilder }) => {
  const lu = useCssHandles(LevelUpViewHandles);
  const handles = useCssHandles(HybridBuilderHandles);
  const catalog = useCatalogRequest();

  return (
    <>
      <div className={lu.luPaneHead}>
        <h3>Duas origens</h3>
        <p>
          Escolha duas raças diferentes e a sub-raça de cada uma. Depois você
          decide qual delas fala mais alto no sangue.
        </p>
      </div>
      <div className={handles.crMixPair}>
        <OriginLeaf builder={builder} index={0} />
        <OriginLeaf builder={builder} index={1} />
      </div>
      <button
        type="button"
        className={handles.crMixLink}
        disabled={!builder.canEdit}
        onClick={() => {
          sheetSounds.play('paperSlide');
          catalog.open({ kind: 'race', creation: true });
        }}
      >
        Não quero um Mestiço: trocar de raça no códice
      </button>
    </>
  );
};

export default OriginsPart;
