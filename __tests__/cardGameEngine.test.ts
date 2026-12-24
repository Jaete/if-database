import assert from 'node:assert/strict';
import { CARDS, DECK } from '../lib/cardGame/cards/placeholder';
import { applyAction, createMatch } from '../lib/cardGame/engine';
import { getLegal } from '../lib/cardGame/legal';
import { describeEvent } from '../lib/cardGame/logText';
import { opponentOf, RULES } from '../lib/cardGame/rules';
import { getStats } from '../lib/cardGame/stats';
import type {
  ICardDef,
  ICtx,
  IFrame,
  IMatchState,
  TAction,
  TEvent,
  TPlayerId,
  TReason,
} from '../lib/cardGame/types';
import { viewFor } from '../lib/cardGame/view';

const test = (name: string, fn: () => void) => {
  fn();
  console.log(`ok - ${name}`);
};

const CTX: ICtx = { cards: CARDS, rules: RULES };
const start = (seed = 1, ctx = CTX) => createMatch(ctx, { seed, deck: DECK });

type TActionBody = TAction extends infer A
  ? A extends TAction
    ? Omit<A, 'player'> & { player?: TPlayerId }
    : never
  : never;

const act = (state: IMatchState, body: TActionBody, ctx = CTX) => {
  const action = { player: state.awaiting.player, ...body } as TAction;
  const result = applyAction(ctx, state, action);
  assert.ok(result.ok, `${action.type}: ${!result.ok && result.reason}`);
  return result;
};

const refused = (
  state: IMatchState,
  body: TActionBody,
  reason: TReason,
  ctx = CTX
) => {
  const action = { player: state.awaiting.player, ...body } as TAction;
  const before = JSON.stringify(state);
  const result = applyAction(ctx, state, action);
  assert.deepEqual(result, { ok: false, reason });
  assert.equal(JSON.stringify(state), before);
};

/** A match on p1's main phase with an empty table and empty hands. */
const table = (): IMatchState => {
  let { state } = start();
  state = act(state, { type: 'keepHand' }).state;
  state = act(state, { type: 'keepHand' }).state;
  state.active = 'p1';
  state.starter = 'p1';
  state.awaiting = { player: 'p1', kind: 'main' };
  Object.values(state.players).forEach((player) => {
    player.deck.push(...player.hand.splice(0));
  });
  return state;
};

let serial = 0;
const card = (
  state: IMatchState,
  player: TPlayerId,
  defId: string,
  extra: { sick?: boolean; tapped?: boolean } = {}
) => {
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
    ...extra,
  });
  return iid;
};

const inHand = (state: IMatchState, player: TPlayerId, defId: string) => {
  const iid = `h${serial++}`;
  state.players[player].hand.push({ iid, defId });
  return iid;
};

const mana = (state: IMatchState, player: TPlayerId, amount = 6) => {
  for (let i = 0; i < amount; i++) {
    state.players[player].resources.push({
      iid: `m${serial++}`,
      defId: 'veio-de-mana',
      tapped: false,
    });
  }
};

const events = (frames: IFrame[]): TEvent['type'][] =>
  frames.map((f) => f.event.type);
const onTable = (state: IMatchState, player: TPlayerId) =>
  state.players[player].battlefield;

const cast = (
  state: IMatchState,
  defId: string,
  target?: Extract<TAction, { type: 'castCard' }>['target'],
  ctx = CTX
) => {
  mana(state, 'p1');
  const iid = inHand(state, 'p1', defId);
  return { iid, ...act(state, { type: 'castCard', iid, target }, ctx) };
};

const attack = (
  state: IMatchState,
  iids: string[],
  blocks: Record<string, string[]> = {}
) => {
  const declared = act(state, { type: 'declareAttackers', iids });
  if (declared.state.awaiting.kind !== 'blockers') return declared;
  const done = act(declared.state, { type: 'declareBlockers', blocks });
  return { ...done, frames: [...declared.frames, ...done.frames] };
};

test('setup: hands, life, seed determinism', () => {
  const a = start(7);
  assert.deepEqual(a, start(7));
  assert.notDeepEqual(a.state, start(8).state);
  const starters = new Set(
    Array.from({ length: 20 }, (_, i) => start(i).state.starter)
  );
  assert.equal(starters.size, 2);
  Object.values(a.state.players).forEach((player) => {
    assert.equal(player.hand.length, 7);
    assert.equal(player.deck.length, 33);
    assert.equal(player.life, 20);
  });
  assert.deepEqual(a.state.awaiting, {
    player: a.state.starter,
    kind: 'mulligan',
  });
  assert.deepEqual(JSON.parse(JSON.stringify(a.state)), a.state);
});

test('one mulligan, then starter skips the first draw', () => {
  let { state } = start(3);
  const starter = state.starter;
  state = act(state, { type: 'mulligan' }).state;
  assert.equal(state.players[starter].hand.length, 7);
  refused(state, { type: 'mulligan' }, 'noMulligan');
  refused(state, { type: 'endTurn' }, 'wrongPhase');
  refused(
    state,
    { type: 'keepHand', player: opponentOf(starter) },
    'notYourTurn'
  );
  state = act(state, { type: 'keepHand' }).state;
  state = act(state, { type: 'keepHand' }).state;
  assert.equal(state.turn, 1);
  assert.equal(state.players[starter].hand.length, 7);
  state = act(state, { type: 'endTurn' }).state;
  if (state.awaiting.kind === 'discard') assert.fail();
  assert.equal(state.players[opponentOf(starter)].hand.length, 8);
});

test('one resource per turn, automatic payment, untap on own turn', () => {
  let state = table();
  const first = inHand(state, 'p1', 'veio-de-mana');
  const second = inHand(state, 'p1', 'veio-de-mana');
  const wolf = inHand(state, 'p1', 'lobo-miragem');
  refused(state, { type: 'castCard', iid: wolf }, 'notEnoughMana');
  refused(state, { type: 'castCard', iid: first }, 'isResource');
  refused(state, { type: 'playResource', iid: wolf }, 'notAResource');
  refused(state, { type: 'playResource', iid: 'nope' }, 'notInHand');
  state = act(state, { type: 'playResource', iid: first }).state;
  refused(
    state,
    { type: 'playResource', iid: second },
    'resourceAlreadyPlayed'
  );
  const skeleton = inHand(state, 'p1', 'esqueleto');
  state = act(state, { type: 'castCard', iid: skeleton }).state;
  assert.equal(state.players.p1.resources[0].tapped, true);
  state = act(state, { type: 'endTurn' }).state;
  state = act(state, { type: 'endTurn' }).state;
  if (state.awaiting.kind === 'discard') assert.fail();
  assert.equal(state.players.p1.resources[0].tapped, false);
});

test('board limit: casting refused, extra tokens do not enter', () => {
  const state = table();
  for (let i = 0; i < 6; i++) card(state, 'p1', 'draugr');
  const { state: next } = cast(state, 'lorde-goblin');
  assert.equal(onTable(next, 'p1').length, 7);
  mana(next, 'p1');
  const iid = inHand(next, 'p1', 'esqueleto');
  refused(next, { type: 'castCard', iid }, 'boardFull');
});

test('summoning sickness, Ímpeto and tapping', () => {
  const state = table();
  const sick = card(state, 'p1', 'draugr', { sick: true });
  const hasty = card(state, 'p1', 'salamancer', { sick: true });
  refused(state, { type: 'declareAttackers', iids: [sick] }, 'summoningSick');
  refused(state, { type: 'declareAttackers', iids: [] }, 'noAttackers');
  refused(
    state,
    { type: 'declareAttackers', iids: [hasty, hasty] },
    'duplicate'
  );
  assert.deepEqual(getLegal(CTX, state, 'p1').attackers, [hasty]);
  const { state: next } = attack(state, [hasty]);
  assert.equal(next.players.p2.life, 18);
  assert.equal(onTable(next, 'p1')[1].tapped, true);
  assert.equal(next.step, 'main2');
  refused(next, { type: 'declareAttackers', iids: [sick] }, 'alreadyAttacked');
});

test('Vigília does not tap', () => {
  const state = table();
  const draugr = card(state, 'p1', 'draugr');
  const { state: next } = attack(state, [draugr]);
  assert.equal(onTable(next, 'p1')[0].tapped, false);
});

test('Voo: only flyers block flyers; tapped cannot block', () => {
  const state = table();
  const bee = card(state, 'p1', 'zangao-soldado');
  const skeleton = card(state, 'p1', 'esqueleto');
  const ground = card(state, 'p2', 'draugr');
  const wyvern = card(state, 'p2', 'wyvern-executor');
  const tapped = card(state, 'p2', 'goblin-carniceiro', { tapped: true });
  const declared = act(state, {
    type: 'declareAttackers',
    iids: [bee, skeleton],
  }).state;
  assert.deepEqual(declared.awaiting, { player: 'p2', kind: 'blockers' });
  assert.deepEqual(getLegal(CTX, declared, 'p2').blocks, {
    [bee]: [wyvern],
    [skeleton]: [ground, wyvern],
  });
  const block = (blocks: Record<string, string[]>): TActionBody => ({
    type: 'declareBlockers',
    blocks,
  });
  refused(declared, block({ [bee]: [ground] }), 'cannotBlockFlying');
  refused(declared, block({ [skeleton]: [tapped] }), 'tapped');
  refused(declared, block({ [skeleton]: [ground, wyvern] }), 'tooManyBlockers');
  refused(
    declared,
    block({ [skeleton]: [wyvern], [bee]: [wyvern] }),
    'duplicate'
  );
  refused(declared, block({ nope: [ground] }), 'notAttacking');
  act(declared, block({ [bee]: [wyvern] }));
});

test('damage is simultaneous; blocked attacker does not hit the player', () => {
  const state = table();
  const a = card(state, 'p1', 'goblin-carniceiro');
  const b = card(state, 'p2', 'goblin-carniceiro');
  const { state: next, frames } = attack(state, [a], { [a]: [b] });
  assert.equal(onTable(next, 'p1').length + onTable(next, 'p2').length, 0);
  assert.equal(next.players.p2.life, 20);
  assert.equal(next.players.p1.graveyard.length, 1);
  assert.deepEqual(events(frames), [
    'attackersDeclared',
    'blockersDeclared',
    'damageDealt',
    'damageDealt',
    'creatureDied',
    'creatureDied',
  ]);
});

test('Atropelar sends the excess to the player', () => {
  const state = table();
  const giant = card(state, 'p1', 'colosso-de-pedra');
  const bee = card(state, 'p2', 'caranguejo-cascalho');
  onTable(state, 'p2')[0].damage = 1;
  const { state: next } = attack(state, [giant], { [giant]: [bee] });
  assert.equal(next.players.p2.life, 17);
});

test('damage and temporary buffs end with the turn', () => {
  const state = table();
  const crab = card(state, 'p1', 'caranguejo-cascalho');
  onTable(state, 'p1')[0].damage = 2;
  const target = { type: 'creature', iid: crab } as const;
  let { state: next } = cast(state, 'bravura-de-taverna', target);
  const stats = getStats(CARDS, onTable(next, 'p1')[0]);
  assert.deepEqual(
    [stats.attack, stats.health, stats.remaining, stats.keywords],
    [3, 6, 4, ['trample']]
  );
  next = act(next, { type: 'endTurn' }).state;
  const after = onTable(next, 'p1')[0];
  assert.deepEqual([after.damage, after.buffs], [0, []]);
});

test('spells: damage, heal, draw, destroy and their targets', () => {
  const state = table();
  const enemy = card(state, 'p2', 'goblin-carniceiro');
  const target = { type: 'creature', iid: enemy } as const;

  const face = cast(structuredClone(state), 'centelha-runica', {
    type: 'player',
    player: 'p2',
  });
  assert.equal(face.state.players.p2.life, 18);
  assert.equal(face.state.players.p1.graveyard.length, 1);

  const spear = cast(structuredClone(state), 'lanca-de-brasa', target);
  assert.equal(onTable(spear.state, 'p2').length, 0);

  const exile = cast(structuredClone(state), 'exilio-nas-brumas', target);
  assert.equal(onTable(exile.state, 'p2').length, 0);

  const mead = cast(structuredClone(state), 'gole-de-hidromel');
  assert.equal(mead.state.players.p1.life, 24);

  const rumor = cast(structuredClone(state), 'boato-de-balcao');
  assert.equal(rumor.state.players.p1.hand.length, 2);

  const s = structuredClone(state);
  mana(s, 'p1');
  const bolt = inHand(s, 'p1', 'lanca-de-brasa');
  const mist = inHand(s, 'p1', 'gole-de-hidromel');
  refused(s, { type: 'castCard', iid: bolt }, 'targetRequired');
  refused(
    s,
    {
      type: 'castCard',
      iid: bolt,
      target: { type: 'player', player: 'p2' },
    },
    'invalidTarget'
  );
  refused(s, { type: 'castCard', iid: mist, target }, 'unexpectedTarget');
  onTable(s, 'p2').length = 0;
  refused(s, { type: 'castCard', iid: bolt }, 'noValidTarget');
});

test('enter, death and attack triggers', () => {
  const spirit = cast(table(), 'espirito-trapaceiro');
  assert.equal(spirit.state.players.p1.hand.length, 1);

  const lord = cast(table(), 'lorde-goblin');
  assert.equal(onTable(lord.state, 'p1').length, 3);
  assert.equal(
    events(lord.frames).filter((e) => e === 'creatureEntered').length,
    3
  );

  const state = table();
  const skeleton = card(state, 'p2', 'esqueleto');
  const { state: next } = cast(state, 'centelha-runica', {
    type: 'creature',
    iid: skeleton,
  });
  assert.equal(next.players.p1.life, 19);

  const horn: ICardDef = {
    ...CARDS.draugr,
    id: 'horn',
    triggers: [
      {
        on: 'attack',
        effects: [{ kind: 'damage', amount: 2, target: 'opponent' }],
      },
    ],
  };
  const ctx = { ...CTX, cards: { ...CARDS, horn } };
  const s = table();
  const iid = card(s, 'p1', 'horn');
  const result = act(s, { type: 'declareAttackers', iids: [iid] }, ctx);
  assert.equal(result.state.players.p2.life, 15);
});

test('dead tokens vanish', () => {
  let { state } = cast(table(), 'lorde-goblin');
  const token = onTable(state, 'p1')[1].iid;
  state = cast(state, 'centelha-runica', {
    type: 'creature',
    iid: token,
  }).state;
  assert.equal(onTable(state, 'p1').length, 2);
  assert.equal(state.players.p1.graveyard.length, 1);
});

test('discard down to 7 before the turn passes', () => {
  let state = table();
  const iids = Array.from({ length: 9 }, () => inHand(state, 'p1', 'draugr'));
  state = act(state, { type: 'endTurn' }).state;
  assert.deepEqual(state.awaiting, { player: 'p1', kind: 'discard' });
  assert.equal(getLegal(CTX, state, 'p1').discardCount, 2);
  refused(state, { type: 'discard', iids: [iids[0]] }, 'wrongDiscardCount');
  refused(state, { type: 'discard', iids: [iids[0], iids[0]] }, 'duplicate');
  refused(state, { type: 'discard', iids: [iids[0], 'no'] }, 'notInHand');
  state = act(state, { type: 'discard', iids: iids.slice(0, 2) }).state;
  assert.equal(state.players.p1.hand.length, 7);
  assert.equal(state.active, 'p2');
});

test('end by life, empty deck, concede and draw', () => {
  const lethal = table();
  lethal.players.p2.life = 2;
  const bee = card(lethal, 'p1', 'zangao-soldado');
  const won = attack(lethal, [bee]).state;
  assert.deepEqual([won.winner, won.endReason], ['p1', 'life']);
  assert.equal(won.awaiting.kind, 'over');
  refused(won, { type: 'endTurn' }, 'matchOver');
  refused(won, { type: 'concede' }, 'matchOver');

  const empty = table();
  empty.players.p2.deck = [];
  const out = act(empty, { type: 'endTurn' }).state;
  assert.deepEqual([out.winner, out.endReason], ['p1', 'deckOut']);

  const quit = act(table(), { type: 'concede', player: 'p2' }).state;
  assert.deepEqual([quit.winner, quit.endReason], ['p1', 'concede']);

  const blast: ICardDef = {
    ...CARDS['centelha-runica'],
    id: 'blast',
    onCast: [
      { kind: 'damage', amount: 30, target: 'you' },
      { kind: 'damage', amount: 30, target: 'opponent' },
    ],
  };
  const ctx = { ...CTX, cards: { ...CARDS, blast } };
  assert.equal(cast(table(), 'blast', undefined, ctx).state.winner, 'draw');
});

test('endless chains stop with a clear error', () => {
  const loop: ICardDef = {
    ...CARDS.draugr,
    id: 'loop',
    triggers: [
      { on: 'enter', effects: [{ kind: 'destroy', target: 'self' }] },
      {
        on: 'death',
        effects: [{ kind: 'summon', cardId: 'loop', amount: 1 }],
      },
    ],
  };
  const ctx = { ...CTX, cards: { ...CARDS, loop } };
  assert.throws(
    () => cast(table(), 'loop', undefined, ctx),
    /Effect queue limit/
  );
});

test('frames carry snapshots and can be turned off', () => {
  const state = table();
  const { frames, state: after } = cast(state, 'lorde-goblin');
  assert.equal(frames[0].state.players.p1.battlefield.length, 0);
  assert.equal(after.players.p1.battlefield.length, 3);
  const quiet = { ...CTX, recordFrames: false };
  assert.deepEqual(start(1, quiet).frames, []);
});

test('view hides the other hand, both decks and the rng', () => {
  const { state } = start(5);
  const view = viewFor(state, 'p1');
  assert.equal(view.players.p1.hand.length, 7);
  assert.deepEqual(view.players.p2.hand, []);
  assert.equal(view.players.p2.handCount, 7);
  assert.equal(view.players.p2.deckCount, 33);
  const json = JSON.stringify(view);
  state.players.p2.hand.concat(state.players.p1.deck).forEach((hidden) => {
    assert.ok(!json.includes(`"${hidden.iid}"`));
  });
  assert.ok(!('rng' in view) && !('deck' in view.players.p1));
});

test('log lines in pt-BR hide the opponent draw', () => {
  const options = { cards: CARDS, viewer: 'p1' } as const;
  assert.equal(
    describeEvent(
      { type: 'cardDrawn', player: 'p2', iid: 'c1', defId: 'draugr' },
      options
    ),
    'O Encapuzado compra uma carta.'
  );
  assert.equal(
    describeEvent(
      {
        type: 'damageDealt',
        source: { iid: 'c1', defId: 'draugr', controller: 'p1' },
        target: { type: 'player', player: 'p2' },
        amount: 3,
        before: 20,
        after: 17,
      },
      options
    ),
    'Draugr causa 3 de dano ao Encapuzado.'
  );
});

test('damage dealt to a player is summed, and healing does not undo it', () => {
  const state = table();
  const attacker = card(state, 'p1', 'lorde-goblin');
  const power = getStats(CARDS, state.players.p1.battlefield[0]).attack;
  const after = attack(state, [attacker]).state;
  assert.equal(after.players.p2.damageTaken, power);
  after.players.p2.life = RULES.startingLife;
  assert.equal(viewFor(after, 'p1').players.p2.damageTaken, power);
  assert.equal(after.players.p1.damageTaken, 0);
});
