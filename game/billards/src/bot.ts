// The computer tries shots on a copy of the table and takes the best one, then misses a
// little on purpose, depending on how good it is meant to be.

import { H, R, W, kindOf, pockets, type Vec, type World } from './physics';
import type { Rules } from './rules';

export type Level = 'easy' | 'medium' | 'hard';
export interface Plan { angle: number; power: number }

// How far the aim may be off (radians), and how many shots it looks at.
const SKILL: Record<Level, { error: number; looks: number }> = {
  easy: { error: 0.035, looks: 10 },
  medium: { error: 0.012, looks: 26 },
  hard: { error: 0.002, looks: 70 },
};

export function plan(world: World, rules: Rules, level: Level): Plan {
  const { error, looks } = SKILL[level];
  const miss = () => (Math.random() + Math.random() - 1) * error;
  const cue = world.cue;
  if (rules.breaking) return { angle: miss(), power: level === 'easy' ? 0.8 : 1 };

  const targets = rules.targets(world);
  const tries: (Plan & { ease: number })[] = [];
  for (const id of targets) {
    const ball = world.ball(id);
    for (const pocket of pockets) {
      const toPocket = unit(ball, pocket);
      const ghost = { x: ball.x - toPocket.x * 2 * R, y: ball.y - toPocket.y * 2 * R };
      const aim = unit(cue, ghost);
      const cut = aim.x * toPocket.x + aim.y * toPocket.y;
      if (cut < 0.2 || Math.abs(ghost.x) > W / 2 - R || Math.abs(ghost.y) > H / 2 - R) continue;
      const way = dist(cue, ghost) + dist(ball, pocket) / cut;
      const ease = cut / way;
      for (const power of [0.2 + way * 0.16, 0.34 + way * 0.2]) tries.push({ angle: Math.atan2(aim.y, aim.x), power: Math.min(1, power / Math.sqrt(cut)), ease });
    }
    // Straight at the ball, if nothing can be potted.
    tries.push({ angle: Math.atan2(ball.y - cue.y, ball.x - cue.x), power: 0.35, ease: 0.02 });
  }
  tries.sort((a, b) => b.ease - a.ease);
  tries.length = Math.min(tries.length, looks);
  // Kicks off the cushions find a way around a blocking ball.
  for (let i = 0; i < looks; i++) tries.push({ angle: Math.random() * Math.PI * 2, power: 0.4 + Math.random() * 0.4, ease: 0 });

  let best: Plan = tries[0], bestScore = -Infinity;
  for (const shot of tries) {
    const copy = world.clone();
    copy.shoot(shot.angle, shot.power);
    const result = copy.run();
    const fair = result.first !== null && targets.includes(result.first) && !result.potted.includes(0);
    const own = result.potted.filter(id => targets.includes(id) && id !== 8).length;
    const theirs = result.potted.filter(id => id && id !== 8 && !targets.includes(id) && kindOf(id) !== 'cue').length;
    let score = (fair ? 0 : -60) + own * 30 - theirs * 12 + shot.ease * 10;
    if (result.potted.includes(8)) score += fair && targets[0] === 8 ? 500 : -900;
    if (score > bestScore) { bestScore = score; best = shot; }
  }
  return { angle: best.angle + miss(), power: best.power };
}

/** Where to put the cue ball after a foul: right behind the easiest ball. */
export function place(world: World, rules: Rules): Vec {
  let best: Vec = { x: -W / 4, y: 0 }, bestEase = -1;
  for (const id of rules.targets(world)) {
    const ball = world.ball(id);
    for (const pocket of pockets) {
      const line = unit(ball, pocket), spot = { x: ball.x - line.x * 0.28, y: ball.y - line.y * 0.28 };
      const ease = 1 / (0.2 + dist(ball, pocket));
      if (ease > bestEase && world.fits(spot.x, spot.y) && free(world, spot, ball, id) && free(world, ball, pocket, id)) { best = spot; bestEase = ease; }
    }
  }
  while (!world.fits(best.x, best.y)) best = { x: (Math.random() - 0.5) * (W - 0.2), y: (Math.random() - 0.5) * (H - 0.2) };
  return best;
}

function free(world: World, from: Vec, to: Vec, ignore: number): boolean {
  const line = unit(from, to), length = dist(from, to);
  return world.balls.every(b => {
    if (b.potted || b.id === 0 || b.id === ignore) return true;
    const along = (b.x - from.x) * line.x + (b.y - from.y) * line.y;
    return along < 0 || along > length || Math.abs((b.x - from.x) * line.y - (b.y - from.y) * line.x) > 2 * R;
  });
}

const dist = (a: Vec, b: Vec) => Math.hypot(b.x - a.x, b.y - a.y);
const unit = (a: Vec, b: Vec): Vec => { const d = dist(a, b) || 1; return { x: (b.x - a.x) / d, y: (b.y - a.y) / d }; };
