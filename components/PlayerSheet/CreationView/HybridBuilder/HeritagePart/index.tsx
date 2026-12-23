'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { describeOffer, plainIssue, toggleTrait } from '@/lib/hybrid/builder';
import { matrixKey } from '@/lib/hybrid/matrix';
import type {
  IHybridOffer,
  IHybridResult,
  IHybridTrait,
} from '@/lib/hybrid/rules';
import { isCreationChoiceTrait } from '@/lib/raceView';
import { sheetSounds } from '@/lib/sheetSounds';
import LevelUpViewHandles from '../../../LevelUpView/handles';
import { originName, pointsText } from '../format';
import Note, { Tag } from '../Note';
import Pips from '../Pips';
import TraitOptions from '../TraitOptions';
import TraitText from '../TraitText';
import HybridBuilderHandles from '../handles';
import type { THybridBuilder } from '../useHybridBuilder';

interface IProps {
  builder: THybridBuilder;
  result: IHybridResult;
}

const PRICE = { C: 1, S: 2 } as const;

const HeritagePart = ({ builder, result }: IProps) => {
  const lu = useCssHandles(LevelUpViewHandles);
  const handles = useCssHandles(HybridBuilderHandles);
  const { choice, book, canEdit, commit, staff } = builder;
  const ahead = builder.inSheet ? 'aplicar assim' : 'seguir assim mesmo';
  const granted = result.traits.filter((t) => t.via === 'staff');
  const grantedKeys = new Set(granted.map((t) => matrixKey(t.ref)));
  const dominant = result.origins.find((o) => o.dominant)!;
  const secondary = result.origins.find((o) => !o.dominant)!;
  const left = result.points - result.spent;

  const item = (offer: IHybridOffer) => {
    const key = matrixKey(offer.ref);
    const state = describeOffer(choice, result, offer, book!, staff);
    // For the staff a grant is one more checked item, which unchecks.
    const given = staff && grantedKeys.has(key);
    const on = offer.bought || given;
    const held = result.traits.find(
      (t) =>
        (t.via === 'heritage' || (staff && t.via === 'staff')) &&
        matrixKey(t.ref) === key
    );
    // A bought one can always be taken back.
    const off = !on && !!state.why && !state.grant;
    const price =
      offer.row?.cls === 'C' || offer.row?.cls === 'S'
        ? PRICE[offer.row.cls]
        : null;
    const toggle = () => {
      if (given) return builder.dropGrant(offer.ref);
      sheetSounds.play(offer.bought ? 'unpick' : 'pick');
      commit(toggleTrait(choice, offer.ref));
    };

    return (
      <div
        key={key}
        className={`${handles.crMixBuy}${
          on ? ` ${applyModifiers(handles.crMixBuy, 'on')}` : ''
        }${off ? ` ${applyModifiers(handles.crMixBuy, 'off')}` : ''}`}
      >
        <button
          type="button"
          role="checkbox"
          className={handles.crMixBuyBtn}
          aria-checked={on}
          disabled={!canEdit || off}
          onClick={toggle}
        >
          <i className={handles.crMixMark} aria-hidden="true" />
          <span>{offer.ref.name}</span>
          <span className={handles.crMixCost}>
            {given ? (
              offer.bought ? (
                'Liberada pela staff'
              ) : (
                'Concedida pela staff'
              )
            ) : price ? (
              <>
                <Pips on={price} total={price} />
                {pointsText(price)}
              </>
            ) : (
              'Sem compra'
            )}
          </span>
        </button>
        {state.why &&
          !given &&
          (state.grant ? (
            <Note level="warning">
              {state.why} A staff pode conceder mesmo assim.
            </Note>
          ) : state.rule ? (
            <Note level="block">{state.why}</Note>
          ) : (
            <Note level="neutral" label="Sem pontos">
              {state.why}
            </Note>
          ))}
        <TraitText text={offer.trait.description} />
        {state.notes.map((issue) => (
          <Note key={issue.message} level={issue.level}>
            {on ? '' : 'Se escolher: '}
            {plainIssue(issue.message)}
          </Note>
        ))}
        {held && isCreationChoiceTrait(held.trait) && (
          <TraitOptions builder={builder} held={held} />
        )}
      </div>
    );
  };

  // Grants outside the list above: blood traits, other races. The player only
  // sees the ones still asking for an option.
  const listed = new Set(result.offers.map((o) => matrixKey(o.ref)));
  const extras = granted.filter((t) =>
    staff ? !listed.has(matrixKey(t.ref)) : isCreationChoiceTrait(t.trait)
  );

  const extra = (held: IHybridTrait) => (
    <div
      key={matrixKey(held.ref)}
      className={`${handles.crMixBuy} ${applyModifiers(handles.crMixBuy, 'on')}`}
    >
      <button
        type="button"
        role="checkbox"
        className={handles.crMixBuyBtn}
        aria-checked
        disabled={!canEdit || !staff}
        onClick={() => builder.dropGrant(held.ref)}
      >
        <i className={handles.crMixMark} aria-hidden="true" />
        <span>{held.ref.name}</span>
        <span className={handles.crMixCost}>Concedida pela staff</span>
      </button>
      <TraitText text={held.trait.description} />
      {isCreationChoiceTrait(held.trait) && (
        <TraitOptions builder={builder} held={held} />
      )}
    </div>
  );

  const group = (title: string, tag: React.ReactNode, offers: IHybridOffer[]) =>
    offers.length > 0 && (
      <section className={handles.crMixGroup}>
        <h4 className={handles.crMixGroupHead}>
          {title}
          {tag}
        </h4>
        {offers.map(item)}
      </section>
    );

  const theirs = result.offers.filter((o) => !o.dominant);

  return (
    <>
      <div className={lu.luPaneHead}>
        <h3>Herança Híbrida</h3>
        <p>
          Habilidade comum custa 1 ponto; forte custa 2. Só entram habilidades
          das suas duas origens.
        </p>
      </div>
      <div className={handles.crMixPoints} role="status">
        <Pips on={result.spent} total={result.points} large />
        <b className={handles.crMixPointsCount}>
          {result.spent} de {result.points}
        </b>
        <p>
          {left <= 0
            ? 'Pontos completos. Desmarque uma habilidade para trocar.'
            : result.spent === 0
              ? `Nenhum ponto gasto. Dá para ${ahead}.`
              : `${left === 1 ? 'Sobra' : 'Sobram'} ${pointsText(left)}. Dá para ${ahead}.`}
        </p>
      </div>
      {group(
        originName(dominant),
        <Tag tone="accent">Sangue Forte</Tag>,
        result.offers.filter((o) => o.dominant)
      )}
      {group(
        `Compartilhadas de ${secondary.race.name}`,
        null,
        theirs.filter((o) => !o.ref.subrace)
      )}
      {group(
        originName(secondary),
        <Tag>{secondary.race.name}</Tag>,
        theirs.filter((o) => !!o.ref.subrace)
      )}
      {extras.length > 0 && (
        <section className={handles.crMixGroup}>
          <h4 className={handles.crMixGroupHead}>Concedidas pela staff</h4>
          {extras.map(extra)}
        </section>
      )}
    </>
  );
};

export default HeritagePart;
