import assert from 'node:assert/strict';
import { chooseAction } from '../lib/cardGame/bot';
import { CARDS, DECK } from '../lib/cardGame/cards/placeholder';
import { createController } from '../lib/cardGame/controller';
import type {
  IClock,
  IController,
  TPlayerAction,
} from '../lib/cardGame/controller';
import { RULES } from '../lib/cardGame/rules';
import type { ICtx } from '../lib/cardGame/types';

const test = (name: string, fn: () => void) => {
  fn();
  console.log(`ok - ${name}`);
};

const CTX: ICtx = { cards: CARDS, rules: RULES };

const fakeClock = () => {
  const timers = new Map<number, { fn: () => void; ms: number }>();
  let next = 1;
  const clock: IClock = {
    setTimeout: (fn, ms) => {
      timers.set(next, { fn, ms });
      return next++;
    },
    clearTimeout: (handle) => void timers.delete(handle as number),
  };
  const tick = () => {
    const entry = timers.entries().next().value;
    assert.ok(entry, 'nothing scheduled');
    timers.delete(entry[0]);
    entry[1].fn();
  };
  return { clock, timers, tick };
};

const setup = (seed = 1) => {
  const fake = fakeClock();
  const controller = createController({
    ctx: CTX,
    deck: DECK,
    seed,
    clock: fake.clock,
  });
  return { ...fake, controller };
};

/** Runs timers until it is the human's turn to decide (or the match ends). */
const run = (controller: IController, tick: () => void) => {
  let ticks = 0;
  while (controller.getSnapshot().busy) {
    assert.ok(++ticks < 500, 'stuck');
    tick();
  }
};

const humanAction = (controller: IController): TPlayerAction => {
  const action = chooseAction(CTX, controller.getSnapshot().view);
  assert.ok(action);
  const body: Record<string, unknown> = { ...action };
  delete body.player;
  return body as TPlayerAction;
};

test('the snapshot is stable until something changes', () => {
  const { controller, timers, tick } = setup();
  const first = controller.getSnapshot();
  assert.equal(controller.getSnapshot(), first);
  assert.equal(timers.size, 0, 'no timers without subscribers');
  controller.subscribe(() => {});
  assert.equal(controller.getSnapshot(), first);
  tick();
  assert.notEqual(controller.getSnapshot(), first);
});

test('resubscribing and dispose never duplicate or lose the timer', () => {
  const { controller, timers, tick } = setup();
  const listener = () => {};
  controller.subscribe(listener)();
  assert.equal(timers.size, 0);
  controller.subscribe(listener);
  controller.subscribe(() => {});
  assert.equal(timers.size, 1);
  controller.dispose();
  assert.equal(timers.size, 0);
  controller.subscribe(listener);
  assert.equal(timers.size, 1);
  run(controller, tick);
});

test('input is locked while animating', () => {
  const { controller, tick } = setup();
  controller.subscribe(() => {});
  assert.equal(controller.getSnapshot().busy, true);
  assert.equal(controller.getSnapshot().legal, null);
  assert.deepEqual(controller.dispatch({ type: 'keepHand' }), {
    ok: false,
    reason: 'busy',
  });
  run(controller, tick);
  const snapshot = controller.getSnapshot();
  assert.equal(snapshot.legal?.decision, 'mulligan');
  assert.equal(snapshot.event, null);
  assert.deepEqual(controller.dispatch({ type: 'endTurn' }), {
    ok: false,
    reason: 'wrongPhase',
  });
  assert.equal(controller.getSnapshot(), snapshot);
});

test('a whole match plays with one timer and no hidden information', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const { controller, timers, tick } = setup(seed);
    controller.subscribe(() => {
      const { view, event } = controller.getSnapshot();
      assert.equal(view.you, 'p1');
      assert.equal(view.players.p2.hand.length, 0);
      if (event?.type === 'cardDrawn' && event.player === 'p2') {
        assert.equal(event.defId, '');
      }
      assert.ok(timers.size <= 1);
    });
    let actions = 0;
    run(controller, tick);
    while (controller.getSnapshot().view.awaiting.kind !== 'over') {
      assert.ok(++actions < 500);
      assert.deepEqual(controller.dispatch(humanAction(controller)), {
        ok: true,
      });
      run(controller, tick);
    }
    const end = controller.getSnapshot();
    assert.equal(timers.size, 0);
    assert.equal(end.legal, null);
    assert.ok(end.log.length > 10);
    assert.equal(new Set(end.log.map((l) => l.id)).size, end.log.length);
  }
});

test('skip reaches the same decisions without the clock', () => {
  const { controller, timers } = setup(2);
  const slow = setup(2);
  controller.subscribe(() => {});
  slow.controller.subscribe(() => {});
  let actions = 0;
  const skipAll = () => {
    let skips = 0;
    while (controller.getSnapshot().busy) {
      assert.ok(++skips < 200);
      controller.skip();
    }
  };
  skipAll();
  run(slow.controller, slow.tick);
  while (controller.getSnapshot().view.awaiting.kind !== 'over') {
    assert.ok(++actions < 500);
    controller.dispatch(humanAction(controller));
    slow.controller.dispatch(humanAction(slow.controller));
    skipAll();
    run(slow.controller, slow.tick);
    assert.deepEqual(
      controller.getSnapshot().view,
      slow.controller.getSnapshot().view
    );
  }
  assert.deepEqual(
    controller.getSnapshot().log.map((l) => l.text),
    slow.controller.getSnapshot().log.map((l) => l.text)
  );
  assert.equal(timers.size, 0);
});

test('concede works while busy, rematch starts over', () => {
  const { controller, timers, tick } = setup();
  controller.subscribe(() => {});
  assert.deepEqual(controller.dispatch({ type: 'concede' }), { ok: true });
  run(controller, tick);
  assert.equal(controller.getSnapshot().view.winner, 'p2');
  assert.deepEqual(controller.dispatch({ type: 'concede' }), {
    ok: false,
    reason: 'matchOver',
  });

  controller.rematch(9);
  const snapshot = controller.getSnapshot();
  assert.equal(snapshot.matchId, 2);
  assert.equal(snapshot.seed, 9);
  assert.equal(snapshot.view.winner, null);
  assert.equal(snapshot.log.length, 1);
  assert.equal(timers.size, 1);
});
