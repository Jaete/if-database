import type { IDeckEntry, IEffect, IRules, TCardPool, TTarget } from '../types';

const CHOSEN: TTarget[] = [
  'chosenCreature',
  'chosenEnemyCreature',
  'chosenAny',
];

const ALLOWED_TARGETS: Record<Exclude<IEffect['kind'], 'summon'>, TTarget[]> = {
  damage: [...CHOSEN, 'self', 'you', 'opponent'],
  heal: [...CHOSEN, 'self', 'you', 'opponent'],
  draw: ['you', 'opponent'],
  destroy: ['chosenCreature', 'chosenEnemyCreature', 'self'],
  buff: ['chosenCreature', 'chosenEnemyCreature', 'self'],
};

export const isChosenTarget = (target: TTarget): boolean =>
  CHOSEN.includes(target);

/** Returns one message per problem; an empty list means the data is valid. */
export const validateCards = (
  cards: TCardPool,
  deck: IDeckEntry[],
  rules: IRules
): string[] => {
  const errors: string[] = [];

  Object.entries(cards).forEach(([key, card]) => {
    const fail = (message: string) => errors.push(`${key}: ${message}`);
    if (card.id !== key) fail(`id "${card.id}" differs from its key`);

    const cost = card.cost.generic ?? 0;
    if (!Number.isInteger(cost) || cost < 0) fail('invalid cost');

    if (card.type === 'creature') {
      if (!Number.isInteger(card.attack) || (card.attack ?? -1) < 0)
        fail('creature without valid attack');
      if (!Number.isInteger(card.health) || (card.health ?? 0) <= 0)
        fail('creature without positive health');
    } else {
      if (card.triggers?.length) fail('only creatures have triggers');
      if (card.token) fail('only creatures can be tokens');
    }
    if (card.type === 'resource' && card.onCast?.length)
      fail('resources have no effects');
    if (card.type === 'spell' && !card.onCast?.length)
      fail('spell without effects');

    const checkEffect = (effect: IEffect, isTrigger: boolean) => {
      if (effect.kind === 'summon') {
        const summoned = cards[effect.cardId];
        if (!summoned || summoned.type !== 'creature')
          fail(`summon of unknown creature "${effect.cardId}"`);
        if (effect.amount <= 0) fail('summon amount must be positive');
        return;
      }
      if (!ALLOWED_TARGETS[effect.kind].includes(effect.target))
        fail(`${effect.kind} cannot target "${effect.target}"`);
      if (isTrigger && isChosenTarget(effect.target))
        fail('triggers cannot ask for a chosen target');
      if (card.type === 'spell' && effect.target === 'self')
        fail('spells have no "self"');
      if (effect.kind !== 'buff' && effect.kind !== 'destroy') {
        if (effect.amount <= 0) fail(`${effect.kind} amount must be positive`);
      }
    };

    card.onCast?.forEach((effect) => checkEffect(effect, false));
    card.triggers?.forEach((trigger) =>
      trigger.effects.forEach((effect) => checkEffect(effect, true))
    );

    const chosen = (card.onCast ?? []).filter(
      (effect) => effect.kind !== 'summon' && isChosenTarget(effect.target)
    );
    if (chosen.length > 1) fail('at most one chosen target per card');
  });

  let size = 0;
  deck.forEach(({ cardId, count }) => {
    size += count;
    if (!cards[cardId]) errors.push(`deck: unknown card "${cardId}"`);
    else if (cards[cardId].token) errors.push(`deck: token "${cardId}"`);
    if (!Number.isInteger(count) || count <= 0)
      errors.push(`deck: invalid count for "${cardId}"`);
  });
  if (size !== rules.deckSize)
    errors.push(`deck: ${size} cards, expected ${rules.deckSize}`);

  return errors;
};
