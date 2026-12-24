// Rules text printed on a card, built from its data.
import type {
  ICardDef,
  IEffect,
  TCardPool,
  TTarget,
  TTriggerOn,
} from '@/lib/cardGame/types';
import { KEYWORD_LABELS } from '@/lib/cardGame/logText';

export const TYPE_LABELS: Record<ICardDef['type'], string> = {
  resource: 'Recurso',
  creature: 'Criatura',
  spell: 'Feitiço',
};

const TRIGGER_LABELS: Record<TTriggerOn, string> = {
  enter: 'Ao entrar',
  death: 'Ao morrer',
  attack: 'Ao atacar',
};

const TARGET_TEXT: Record<TTarget, string> = {
  chosenCreature: 'uma criatura',
  chosenEnemyCreature: 'uma criatura inimiga',
  chosenAny: 'uma criatura ou jogador',
  self: 'esta criatura',
  you: 'você',
  opponent: 'o oponente',
};

const toTarget = (target: TTarget) =>
  target === 'opponent' ? 'ao oponente' : `a ${TARGET_TEXT[target]}`;

const capitalize = (text: string) => text[0].toUpperCase() + text.slice(1);
const signed = (value: number) => (value < 0 ? `${value}` : `+${value}`);
const cardWord = (amount: number) => (amount === 1 ? 'carta' : 'cartas');

const effectText = (effect: IEffect, pool: TCardPool): string => {
  switch (effect.kind) {
    case 'damage':
      return `cause ${effect.amount} de dano ${toTarget(effect.target)}`;
    case 'heal':
      return effect.target === 'you'
        ? `recupere ${effect.amount} de vida`
        : `cure ${effect.amount} de ${TARGET_TEXT[effect.target]}`;
    case 'draw': {
      const what = `${effect.amount} ${cardWord(effect.amount)}`;
      return effect.target === 'you'
        ? `compre ${what}`
        : `${TARGET_TEXT[effect.target]} compra ${what}`;
    }
    case 'destroy':
      return `destrua ${TARGET_TEXT[effect.target]}`;
    case 'buff': {
      const gains = [
        `${signed(effect.attack)}/${signed(effect.health)}`,
        ...(effect.keywords ?? []).map((k) => KEYWORD_LABELS[k]),
      ].join(' e ');
      const until = effect.until === 'endOfTurn' ? ' até o fim do turno' : '';
      return `${TARGET_TEXT[effect.target]} recebe ${gains}${until}`;
    }
    case 'summon': {
      const token = pool[effect.cardId];
      const name = token
        ? ` ${token.name} ${token.attack ?? 0}/${token.health ?? 0}`
        : '';
      const noun = effect.amount === 1 ? 'ficha' : 'fichas';
      return `crie ${effect.amount} ${noun}${name}`;
    }
  }
};

/** Triggers and cast effects, one pt-BR sentence each (keywords apart). */
export const describeRules = (card: ICardDef, pool: TCardPool): string[] => {
  if (card.type === 'resource') return ['Dá 1 de mana por turno.'];
  const join = (effects: IEffect[]) =>
    effects.map((effect) => effectText(effect, pool)).join(' e ');
  return [
    ...(card.triggers ?? []).map(
      (trigger) => `${TRIGGER_LABELS[trigger.on]}: ${join(trigger.effects)}.`
    ),
    ...(card.onCast?.length ? [`${capitalize(join(card.onCast))}.`] : []),
  ];
};
