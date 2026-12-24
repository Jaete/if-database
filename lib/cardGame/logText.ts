import type {
  ICardRef,
  TCardPool,
  TEvent,
  TKeyword,
  TPlayerId,
  TReason,
  TTargetInfo,
} from './types';

export const KEYWORD_LABELS: Record<TKeyword, string> = {
  haste: 'Ímpeto',
  flying: 'Voo',
  vigilance: 'Vigília',
  trample: 'Atropelar',
};

export const REASON_TEXT: Record<TReason, string> = {
  matchOver: 'A partida já acabou.',
  notYourTurn: 'Não é a sua vez.',
  wrongPhase: 'Agora não é o momento para isso.',
  noMulligan: 'Você já usou sua troca de mão.',
  notInHand: 'Essa carta não está na sua mão.',
  notAResource: 'Essa carta não é um recurso.',
  isResource: 'Recursos não são conjurados, são postos na mesa.',
  resourceAlreadyPlayed: 'Você já jogou um recurso neste turno.',
  notEnoughMana: 'Mana insuficiente.',
  boardFull: 'Não há mais espaço na mesa para criaturas.',
  targetRequired: 'Escolha um alvo.',
  invalidTarget: 'Alvo inválido.',
  noValidTarget: 'Não há alvo válido.',
  unexpectedTarget: 'Essa carta não pede alvo.',
  alreadyAttacked: 'Você já atacou neste turno.',
  noAttackers: 'Escolha ao menos um atacante.',
  notYourCreature: 'Essa criatura não está do seu lado.',
  tapped: 'Criatura virada.',
  summoningSick: 'A criatura acabou de chegar e ainda não pode atacar.',
  duplicate: 'A mesma criatura ou carta foi escolhida duas vezes.',
  notAttacking: 'Essa criatura não está atacando.',
  cannotBlockFlying: 'Só criaturas com Voo bloqueiam quem tem Voo.',
  tooManyBlockers: 'Só um bloqueador por atacante.',
  wrongDiscardCount: 'Descarte a quantidade exata de cartas.',
};

export interface ILogOptions {
  cards: TCardPool;
  /** Whose log this is: that player is "Você". */
  viewer: TPlayerId;
  opponentName?: string;
}

/** pt-BR line for an event, or null when it is not worth logging. */
export const describeEvent = (
  event: TEvent,
  { cards, viewer, opponentName = 'o Encapuzado' }: ILogOptions
): string | null => {
  const capitalized = opponentName[0].toUpperCase() + opponentName.slice(1);
  const by = (player: TPlayerId, you: string, other: string) =>
    player === viewer ? `Você ${you}` : `${capitalized} ${other}`;
  const name = (ref: { defId: string }) => cards[ref.defId].name;
  const list = (refs: ICardRef[]) => refs.map(name).join(', ');
  /** Target name after a preposition, contracting it with "o Encapuzado". */
  const to = (preposition: 'a' | 'de' | 'em', target: TTargetInfo) => {
    if (target.type === 'creature') return `${preposition} ${name(target)}`;
    if (target.player === viewer) return `${preposition} você`;
    if (!opponentName.startsWith('o ')) return `${preposition} ${opponentName}`;
    const contracted = { a: 'ao', de: 'do', em: 'no' }[preposition];
    return `${contracted} ${opponentName.slice(2)}`;
  };

  switch (event.type) {
    case 'matchStarted':
      return `${by(event.starter, 'começa', 'começa')} a partida.`;
    case 'mulliganTaken':
      return `${by(event.player, 'troca', 'troca')} a mão.`;
    case 'handKept':
      return `${by(event.player, 'mantém', 'mantém')} a mão.`;
    case 'turnStarted':
      return event.player === viewer
        ? `Turno ${event.turn}: sua vez.`
        : `Turno ${event.turn}: vez d${opponentName}.`;
    case 'cardDrawn':
      return event.player === viewer
        ? `Você compra ${name(event)}.`
        : `${capitalized} compra uma carta.`;
    case 'resourcePlayed':
      return `${by(event.player, 'joga', 'joga')} ${name(event)}.`;
    case 'cardCast':
      return `${by(event.player, 'conjura', 'conjura')} ${name(event)}${
        event.target ? ` ${to('em', event.target)}` : ''
      }.`;
    case 'creatureEntered':
      return `${name(event)} entra na mesa.`;
    case 'attackersDeclared':
      return `${by(event.player, 'ataca', 'ataca')} com ${list(
        event.attackers
      )}.`;
    case 'blockersDeclared':
      if (!event.blocks.length) return 'Ninguém bloqueia.';
      return `${event.blocks
        .map((b) => `${list(b.blockers)} bloqueia ${name(b.attacker)}`)
        .join('; ')}.`;
    case 'damageDealt':
      return `${name(event.source)} causa ${event.amount} de dano ${to(
        'a',
        event.target
      )}.`;
    case 'healed':
      return `${name(event.source)} cura ${event.amount} ${to(
        'de',
        event.target
      )}.`;
    case 'buffed': {
      const sign = (n: number) => (n < 0 ? `${n}` : `+${n}`);
      const keywords = event.keywords.map((k) => KEYWORD_LABELS[k]).join(', ');
      return `${name(event.target)} recebe ${sign(event.attack)}/${sign(
        event.health
      )}${keywords ? ` e ${keywords}` : ''}.`;
    }
    case 'creatureDied':
      return `${name(event)} cai.`;
    case 'cardDiscarded':
      return `${by(event.player, 'descarta', 'descarta')} ${name(event)}.`;
    case 'turnEnded':
      return null;
    case 'matchEnded': {
      if (event.winner === 'draw') return 'A partida termina empatada.';
      const won = by(event.winner, 'vence', 'vence');
      if (event.reason === 'concede') return `${won} por desistência.`;
      if (event.reason === 'deckOut') return `${won}: o baralho rival secou.`;
      return `${won} a partida.`;
    }
  }
};
