// The table and the balls. No page, no drawing: the bot runs the same code ahead of time.

export type Kind = 'cue' | 'solid' | 'stripe' | 'eight';
export interface Vec { x: number; y: number }
export interface Ball extends Vec { id: number; kind: Kind; vx: number; vy: number; potted: boolean }
export interface Pocket extends Vec { catch: number }
export interface Cushion { a: Vec; b: Vec }
export interface Shot { first: number | null; potted: number[] }

export const W = 2.24, H = 1.12, R = 0.0286, MAX_SPEED = 5;
export const HEAD_X = -W / 4, FOOT_X = W / 4;
const STEP = 1 / 240, BALL_BOUNCE = 0.95, CUSHION_BOUNCE = 0.78;
const CORNER = 0.085, SIDE = 0.066, JAW = 0.05;

export const pockets: Pocket[] = [
  ...[-1, 1].flatMap(sx => [-1, 1].map(sy => ({ x: sx * (W / 2 + 0.012), y: sy * (H / 2 + 0.012), catch: 0.062 }))),
  ...[-1, 1].map(sy => ({ x: 0, y: sy * (H / 2 + 0.028), catch: 0.056 })),
];

// Straight rails, each with a slanted jaw into the pocket at both ends.
export const cushions: Cushion[] = [-1, 1].flatMap(s => {
  const rail = (x1: number, y1: number, x2: number, y2: number) => ({ a: { x: x1, y: y1 }, b: { x: x2, y: y2 } });
  const x = W / 2, y = H / 2;
  return [
    ...[-1, 1].flatMap(side => [
      rail(side * SIDE, s * y, side * (x - CORNER), s * y),
      rail(side * SIDE, s * y, side * (SIDE - 0.012), s * (y + JAW)),
      rail(side * (x - CORNER), s * y, side * (x - CORNER + JAW), s * (y + JAW)),
      rail(s * x, side * (y - CORNER), s * (x + JAW), side * (y - CORNER + JAW)),
    ]),
    rail(s * x, -y + CORNER, s * x, y - CORNER),
  ];
});

export const kindOf = (id: number): Kind => id === 0 ? 'cue' : id < 8 ? 'solid' : id === 8 ? 'eight' : 'stripe';

export class World {
  balls: Ball[] = [];
  shot: Shot = { first: null, potted: [] };
  onHit: (speed: number, kind: 'ball' | 'cushion' | 'pocket') => void = () => {};
  private rest = 0;

  rack(random = Math.random): void {
    const pool = [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15];
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    // The eight sits in the middle, one solid and one stripe in the back corners.
    const order: number[] = [];
    const solid = pool.splice(pool.findIndex(id => id < 8), 1)[0], stripe = pool.splice(pool.findIndex(id => id > 8), 1)[0];
    for (let slot = 0; slot < 15; slot++) order.push(slot === 4 ? 8 : slot === 10 ? solid : slot === 14 ? stripe : pool.pop()!);
    this.balls = [{ id: 0, kind: 'cue', x: HEAD_X, y: 0, vx: 0, vy: 0, potted: false }];
    let slot = 0;
    for (let row = 0; row < 5; row++) for (let i = 0; i <= row; i++) {
      const id = order[slot++];
      this.balls.push({ id, kind: kindOf(id), x: FOOT_X + row * R * 1.745, y: (i - row / 2) * R * 2.02, vx: 0, vy: 0, potted: false });
    }
  }

  get cue(): Ball { return this.balls[0]; }
  get moving(): boolean { return this.balls.some(b => b.vx !== 0 || b.vy !== 0); }
  ball(id: number): Ball { return this.balls.find(b => b.id === id)!; }

  clone(): World {
    const copy = new World();
    copy.balls = this.balls.map(b => ({ ...b }));
    return copy;
  }

  shoot(angle: number, power: number): void {
    this.shot = { first: null, potted: [] };
    this.cue.vx = Math.cos(angle) * power * MAX_SPEED;
    this.cue.vy = Math.sin(angle) * power * MAX_SPEED;
  }

  advance(seconds: number): void {
    this.rest += seconds;
    while (this.rest >= STEP) { this.step(); this.rest -= STEP; }
  }

  run(): Shot {
    for (let i = 0; i < 6000 && this.moving; i++) this.step();
    return this.shot;
  }

  /** Free spot for a ball: on the table and not on another ball. */
  fits(x: number, y: number, ignore = 0): boolean {
    return Math.abs(x) <= W / 2 - R && Math.abs(y) <= H / 2 - R
      && this.balls.every(b => b.potted || b.id === ignore || Math.hypot(b.x - x, b.y - y) > 2 * R);
  }

  respot(id: number, x: number): void {
    const ball = this.ball(id);
    while (!this.fits(x, 0, id)) x += x > W / 2 - 3 * R ? -W / 2 : R / 2;
    Object.assign(ball, { x, y: 0, vx: 0, vy: 0, potted: false });
  }

  private step(): void {
    const live = this.balls.filter(b => !b.potted);
    for (const b of live) {
      const speed = Math.hypot(b.vx, b.vy);
      if (!speed) continue;
      const left = speed - (0.35 + 0.45 * speed) * STEP;
      if (left < 0.004) { b.vx = b.vy = 0; continue; }
      b.vx *= left / speed; b.vy *= left / speed;
      b.x += b.vx * STEP; b.y += b.vy * STEP;
    }
    for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) this.collide(live[i], live[j]);
    for (const b of live) if (b.vx || b.vy) { this.bounce(b); this.sink(b); }
  }

  private collide(a: Ball, b: Ball): void {
    const dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
    if (d2 >= 4 * R * R || d2 === 0) return;
    const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, push = (2 * R - d) / 2;
    a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
    const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    if (closing <= 0) return;
    if (this.shot.first === null && (a.id === 0 || b.id === 0)) this.shot.first = a.id || b.id;
    const impulse = closing * (1 + BALL_BOUNCE) / 2;
    a.vx -= nx * impulse; a.vy -= ny * impulse; b.vx += nx * impulse; b.vy += ny * impulse;
    this.onHit(closing, 'ball');
  }

  private bounce(b: Ball): void {
    for (const { a, b: end } of cushions) {
      const sx = end.x - a.x, sy = end.y - a.y;
      const t = Math.max(0, Math.min(1, ((b.x - a.x) * sx + (b.y - a.y) * sy) / (sx * sx + sy * sy)));
      const dx = b.x - a.x - sx * t, dy = b.y - a.y - sy * t, d = Math.hypot(dx, dy);
      if (d >= R || d === 0) continue;
      const nx = dx / d, ny = dy / d, into = b.vx * nx + b.vy * ny;
      b.x += nx * (R - d); b.y += ny * (R - d);
      if (into >= 0) continue;
      b.vx -= nx * into * (1 + CUSHION_BOUNCE); b.vy -= ny * into * (1 + CUSHION_BOUNCE);
      this.onHit(-into, 'cushion');
    }
  }

  private sink(b: Ball): void {
    const gone = Math.abs(b.x) > W / 2 + 0.03 || Math.abs(b.y) > H / 2 + 0.03;
    if (!gone && !pockets.some(p => Math.hypot(b.x - p.x, b.y - p.y) < p.catch)) return;
    b.vx = b.vy = 0;
    b.potted = true;
    this.shot.potted.push(b.id);
    this.onHit(1, 'pocket');
  }
}
