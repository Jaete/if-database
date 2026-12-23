'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import LevelUpButton from '@/components/LevelUpButton';
import { dropGrant } from '@/lib/hybrid/builder';
import { matrixKey } from '@/lib/hybrid/matrix';
import { originLabels } from '@/lib/hybrid/origins';
import type { IHybridResult, IHybridTrait } from '@/lib/hybrid/rules';
import { isCreationChoiceTrait } from '@/lib/raceView';
import { sheetSounds } from '@/lib/sheetSounds';
import LevelUpViewHandles from '../../../LevelUpView/handles';
import GrantSearch from '../GrantSearch';
import { classText, sourceText, speedText } from '../format';
import { Tag } from '../Note';
import SpeedTable from '../SpeedTable';
import TraitOptions from '../TraitOptions';
import TraitText from '../TraitText';
import HybridBuilderHandles from '../handles';
import type { THybridBuilder } from '../useHybridBuilder';

interface IProps {
  builder: THybridBuilder;
  result: IHybridResult;
}

/** Outside origins, points and requirements: what the staff alone decides. */
const GrantsPart = ({ builder, result }: IProps) => {
  const lu = useCssHandles(LevelUpViewHandles);
  const handles = useCssHandles(HybridBuilderHandles);
  const { choice, book, canEdit, commit } = builder;

  const waiting = result.traits.filter((t) => t.pendingAnatomy);
  const granted = result.traits.filter((t) => t.via === 'staff');
  const bought = new Set((choice.hybridTraits ?? []).map(matrixKey));
  // Two sub-races of one race: the race's name would not tell them apart.
  const labels = originLabels(
    result.origins.map((o) => ({ race: o.race.slug, subrace: o.subrace })),
    new Map(result.origins.map((o) => [o.race.slug, o.race]))
  );
  const dominant = labels[result.origins.findIndex((o) => o.dominant)];

  const grant = (held: IHybridTrait['ref']) => {
    sheetSounds.play('pick');
    commit({
      ...choice,
      staffTraits: [...(choice.staffTraits ?? []), held],
    });
  };
  const revoke = (held: IHybridTrait) => {
    sheetSounds.play('unpick');
    commit(dropGrant(choice, held.ref));
  };

  const head = (held: IHybridTrait, tag: React.ReactNode, source: string) => (
    <div className={handles.crMixGrantName}>
      <h5>
        {held.ref.name}
        {tag}
      </h5>
      <small>{source}</small>
    </div>
  );

  return (
    <>
      <div className={lu.luPaneHead}>
        <h3>Concessões da staff</h3>
        <p>Valem fora das origens, dos pontos e dos requisitos.</p>
      </div>

      {waiting.length > 0 && (
        <section className={handles.crMixGroup}>
          <h4 className={handles.crMixGroupHead}>Para liberar</h4>
          {waiting.map((held) => {
            const gives = speedText(held.row?.speed ?? {});
            return (
              <div key={matrixKey(held.ref)} className={handles.crMixGrant}>
                {head(
                  held,
                  <Tag tone="review">Aguarda a staff</Tag>,
                  `${sourceText(book!.races.get(held.ref.race), held.ref)} · comprada com ${classText(held.row?.cls)}`
                )}
                <div className={handles.crMixGrantActs}>
                  <LevelUpButton
                    variant="primary"
                    disabled={!canEdit}
                    onClick={() => grant(held.ref)}
                  >
                    Liberar
                  </LevelUpButton>
                </div>
                <p className={handles.crMixText}>
                  Pede um corpo que {dominant ?? 'o Sangue Forte'} não tem.
                  {gives && ` Liberada, soma ${gives} ao deslocamento.`}
                </p>
              </div>
            );
          })}
        </section>
      )}

      <section className={handles.crMixGroup}>
        <h4 className={handles.crMixGroupHead}>Concedidas</h4>
        {granted.length === 0 && (
          <p className={handles.crMixText}>
            Nenhuma concessão nesta ficha. Procure uma habilidade abaixo para
            conceder.
          </p>
        )}
        {granted.map((held) => {
          const released = bought.has(matrixKey(held.ref));
          const source = sourceText(book!.races.get(held.ref.race), held.ref);
          return (
            <div key={matrixKey(held.ref)} className={handles.crMixGrant}>
              {head(
                held,
                released && <Tag tone="accent">Liberada</Tag>,
                released
                  ? `${source} · compra do jogador, ${classText(held.row?.cls)}`
                  : `${source} · sem custo`
              )}
              <div className={handles.crMixGrantActs}>
                <LevelUpButton disabled={!canEdit} onClick={() => revoke(held)}>
                  {released ? 'Tirar a liberação' : 'Tirar concessão'}
                </LevelUpButton>
              </div>
              {released ? (
                <p className={handles.crMixText}>
                  Se tirar a liberação, a compra do jogador fica
                  {held.row?.flags?.includes('anatomy')
                    ? ' e volta a aguardar a staff'
                    : ''}
                  .
                </p>
              ) : (
                <TraitText text={held.trait.description ?? ''} />
              )}
              {isCreationChoiceTrait(held.trait) && (
                <TraitOptions builder={builder} held={held} />
              )}
            </div>
          );
        })}
      </section>

      <GrantSearch builder={builder} result={result} onGrant={grant} />
      <SpeedTable builder={builder} result={result} />
    </>
  );
};

export default GrantsPart;
