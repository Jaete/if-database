import assert from 'node:assert/strict';
import { chooseAction } from '../lib/cardGame/bot';
import { CARDS, DECK } from '../lib/cardGame/cards/placeholder';
import { applyAction, createMatch } from '../lib/cardGame/engine';
import { checkAction } from '../lib/cardGame/legal';
import { opponentOf, RULES } from '../lib/cardGame/rules';
import type {
  ICtx,
  IMatchState,
  TAction,
  TPlayerId,
} from '../lib/cardGame/types';
import { viewFor } from '../lib/cardGame/view';

const test = (name: string, fn: () => void) => {
  fn();
  console.log(`ok - ${name}`);
};

const CTX: ICtx = { cards: CARDS, rules: RULES, recordFrames: false };

const decide = (state: IMatchState) =>
  chooseAction(CTX, viewFor(state, state.awaiting.player));

const apply = (state: IMatchState, action: TAction) => {
  const result = applyAction(CTX, state, action);
  assert.ok(result.ok, `${action.type}: ${!result.ok && result.reason}`);
  return result.state;
};

/** A match on p1's main phase with an empty table and empty hands. */
const table = (): IMatchState => {
  const { state } = createMatch(CTX, { seed: 1, deck: DECK });
  state.turn = 5;
  state.active = 'p1';
  state.starter = 'p1';
  state.awaiting = { player: 'p1', kind: 'main' };
  Object.values(state.players).forEach((player) => {
    player.keptHand = true;
    player.deck.push(...player.hand.splice(0));
  });
  return state;
};

let serial = 0;
const creature = (state: IMatchState, player: TPlayerId, defId: string) => {
  const iid = `x${serial++}`;
  state.players[player].battlefield.push({
    iid,
    defId,
    tapped: false,
    sick: false,
    damage: 0,
    buffs: [],
    token: false,
    doomed: false,
  });
  return iid;
};

const inHand = (state: IMatchState, player: TPlayerId, defId: string) => {
  const iid = `x${serial++}`;
  state.players[player].hand.push({ iid, defId });
  return iid;
};

const mana = (state: IMatchState, player: TPlayerId, amount: number) => {
  for (let i = 0; i < amount; i++) {
    state.players[player].resources.push({
      iid: `x${serial++}`,
      defId: 'veio-de-mana',
      tapped: false,
    });
  }
};

test('returns null when the decision is not its own', () => {
  const state = table();
  assert.equal(chooseAction(CTX, viewFor(state, 'p2')), null);
});

test('keeps 2 to 5 resources and mulligans the rest once', () => {
  const { state } = createMatch(CTX, { seed: 3, deck: DECK });
  const player = state.awaiting.player;
  const me = state.players[player];
  me.hand = [];
  for (let i = 0; i < 7; i++) inHand(state, player, 'draugr');
  assert.equal(decide(state)?.type, 'mulligan');
  me.mulligansUsed = 1;
  assert.equal(decide(state)?.type, 'keepHand');
  me.mulligansUsed = 0;
  me.hand[0].defId = 'veio-de-mana';
  me.hand[1].defId = 'veio-de-mana';
  assert.equal(decide(state)?.type, 'keepHand');
});

test('attacks with everything when that is lethal', () => {
  const state = table();
  const a = creature(state, 'p1', 'colosso-de-pedra');
  const b = creature(state, 'p1', 'zangao-soldado');
  creature(state, 'p2', 'caranguejo-cascalho');
  state.players.p2.life = 4;
  assert.deepEqual(decide(state), {
    type: 'declareAttackers',
    player: 'p1',
    iids: [a, b],
  });
});

test('burns the face for the win', () => {
  const state = table();
  const spell = inHand(state, 'p1', 'centelha-runica');
  mana(state, 'p1', 1);
  state.players.p2.life = 2;
  assert.deepEqual(decide(state), {
    type: 'castCard',
    player: 'p1',
    iid: spell,
    target: { type: 'player', player: 'p2' },
  });
});

test('removes the biggest threat', () => {
  const state = table();
  const spell = inHand(state, 'p1', 'exilio-nas-brumas');
  mana(state, 'p1', 4);
  creature(state, 'p2', 'esqueleto');
  const big = creature(state, 'p2', 'colosso-de-pedra');
  assert.deepEqual(decide(state), {
    type: 'castCard',
    player: 'p1',
    iid: spell,
    target: { type: 'creature', iid: big },
  });
});

test('holds back a defender when it would die next turn', () => {
  const state = table();
  creature(state, 'p1', 'goblin-carniceiro');
  creature(state, 'p2', 'goblin-carniceiro');
  state.players.p1.life = 3;
  assert.equal(decide(state)?.type, 'endTurn');
});

test('chump blocks rather than die, with untapped creatures only', () => {
  const state = table();
  const attacker = creature(state, 'p1', 'colosso-de-pedra');
  const tapped = creature(state, 'p2', 'draugr');
  state.players.p2.battlefield.find((c) => c.iid === tapped)!.tapped = true;
  const chump = creature(state, 'p2', 'esqueleto');
  state.players.p2.life = 6;
  state.attackers = [attacker];
  state.awaiting = { player: 'p2', kind: 'blockers' };
  assert.deepEqual(decide(state), {
    type: 'declareBlockers',
    player: 'p2',
    blocks: { [attacker]: [chump] },
  });
});

test('never decks itself with a draw effect', () => {
  const state = table();
  inHand(state, 'p1', 'boato-de-balcao');
  mana(state, 'p1', 3);
  state.players.p1.deck = [];
  assert.equal(decide(state)?.type, 'endTurn');
});

test('is legal, deterministic and blind to hidden information', () => {
  let checked = 0;
  for (let seed = 1; seed <= 60; seed++) {
    let { state } = createMatch(CTX, { seed, deck: DECK });
    while (state.awaiting.kind !== 'over') {
      const player = state.awaiting.player;
      const action = decide(state)!;
      assert.equal(checkAction(CTX, state, action), null);
      assert.deepEqual(decide(state), action);

      // Same view, different rival hand and deck orders.
      const other = structuredClone(state);
      const rival = other.players[opponentOf(player)];
      const hidden = [...rival.hand, ...rival.deck].reverse();
      rival.hand = hidden.slice(0, rival.hand.length);
      rival.deck = hidden.slice(rival.hand.length);
      other.players[player].deck.reverse();
      other.rng ^= 12345;
      assert.deepEqual(decide(other), action);
      checked++;

      state = apply(state, action);
    }
  }
  assert.ok(checked > 1000);
});
