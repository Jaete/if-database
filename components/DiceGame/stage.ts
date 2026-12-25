/**
 * Everything that moves on the table: the 3D dice and the cup. Writes styles
 * straight to the elements, frame by frame, so React never touches them.
 */
import {
  hasDiceSfx,
  playDiceSfx,
  playImpact,
  primeDiceAudio,
} from '@/lib/diceGame/audio';
import type { IDirector, TDiceSound } from '@/lib/diceGame/controller';
import type { TDiceSfx } from '@/lib/diceGame/sfxFiles';
import type { IMatch, TSide } from '@/lib/diceGame/engine';
import { FACE_NORMALS, topFace } from '@/lib/diceGame/faces';
import type { IImpact } from '@/lib/diceGame/physics';
import { sheetSounds, type SoundId } from '@/lib/sheetSounds';
import { DIE_SIZE as SIZE, WIDE, type IGeometry, type TArea } from './geometry';
import type { TPoint } from './layout';

type TVec = [number, number, number];
type TMat = number[][];

const TILT = 0.38;
const H = Math.PI / 2;

const mul = (a: TMat, b: TMat): TMat =>
  a.map((row, i) =>
    row.map((_, j) => a[i][0] * b[0][j] + a[i][1] * b[1][j] + a[i][2] * b[2][j])
  );

const rot = ([x, y, z]: TVec, a: number): TMat => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const t = 1 - c;
  return [
    [t * x * x + c, t * x * y - s * z, t * x * z + s * y],
    [t * x * y + s * z, t * y * y + c, t * y * z - s * x],
    [t * x * z - s * y, t * y * z + s * x, t * z * z + c],
  ];
};

const X: TVec = [1, 0, 0];
const Y: TVec = [0, 1, 0];
const Z: TVec = [0, 0, 1];

// Orientation that leaves each value up, and the normal of each face.
const TOP: Record<number, TMat> = {
  1: rot(X, 0),
  6: rot(X, 2 * H),
  2: rot(X, H),
  5: rot(X, -H),
  3: rot(Y, -H),
  4: rot(Y, H),
};
const TILTED = rot(X, TILT);

// The throw has no sound of its own here: each die is heard as it hits.
const SOUND: Record<Exclude<TDiceSound, 'pour'>, SoundId> = {
  select: 'pick',
  bank: 'smallBell',
  bust: 'unpick',
  win: 'dieBell',
  lose: 'unpick',
  six: 'dieBell',
  turn: 'pick',
  nope: 'unpick',
};

/** The file that stands in for each cue, when it exists. */
const SFX_FILE: Partial<Record<TDiceSound, TDiceSfx>> = {
  pour: 'virar',
  select: 'separar',
  bank: 'sino',
  bust: 'estouro',
  six: 'seis',
  win: 'vitoria',
  lose: 'derrota',
};

/** How far a repeated recording drifts in pitch and volume, either way. */
const JITTER: Partial<Record<TDiceSfx, number>> = {
  chacoalhar: 0.1,
  separar: 0.04,
};

/** False without the file. */
const playFile = (name: TDiceSfx, gain = 1) => {
  const by = JITTER[name] ?? 0;
  const vary = () => 1 + (Math.random() * 2 - 1) * by;
  return playDiceSfx(name, gain * vary(), vary());
};

/** The dice rattling in the cup: the file, or the impacts that make it up. */
const rattle = (strength: number, synth: () => void) => {
  if (!playFile('chacoalhar', Math.min(1, strength))) synth();
};

const eo = (u: number) => 1 - (1 - u) ** 3;
const eio = (u: number) => (u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2);
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

interface IBody {
  el: HTMLElement | null;
  value: number;
  x: number;
  y: number;
  z: number;
  sc: number;
  yaw: number;
  R: TMat;
}

type TPose = Partial<Pick<IBody, 'x' | 'y' | 'z' | 'sc' | 'yaw'>>;

/** `d.z` is in die-sized units of 74, whatever the size on the table. */
const paint = (d: IBody, table: IGeometry) => {
  const { el, R } = d;
  if (!el) return;
  const M = mul(TILTED, R);
  const k = table.die() / SIZE;
  el.style.transform = `translate(${d.x}px,${d.y - d.z * 0.55 * k}px) scale(${d.sc * k * (1 + d.z / 800)})`;
  el.style.zIndex = String(table.zBase + Math.round(d.y / 8));
  const cube = el.querySelector<HTMLElement>('[data-part="cube"]');
  if (cube) {
    const cells = [0, 1, 2].map(
      (j) =>
        `${M[0][j].toFixed(4)},${M[1][j].toFixed(4)},${M[2][j].toFixed(4)},0`
    );
    cube.style.transform = `matrix3d(${cells.join()},0,0,0,1)`;
  }
  const shadow = el.querySelector<HTMLElement>('[data-part="shadow"]');
  if (shadow) {
    shadow.style.transform = `translate(${7 + d.z * 0.25}px,${13 + d.z * 0.75}px) rotate(${d.yaw}rad)`;
    shadow.style.opacity = String(Math.max(0.25, 1 - d.z / 140));
  }
  // Light from the upper left: darker the further a face turns away.
  el.querySelectorAll('[data-part="shade"]').forEach((shade, i) => {
    const n = FACE_NORMALS[i];
    const along = (row: number[]) =>
      row[0] * n[0] + row[1] * n[1] + row[2] * n[2];
    const lit = -0.32 * along(R[0]) + 0.28 * along(R[1]) + 0.94 * along(R[2]);
    shade.setAttribute(
      'opacity',
      Math.min(0.62, Math.max(0, (0.94 - lit) * 0.6)).toFixed(3)
    );
  });
};

const settle = (d: IBody) => {
  d.R = mul(rot(Z, d.yaw), TOP[d.value]);
};

const show = (d: IBody, on: boolean) => {
  if (d.el) d.el.style.visibility = on ? 'visible' : 'hidden';
};

/** Where the scripted die touches the felt, as a share of its roll. */
const BOUNCES = [1, 2, 3].map((k) => ({
  u: (k * Math.PI) / 10.5,
  strength: 1 / k,
}));

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

const secure = () => {
  const buffer = new Uint32Array(1);
  crypto.getRandomValues(buffer);
  return buffer[0] / 4294967296;
};

/** Turn about the table's normal of a die showing `value`. */
const yawOf = (R: TMat, value: number) => {
  const flat = TOP[value];
  // R times the transpose of the resting orientation; only column 0 is needed.
  const cell = (i: number) =>
    R[i][0] * flat[0][0] + R[i][1] * flat[0][1] + R[i][2] * flat[0][2];
  return Math.atan2(cell(1), cell(0));
};

type TPhysics = typeof import('@/lib/diceGame/physics');

const hear = (impacts: IImpact[], level: number) =>
  impacts.forEach(({ kind, speed }) =>
    playImpact(kind === 'die' ? 'clack' : 'knock', (speed / 12) * level)
  );

/** A die rolls without slipping to a known face: angle left = distance left. */
const plan = (
  d: IBody,
  table: IGeometry,
  from: TPoint,
  to: TPoint,
  side: TSide,
  dir: number,
  index: number
) => {
  const dist = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const { wall, short, chance, pace } = table.bounce(from, to, side, dir);
  const points =
    dist < short || Math.random() < chance ? [from, wall, to] : [from, to];
  const segments = points.slice(1).map((b, k) => {
    const a = points[k];
    const l = Math.max(1, Math.hypot(b[0] - a[0], b[1] - a[1]));
    return { b, l, d: [(b[0] - a[0]) / l, (b[1] - a[1]) / l] };
  });
  const length = segments.reduce((n, s) => n + s.l, 0);
  const end = segments[segments.length - 1];
  const bounced = segments.length > 1;
  d.yaw =
    Math.atan2(end.d[1], end.d[0]) +
    H * Math.floor(Math.random() * 4) +
    rnd(-0.42, 0.42);
  const final = mul(rot(Z, d.yaw), TOP[d.value]);
  const axis = (s: (typeof segments)[number]): TVec => [-s.d[1], s.d[0], 0];
  const edge = table.die();
  const k = H / edge;
  const spin = rnd(-1.2, 1.2);

  return {
    duration: 780 + length * pace + rnd(0, 160),
    wait: index * 48,
    /** Share of the roll at which the die reaches the rim, if it does. */
    wall: bounced ? 1 - (end.l / length) ** (1 / 1.75) : null,
    at(u: number) {
      const w = 1 - u;
      const rest = length * w ** 1.75;
      let z = 62 * w ** 2.4 * Math.abs(Math.sin(u * 10.5));
      if (u < 0.14) z += 46 * (1 - u / 0.14);
      let R: TMat;
      let at: number[];
      if (rest <= end.l || segments.length === 1) {
        let a = rest;
        if (a < edge) {
          const q = a / edge;
          a = edge * lerp(q, q * q * (3 - 2 * q), 0.9);
        }
        at = [end.b[0] - end.d[0] * rest, end.b[1] - end.d[1] * rest];
        R = mul(rot(axis(end), -a * k), final);
      } else {
        const first = segments[0];
        const q = rest - end.l;
        at = [first.b[0] - first.d[0] * q, first.b[1] - first.d[1] * q];
        R = mul(
          rot(axis(first), -q * k),
          mul(rot(axis(end), -end.l * k), final)
        );
      }
      d.R = mul(rot(Z, spin * w * w), R);
      [d.x, d.y] = at;
      d.sc = Math.min(1, 0.8 + u * 2);
      const tallness =
        Math.abs(d.R[2][0]) + Math.abs(d.R[2][1]) + Math.abs(d.R[2][2]);
      d.z = z + (SIZE / 2) * (tallness - 1);
      paint(d, table);
    },
  };
};

export const createStage = () => {
  const dice: IBody[] = Array.from({ length: 6 }, () => ({
    el: null,
    value: 1,
    x: 800,
    y: 780,
    z: 0,
    sc: 1,
    yaw: 0,
    R: TOP[1],
  }));
  const cup = { x: 800, y: 783, r: 0, sc: 1 };
  const hold = { down: false, x: 800, y: 700 };
  let cupEl: HTMLElement | null = null;
  let tableEl: HTMLElement | null = null;
  let table: IGeometry = WIDE;
  /** Felt area the resting dice were placed on. */
  let placed: TArea = WIDE.area();
  let inCup = 6;
  let run = 0;
  let rate = 1;
  let onCup: (count: number) => void = () => {};
  let wanted = false;
  let library: TPhysics | null = null;
  /** Set for the throw in progress when its dice are simulated. */
  let physics: TPhysics | null = null;
  const hand = { power: 1, aim: 0 };
  let peeks: { el: Element; home: string }[] = [];

  const restPeeks = () => {
    peeks.forEach(({ el, home }) => el.setAttribute('transform', home));
    peeks = [];
  };

  /** Runs `frame` with the seconds since the last one until it returns true. */
  const loop = (frame: (dt: number, elapsed: number) => boolean) =>
    new Promise<void>((done, fail) => {
      const mine = run;
      let start: number | null = null;
      let prev = 0;
      const step = (t: number) => {
        if (mine !== run) return fail(cancelled());
        start ??= t;
        const dt = prev ? Math.min(0.05, (t - prev) / 1000) : 1 / 60;
        prev = t;
        if (frame(dt, t - start)) done();
        else requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });

  const still = () =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const cancelled = () => new Error('stage cancelled');

  const tween = (ms: number, frame: (u: number) => void) =>
    new Promise<void>((done, fail) => {
      const mine = run;
      const total = Math.max(1, still() ? 1 : ms * rate);
      let start: number | null = null;
      const step = (t: number) => {
        if (mine !== run) return fail(cancelled());
        start ??= t;
        const u = still() ? 1 : Math.min(1, (t - start) / total);
        frame(u);
        if (u < 1) requestAnimationFrame(step);
        else done();
      };
      requestAnimationFrame(step);
    });

  const sleep = (ms: number) =>
    new Promise<void>((done, fail) => {
      const mine = run;
      setTimeout(
        () => (mine === run ? done() : fail(cancelled())),
        still() ? 0 : ms * rate
      );
    });

  const slide = (d: IBody, to: TPose, ms: number, arc = 0, ease = eio) => {
    const from = { x: d.x, y: d.y, z: d.z, sc: d.sc, yaw: d.yaw };
    return tween(ms, (u) => {
      const k = ease(u);
      for (const key of Object.keys(to) as (keyof TPose)[]) {
        d[key] = lerp(from[key], to[key]!, k);
      }
      if (arc) d.z = lerp(from.z, to.z ?? 0, k) + Math.sin(u * Math.PI) * arc;
      settle(d);
      paint(d, table);
    });
  };

  const paintCup = (dx = 0, dy = 0, turn = cup.r) => {
    if (cupEl) {
      cupEl.style.transform = `translate(${cup.x + dx}px,${cup.y + dy}px) rotate(${turn}deg) scale(${cup.sc})`;
    }
  };

  const cupTo = (
    x: number,
    y: number,
    r: number,
    sc: number,
    ms: number,
    ease = eio
  ) => {
    const from = { ...cup };
    return tween(ms, (u) => {
      const k = ease(u);
      cup.x = lerp(from.x, x, k);
      cup.y = lerp(from.y, y, k);
      cup.r = lerp(from.r, r, k);
      cup.sc = lerp(from.sc, sc, k);
      paintCup();
    });
  };

  const home = (side: TSide, ms: number) => {
    const [x, y, sc] = table.rest(side);
    return cupTo(x, y, 0, sc, ms);
  };

  const flag = (name: 'moving' | 'held', on: boolean) =>
    cupEl?.toggleAttribute(`data-${name}`, on);

  const count = (n: number) => {
    inCup = n;
    onCup(n);
  };

  const director: IDirector = {
    reset(match: IMatch) {
      const [x, y, sc] = table.rest(match.active);
      Object.assign(cup, { x, y, r: 0, sc });
      hold.down = false;
      flag('moving', false);
      flag('held', false);
      paintCup();
      dice.forEach((d) => {
        Object.assign(d, { value: 1, x: 800, y: 780, z: 0, sc: 1, yaw: 0 });
        settle(d);
        paint(d, table);
        show(d, false);
      });
      count(match.dice.length);
    },
    cancel() {
      run++;
      restPeeks();
    },
    setRate(next) {
      rate = next;
    },
    sound(name) {
      const file = SFX_FILE[name];
      if (file && playFile(file)) return;
      if (name !== 'pour') sheetSounds.play(SOUND[name]);
    },
    select(id, on) {
      // Only a flourish: a cancelled lift needs no handling.
      slide(dice[id], { z: on ? 20 : 0 }, 140, 0, eo).catch(() => {});
    },
    async aside(match, moved) {
      const places = table.rail(match.kept, match.active).dice;
      await Promise.all(
        match.kept
          .flatMap((group) => group.ids)
          .map((id) => {
            const d = dice[id];
            const yaw = Math.round(d.yaw / H) * H;
            return slide(
              d,
              { ...places[id], z: 0, sc: table.railScale(), yaw },
              380,
              moved.includes(id) ? 46 : 0
            );
          })
      );
    },
    async gather(side, ids) {
      flag('moving', true);
      if (!ids.length) return;
      const { x, y, sc, spread, lift } = table.gather(side);
      await cupTo(x, y, 0, sc, 240);
      await Promise.all(
        ids.map(async (id, i) => {
          await sleep(i * 42);
          const d = dice[id];
          await slide(
            d,
            { x: x + ((i % 3) - 1) * spread, y: y - lift, sc: 0.42, z: 0 },
            250,
            70,
            (u) => u * u
          );
          playImpact('clack', 0.45);
          show(d, false);
          count(inCup + 1);
        })
      );
    },
    shake(side, until) {
      if (still()) {
        physics = null;
        return sleep(0).then(() => until);
      }
      let talking = !!until;
      void until?.then(() => {
        talking = false;
      });
      physics = wanted ? library : null;
      const { at, sc: grown, hold: under } = table.shake(side);
      const edge = table.die();
      // Swings and speeds are measured against a die of 74.
      const f = edge / SIZE;
      const startSc = cup.sc;
      const min = (side === 'you' ? 620 : 820) * rate;
      restPeeks();
      const shaker = physics?.createShaker(inCup, secure);
      if (shaker && cupEl) {
        peeks = [...cupEl.querySelectorAll('[data-part="peek"]')].map((el) => ({
          el,
          home: el.getAttribute('transform') ?? '',
        }));
      }
      let last = cup.x;
      let lastY = cup.y;
      let big = 0;
      let lift = 0;
      let swing = 0;
      const was = { x: cup.x, y: cup.y, vx: 0, vy: 0 };
      let pending = 0;
      return loop((dt, elapsed) => {
        // While the button is held, the cup follows the hand.
        const free = side === 'you' && hold.down;
        const [tx, ty] = free ? under(hold.x, hold.y) : at;
        cup.x += (tx - cup.x) * 0.3;
        cup.y += (ty - cup.y) * 0.3;
        if (grown !== undefined) {
          cup.sc = lerp(startSc, grown, Math.min(1, elapsed / 200));
          cup.r = 0;
        }
        const vx = (cup.x - last) / f;
        last = cup.x;
        big = big * 0.9 + Math.abs(vx);
        lift = lift * 0.85 + ((cup.y - lastY) / f) * 0.15;
        lastY = cup.y;
        const amp =
          Math.min(1.5, 0.75 + big / 120) * Math.min(1, elapsed / 160);
        const w = elapsed * 0.034;
        const dx = Math.sin(w) * 15 * amp * f;
        const dy = Math.cos(w * 1.9) * 9 * amp * f;
        paintCup(
          dx,
          dy,
          Math.sin(w + 0.7) * 11 * amp + clamp(vx * 1.4, -28, 28)
        );
        hand.power = Math.max(
          hand.power * 0.97,
          0.85 + Math.min(0.45, big / 200)
        );
        hand.aim = clamp(lift * 0.15, -2.5, 2.5);

        // One rattle at each end of a swing, the first one at once.
        const turn = Math.floor(w / Math.PI + 0.5);
        const swung = turn !== swing || elapsed === 0;
        swing = turn;
        if (shaker) {
          const px = (cup.x + dx) / edge;
          const py = (cup.y + dy) / edge;
          const nvx = elapsed ? (px - was.x / edge) / dt : 0;
          const nvy = elapsed ? (py - was.y / edge) / dt : 0;
          const ax = elapsed ? clamp((nvx - was.vx) / dt, -90, 90) : 0;
          const ay = elapsed ? clamp((nvy - was.vy) / dt, -90, 90) : 0;
          Object.assign(was, {
            x: cup.x + dx,
            y: cup.y + dy,
            vx: nvx,
            vy: nvy,
          });
          if (swung) {
            shaker.jolt();
            rattle(0.35 * amp + 0.45, () =>
              playImpact('clack', 0.35 * amp + 0.2)
            );
          }
          pending += dt / rate;
          for (let n = 0; pending >= physics!.STEP && n < 6; n++) {
            pending -= physics!.STEP;
            const hits = shaker.step(ax, ay);
            // A recorded rattle already holds the hits inside the cup.
            if (!hasDiceSfx('chacoalhar')) hear(hits, 0.7);
          }
          peeks.forEach(({ el }, i) => {
            if (i >= inCup) return;
            const s = shaker.die(i);
            const x = 74 + s.x * 40;
            const y = 31 - s.z * 13 + s.y * 9;
            const angle = (Math.atan2(s.m[1][0], s.m[0][0]) * 180) / Math.PI;
            el.setAttribute(
              'transform',
              `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${angle.toFixed(1)}) scale(.31) translate(-50 -50)`
            );
          });
        } else if (swung) {
          rattle(0.35 * amp + 0.45, () => {
            playImpact('clack', 0.3 + 0.35 * amp);
            playImpact('knock', 0.12 * amp);
          });
        }

        if (elapsed >= min && !free && !talking) {
          cup.x += dx;
          cup.y += dy;
          return true;
        }
        return false;
      });
    },
    async pour(side, thrown) {
      flag('held', false);
      const way = table.pour(side, cup.x);
      const { dir } = way;
      const edge = table.die();
      await cupTo(way.above[0], way.above[1], dir * 16, way.sc, 190, eo);
      const engine = still() ? null : physics;
      const targets = table.spots(thrown.length);
      const tip = cupTo(
        way.tip[0],
        way.tip[1],
        -dir * 108,
        way.sc,
        210,
        (u) => u * u * (2.4 * u - 1.4)
      );
      // Still awaited below; the catch only keeps a cancel mid-pour quiet.
      tip.catch(() => {});
      await sleep(120);
      const { from } = way;
      if (engine) {
        const sim = engine.createThrow({
          count: thrown.length,
          from: [from[0] / edge, from[1] / edge],
          dir,
          felt: way.felt,
          toward: way.toward,
          // A hand that did not move (keyboard, the bot) still varies.
          power: (hand.power + secure() * 0.2) * way.power,
          aim: hand.aim,
          random: secure,
        });
        hand.power = 1;
        hand.aim = 0;
        let pending = 0;
        const tumble = loop((dt) => {
          pending += dt / rate;
          for (let n = 0; pending >= engine.STEP && n < 6; n++) {
            pending -= engine.STEP;
            hear(sim.step(), 1);
          }
          thrown.forEach(({ id }, i) => {
            const s = sim.die(i);
            if (!s) return;
            const d = dice[id];
            d.R = s.m;
            d.x = s.x * edge;
            d.y = s.y * edge;
            d.z = Math.max(0, s.z * SIZE);
            d.sc = 1;
            d.yaw = yawOf(s.m, topFace(s.m).value);
            show(d, true);
            paint(d, table);
          });
          return sim.done;
        });
        tumble.catch(() => {});
        await tip;
        restPeeks();
        count(0);
        await sleep(160);
        await Promise.all([tumble, home(side, 520)]);
        const values = sim.values();
        thrown.forEach(({ id }, i) => {
          const d = dice[id];
          d.value = values[i];
          d.z = 0;
          settle(d);
          paint(d, table);
        });
        flag('moving', false);
        return values;
      }
      targets.sort((a, b) => dir * (a[0] - b[0]));
      const rolls = thrown.map(async ({ id, value }, i) => {
        const d = dice[id];
        d.value = value;
        const [jx, jy] = way.jitter;
        const path = plan(
          d,
          table,
          [from[0] + rnd(-jx, jx), from[1] + rnd(-jy, jy)],
          targets[i],
          side,
          dir,
          i
        );
        await sleep(path.wait);
        show(d, true);
        let prev = 0;
        await tween(path.duration, (u) => {
          path.at(u);
          if (still()) return;
          BOUNCES.forEach((b) => {
            if (prev < b.u && u >= b.u) playImpact('knock', b.strength);
          });
          if (path.wall !== null && prev < path.wall && u >= path.wall) {
            playImpact('knock', 0.6);
          }
          prev = u;
        });
        if (still() && !i) playImpact('knock', 0.8);
        d.z = 0;
        d.sc = 1;
        settle(d);
        paint(d, table);
      });
      rolls.forEach((roll) => roll.catch(() => {}));
      await tip;
      restPeeks();
      count(0);
      await sleep(160);
      await Promise.all([...rolls, home(side, 520)]);
      flag('moving', false);
    },
    async cupHome(side) {
      await home(side, 650);
      flag('moving', false);
    },
  };

  const onTable = (clientX: number, clientY: number): TPoint | null => {
    if (!tableEl) return null;
    const rect = tableEl.getBoundingClientRect();
    const k = table.unit(tableEl);
    return [(clientX - rect.left) / k, (clientY - rect.top) / k];
  };

  const toTable = (clientX: number, clientY: number) => {
    const at = onTable(clientX, clientY);
    if (at) [hold.x, hold.y] = at;
  };

  /**
   * Puts whatever rests back in place: after a resize, a rotation or a change
   * of table. Dice still in flight are left to their own movement.
   */
  const relayout = (match: IMatch) => {
    if (cupEl && !cupEl.hasAttribute('data-moving')) {
      const [x, y, sc] = table.rest(match.active);
      Object.assign(cup, { x, y, sc, r: 0 });
      paintCup();
    }
    const rail = table.rail(match.kept, match.active).dice;
    const [l, t, r, b] = table.area();
    const [ol, ot, or, ob] = placed;
    const onFelt = dice.filter((_, i) => match.dice[i].where === 'felt');
    onFelt.forEach((d) => {
      d.z = match.selected.includes(dice.indexOf(d)) ? 20 : 0;
      d.x = clamp(lerp(l, r, (d.x - ol) / (or - ol || 1)), l, r);
      d.y = clamp(lerp(t, b, (d.y - ot) / (ob - ot || 1)), t, b);
    });
    // A felt of another shape may have pushed dice onto each other.
    const crowded = onFelt.some((d, i) =>
      onFelt.some(
        (o, j) => j < i && Math.hypot(d.x - o.x, d.y - o.y) < table.die()
      )
    );
    if (crowded && !cupEl?.hasAttribute('data-moving')) {
      table.spots(onFelt.length).forEach(([x, y], i) => {
        Object.assign(onFelt[i], { x, y });
      });
    }
    placed = [l, t, r, b];
    dice.forEach((d, i) => {
      const { where } = match.dice[i];
      if (where === 'cup') return;
      if (where === 'rail') {
        Object.assign(d, rail[i], { sc: table.railScale(), z: 0 });
      }
      settle(d);
      paint(d, table);
      show(d, true);
    });
  };

  return {
    director,
    attachDie: dice.map((d) => (el: HTMLElement | null) => {
      d.el = el;
    }),
    attachCup: (el: HTMLElement | null) => {
      cupEl = el;
    },
    attachTable: (el: HTMLElement | null) => {
      tableEl = el;
    },
    onCupCount: (listener: (count: number) => void) => {
      onCup = listener;
    },
    /** Simulated dice; the engine is only downloaded once asked for. */
    setPhysics: (on: boolean) => {
      wanted = on;
      if (!on || library) return;
      import('@/lib/diceGame/physics').then(
        (loaded) => {
          library = loaded;
        },
        // Without the engine the plain draw goes on.
        () => {}
      );
    },
    relayout,
    setTable: (next: IGeometry) => {
      if (next === table) return;
      placed = table.area();
      table = next;
    },
    /** Centre of each set-aside group, and the height of the rail. */
    railCenters: (match: IMatch) => {
      const { centers, dice: places } = table.rail(match.kept, match.active);
      const first = match.kept[0]?.ids[0];
      return { centers, y: first === undefined ? 0 : places[first].y };
    },
    /** The felt die closest to a touch, when one is close enough. */
    nearest: (clientX: number, clientY: number, match: IMatch) => {
      const at = onTable(clientX, clientY);
      if (!at) return null;
      let best: number | null = null;
      let gap = table.die() * 0.7;
      match.dice.forEach(({ id, where }) => {
        if (where !== 'felt') return;
        const away = Math.hypot(dice[id].x - at[0], dice[id].y - at[1]);
        if (away < gap) {
          gap = away;
          best = id;
        }
      });
      return best as number | null;
    },
    move: toTable,
    /** The hand grabs the cup: it follows until released. */
    grab: () => {
      hold.down = true;
      flag('held', true);
      // The dice are heard the moment the hand takes the cup.
      primeDiceAudio();
      rattle(0.7, () => playImpact('clack', 0.7));
    },
    release: () => {
      hold.down = false;
    },
  };
};

export type IStage = ReturnType<typeof createStage>;
