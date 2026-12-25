/**
 * Rigid body dice, loaded only when the player turns physics on. No DOM. One
 * unit is the edge of a die; x and y are the table, z points out of it.
 *
 * Fairness: every launch starts from a uniformly random orientation. A cube's
 * shape and inertia do not change under its own 24 rotations, so each face is
 * equally likely to end up, whatever the hand does to position and speed.
 */
import {
  Body,
  Box,
  ContactMaterial,
  Material,
  Plane,
  Quaternion,
  Vec3,
  World,
} from 'cannon-es';
import { FACE_NORMALS, topFace } from './faces';

export const STEP = 1 / 90;

export interface IFelt {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Inner faces of the rim of the felt on the wide table. */
export const FELT: IFelt = {
  left: 400 / 74,
  right: 1200 / 74,
  top: 270 / 74,
  bottom: 540 / 74,
};

/** Cosine of the worst tilt accepted as lying flat (8 degrees). */
const FLAT = 0.99;
const MAX_SECONDS = 6;

export interface IImpact {
  kind: 'die' | 'table' | 'wall';
  /** Speed into the contact, units per second. */
  speed: number;
}

type TRandom = () => number;

const between = (random: TRandom, a: number, b: number) =>
  a + random() * (b - a);

/** Shoemake's uniform random rotation. */
const randomise = (q: Quaternion, random: TRandom) => {
  const u = random();
  const a = 2 * Math.PI * random();
  const b = 2 * Math.PI * random();
  const s = Math.sqrt(1 - u);
  const t = Math.sqrt(u);
  q.set(s * Math.sin(a), s * Math.cos(a), t * Math.sin(b), t * Math.cos(b));
};

/** Orientation that lays each value up. */
const FLAT_UP = FACE_NORMALS.map((n) =>
  new Quaternion().setFromVectors(new Vec3(...n), new Vec3(0, 0, 1))
);
// setFromVectors has no answer for opposite vectors.
FLAT_UP[5] = new Quaternion(1, 0, 0, 0);

const matrixOf = ({ x, y, z, w }: Quaternion): number[][] => [
  [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
  [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
  [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
];

const createWorld = (gravity: number) => {
  const world = new World({ gravity: new Vec3(0, 0, -gravity) });
  const die = new Material('die');
  const table = new Material('table');
  const wall = new Material('wall');
  const contact = (a: Material, b: Material, f: number, r: number) =>
    world.addContactMaterial(
      new ContactMaterial(a, b, { friction: f, restitution: r })
    );
  contact(die, die, 0.01, 0.35);
  contact(die, table, 0.3, 0.3);
  contact(die, wall, 0, 0.6);

  const plane = (material: Material, position: Vec3, normal: Vec3) => {
    const body = new Body({ mass: 0, shape: new Plane(), material });
    body.quaternion.setFromVectors(new Vec3(0, 0, 1), normal);
    // setFromVectors has no answer for opposite vectors.
    if (normal.z === -1) body.quaternion.set(1, 0, 0, 0);
    body.position.copy(position);
    world.addBody(body);
  };
  return { world, die, table, wall, plane };
};

const listen = (body: Body, dice: Body[], impacts: IImpact[]) => {
  body.addEventListener(
    'collide',
    (e: {
      body: Body;
      contact: { getImpactVelocityAlongNormal: () => number };
    }) => {
      const other = dice.indexOf(e.body);
      // A pair of dice reports once.
      if (other >= 0 && other < dice.indexOf(body)) return;
      const speed = Math.abs(e.contact.getImpactVelocityAlongNormal());
      if (speed < 1.2) return;
      const kind =
        other >= 0
          ? 'die'
          : e.body.material?.name === 'table'
            ? 'table'
            : 'wall';
      impacts.push({ kind, speed });
    }
  );
};

interface IThrow {
  count: number;
  /** Mouth of the tipped cup. */
  from: [number, number];
  /** 1: the dice fly to the left. -1: to the right. */
  dir: number;
  /** Felt of another shape than `FELT`; dice then start inside it. */
  felt?: IFelt;
  /** Where the dice fly, any length; straight along `dir` when absent. */
  toward?: [number, number];
  /** Strength of the hand, around 1. */
  power: number;
  /** Sideways speed given by the hand. */
  aim: number;
  random: TRandom;
}

export const createThrow = (options: IThrow) => {
  const { count, from, dir, power, aim, random } = options;
  const felt = options.felt ?? FELT;
  const [tx, ty] = options.toward ?? [-dir, 0];
  const length = Math.hypot(tx, ty) || 1;
  const way = [tx / length, ty / length];
  // Across the throw, always pointing down (or right) the table.
  const flip = way[0] < 0 || (way[0] === 0 && way[1] > 0) ? -1 : 1;
  const side = [-way[1] * flip, way[0] * flip];
  const inside = (v: number, low: number, high: number) =>
    options.felt ? Math.max(low + 0.6, Math.min(high - 0.6, v)) : v;
  const { world, die, table, wall, plane } = createWorld(60);
  plane(table, new Vec3(0, 0, 0), new Vec3(0, 0, 1));
  plane(wall, new Vec3(felt.left, 0, 0), new Vec3(1, 0, 0));
  plane(wall, new Vec3(felt.right, 0, 0), new Vec3(-1, 0, 0));
  plane(wall, new Vec3(0, felt.top, 0), new Vec3(0, 1, 0));
  plane(wall, new Vec3(0, felt.bottom, 0), new Vec3(0, -1, 0));

  const impacts: IImpact[] = [];
  const dice = Array.from(
    { length: count },
    () =>
      new Body({
        mass: 1,
        shape: new Box(new Vec3(0.5, 0.5, 0.5)),
        material: die,
        linearDamping: 0.12,
        angularDamping: 0.12,
      })
  );
  dice.forEach((body) => listen(body, dice, impacts));

  const spin = (body: Body, reach: number) => {
    randomise(body.quaternion, random);
    body.angularVelocity.set(
      between(random, -reach, reach),
      between(random, -reach, reach),
      between(random, -reach, reach)
    );
  };

  const launch = (body: Body, i: number) => {
    const spread = ((i % 3) - 1) * 1.1;
    const x = from[0] + between(random, -0.2, 0.2) + side[0] * spread;
    body.position.set(
      inside(x, felt.left, felt.right),
      inside(from[1] + side[1] * spread, felt.top, felt.bottom),
      1.2 + Math.floor(i / 3) * 1.1
    );
    const speed = between(random, 4, 11) * power;
    const drift = aim + between(random, -4, 4);
    body.velocity.set(
      way[0] * speed + side[0] * drift,
      way[1] * speed + side[1] * drift,
      between(random, -1, 3)
    );
    spin(body, 16);
    world.addBody(body);
  };

  const flat = (body: Body) =>
    topFace(matrixOf(body.quaternion)).up >= FLAT && body.position.z < 0.6;

  /** The spot on the felt with the most room around it. */
  const room = (body: Body) => {
    let best: [number, number] = [felt.left + 1, felt.top + 1];
    let gap = -1;
    for (let i = 0; i < 24; i++) {
      const x = between(random, felt.left + 1, felt.right - 1);
      const y = between(random, felt.top + 0.8, felt.bottom - 0.8);
      const near = Math.min(
        ...dice.map((b) =>
          b === body ? 99 : Math.hypot(b.position.x - x, b.position.y - y)
        )
      );
      if (near > gap) {
        gap = near;
        best = [x, y];
      }
    }
    return best;
  };

  /** A die that ended tilted or on top of another is tossed again, alone. */
  const relaunch = (body: Body) => {
    const [x, y] = room(body);
    // About how long it stays in the air.
    const flight = 0.4;
    body.position.z = 1.8;
    body.velocity.set(
      (x - body.position.x) / flight,
      (y - body.position.y) / flight,
      9.5
    );
    spin(body, 14);
    body.wakeUp();
  };

  /**
   * The roomiest spot there is, looked for all over: a die laid by hand cannot
   * roll off another.
   */
  const roomiest = (body: Body) => {
    let best: [number, number] = [felt.left + 1, felt.top + 1];
    let gap = -1;
    for (let x = felt.left + 0.75; x <= felt.right - 0.75; x += 0.1) {
      for (let y = felt.top + 0.75; y <= felt.bottom - 0.75; y += 0.1) {
        let near = 99;
        for (const b of dice) {
          if (b === body) continue;
          near = Math.min(near, Math.hypot(b.position.x - x, b.position.y - y));
        }
        if (near > gap) {
          gap = near;
          best = [x, y];
        }
      }
    }
    return best;
  };

  /** Close enough for two flat dice to reach into each other. */
  const crowded = (body: Body) =>
    dice.some(
      (b) =>
        b !== body &&
        Math.hypot(
          b.position.x - body.position.x,
          b.position.y - body.position.y
        ) < Math.SQRT2
    );

  /** Last resort, after far longer than any real throw: lay the die down. */
  const lay = (body: Body) => {
    const { value } = topFace(matrixOf(body.quaternion));
    const [x, y] = roomiest(body);
    body.position.set(x, y, 0.5);
    body.quaternion.copy(FLAT_UP[value - 1]);
  };

  let time = 0;
  let steps = 0;
  let added = 0;
  const calm = Array<number>(count).fill(0);
  let rerolls = 0;
  let done = false;

  return {
    /** Advances one STEP and returns what hit what. */
    step() {
      impacts.length = 0;
      if (done) return impacts;
      while (added < count && time >= added * 0.045) {
        launch(dice[added], added);
        added++;
      }
      world.step(STEP);
      steps++;
      time = steps * STEP;
      const late = time > MAX_SECONDS;
      let resting = added === count;
      dice.forEach((body, i) => {
        if (i >= added) return;
        const still =
          body.velocity.lengthSquared() < 0.03 &&
          body.angularVelocity.lengthSquared() < 0.12;
        calm[i] = still ? calm[i] + 1 : 0;
        if (calm[i] < 8) resting = false;
        // Tossed again as soon as it stops crooked, without waiting the others.
        else if (!flat(body) && !late) {
          rerolls++;
          relaunch(body);
          calm[i] = 0;
          resting = false;
        }
      });
      if (resting || late) {
        // Out of time, one may still be against another: that one is laid too.
        dice.forEach((b) => {
          if (!flat(b) || (late && crowded(b))) lay(b);
        });
        done = true;
      }
      return impacts;
    },
    get done() {
      return done;
    },
    get rerolls() {
      return rerolls;
    },
    /** null while the die is still in the cup. `z` is its height over the felt. */
    die(i: number) {
      if (i >= added) return null;
      const { position, quaternion } = dice[i];
      return {
        x: position.x,
        y: position.y,
        z: position.z - 0.5,
        m: matrixOf(quaternion),
      };
    },
    values: () => dice.map((b) => topFace(matrixOf(b.quaternion)).value),
  };
};

const CUP = { size: 0.56, radius: 1.15, height: 2.4 };

/** The dice rattling inside the cup, seen in the cup's own frame. */
export const createShaker = (count: number, random: TRandom) => {
  const { world, die, table, wall, plane } = createWorld(30);
  plane(table, new Vec3(0, 0, 0), new Vec3(0, 0, 1));
  plane(wall, new Vec3(0, 0, CUP.height), new Vec3(0, 0, -1));
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const [x, y] = [Math.cos(a), Math.sin(a)];
    plane(
      wall,
      new Vec3(x * CUP.radius, y * CUP.radius, 0),
      new Vec3(-x, -y, 0)
    );
  }
  const impacts: IImpact[] = [];
  const half = CUP.size / 2;
  const dice = Array.from({ length: count }, (_, i) => {
    const body = new Body({
      mass: 1,
      shape: new Box(new Vec3(half, half, half)),
      material: die,
    });
    body.position.set(
      ((i % 2) - 0.5) * 0.7,
      ((Math.floor(i / 2) % 2) - 0.5) * 0.7,
      half + Math.floor(i / 4) * 0.7
    );
    randomise(body.quaternion, random);
    world.addBody(body);
    return body;
  });
  dice.forEach((body) => listen(body, dice, impacts));

  return {
    /** `ax`, `ay`: acceleration of the cup, units per second squared. */
    step(ax: number, ay: number) {
      impacts.length = 0;
      world.gravity.set(-ax, -ay, -30);
      world.step(STEP);
      return impacts;
    },
    /** The jolt at the end of each swing, so the dice leave the bottom. */
    jolt() {
      dice.forEach((b) => {
        b.velocity.z += between(random, 1, 7);
        b.angularVelocity.x += between(random, -8, 8);
        b.angularVelocity.y += between(random, -8, 8);
      });
    },
    die(i: number) {
      const { position, quaternion } = dice[i];
      const m = matrixOf(quaternion);
      return { x: position.x, y: position.y, z: position.z, m };
    },
  };
};
