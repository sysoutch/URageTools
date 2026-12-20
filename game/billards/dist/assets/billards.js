// src/physics.ts
var W = 2.24;
var H = 1.12;
var R = 0.0286;
var MAX_SPEED = 5;
var HEAD_X = -W / 4;
var FOOT_X = W / 4;
var STEP = 1 / 240;
var BALL_BOUNCE = 0.95;
var CUSHION_BOUNCE = 0.78;
var CORNER = 0.085;
var SIDE = 0.066;
var JAW = 0.05;
var pockets = [
  ...[-1, 1].flatMap((sx) => [-1, 1].map((sy) => ({ x: sx * (W / 2 + 0.012), y: sy * (H / 2 + 0.012), catch: 0.062 }))),
  ...[-1, 1].map((sy) => ({ x: 0, y: sy * (H / 2 + 0.028), catch: 0.056 }))
];
var cushions = [-1, 1].flatMap((s) => {
  const rail = (x1, y1, x2, y2) => ({ a: { x: x1, y: y1 }, b: { x: x2, y: y2 } });
  const x = W / 2, y = H / 2;
  return [
    ...[-1, 1].flatMap((side) => [
      rail(side * SIDE, s * y, side * (x - CORNER), s * y),
      rail(side * SIDE, s * y, side * (SIDE - 0.012), s * (y + JAW)),
      rail(side * (x - CORNER), s * y, side * (x - CORNER + JAW), s * (y + JAW)),
      rail(s * x, side * (y - CORNER), s * (x + JAW), side * (y - CORNER + JAW))
    ]),
    rail(s * x, -y + CORNER, s * x, y - CORNER)
  ];
});
var kindOf = (id) => id === 0 ? "cue" : id < 8 ? "solid" : id === 8 ? "eight" : "stripe";
var World = class _World {
  balls = [];
  shot = { first: null, potted: [] };
  onHit = () => {
  };
  rest = 0;
  rack(random = Math.random) {
    const pool = [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const order = [];
    const solid = pool.splice(pool.findIndex((id) => id < 8), 1)[0], stripe = pool.splice(pool.findIndex((id) => id > 8), 1)[0];
    for (let slot2 = 0; slot2 < 15; slot2++) order.push(slot2 === 4 ? 8 : slot2 === 10 ? solid : slot2 === 14 ? stripe : pool.pop());
    this.balls = [{ id: 0, kind: "cue", x: HEAD_X, y: 0, vx: 0, vy: 0, potted: false }];
    let slot = 0;
    for (let row = 0; row < 5; row++) for (let i = 0; i <= row; i++) {
      const id = order[slot++];
      this.balls.push({ id, kind: kindOf(id), x: FOOT_X + row * R * 1.745, y: (i - row / 2) * R * 2.02, vx: 0, vy: 0, potted: false });
    }
  }
  get cue() {
    return this.balls[0];
  }
  get moving() {
    return this.balls.some((b) => b.vx !== 0 || b.vy !== 0);
  }
  ball(id) {
    return this.balls.find((b) => b.id === id);
  }
  clone() {
    const copy = new _World();
    copy.balls = this.balls.map((b) => ({ ...b }));
    return copy;
  }
  shoot(angle2, power2) {
    this.shot = { first: null, potted: [] };
    this.cue.vx = Math.cos(angle2) * power2 * MAX_SPEED;
    this.cue.vy = Math.sin(angle2) * power2 * MAX_SPEED;
  }
  advance(seconds) {
    this.rest += seconds;
    while (this.rest >= STEP) {
      this.step();
      this.rest -= STEP;
    }
  }
  run() {
    for (let i = 0; i < 6e3 && this.moving; i++) this.step();
    return this.shot;
  }
  /** Free spot for a ball: on the table and not on another ball. */
  fits(x, y, ignore = 0) {
    return Math.abs(x) <= W / 2 - R && Math.abs(y) <= H / 2 - R && this.balls.every((b) => b.potted || b.id === ignore || Math.hypot(b.x - x, b.y - y) > 2 * R);
  }
  respot(id, x) {
    const ball = this.ball(id);
    while (!this.fits(x, 0, id)) x += x > W / 2 - 3 * R ? -W / 2 : R / 2;
    Object.assign(ball, { x, y: 0, vx: 0, vy: 0, potted: false });
  }
  step() {
    const live = this.balls.filter((b) => !b.potted);
    for (const b of live) {
      const speed = Math.hypot(b.vx, b.vy);
      if (!speed) continue;
      const left = speed - (0.35 + 0.45 * speed) * STEP;
      if (left < 4e-3) {
        b.vx = b.vy = 0;
        continue;
      }
      b.vx *= left / speed;
      b.vy *= left / speed;
      b.x += b.vx * STEP;
      b.y += b.vy * STEP;
    }
    for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) this.collide(live[i], live[j]);
    for (const b of live) if (b.vx || b.vy) {
      this.bounce(b);
      this.sink(b);
    }
  }
  collide(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
    if (d2 >= 4 * R * R || d2 === 0) return;
    const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, push = (2 * R - d) / 2;
    a.x -= nx * push;
    a.y -= ny * push;
    b.x += nx * push;
    b.y += ny * push;
    const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    if (closing <= 0) return;
    if (this.shot.first === null && (a.id === 0 || b.id === 0)) this.shot.first = a.id || b.id;
    const impulse = closing * (1 + BALL_BOUNCE) / 2;
    a.vx -= nx * impulse;
    a.vy -= ny * impulse;
    b.vx += nx * impulse;
    b.vy += ny * impulse;
    this.onHit(closing, "ball");
  }
  bounce(b) {
    for (const { a, b: end } of cushions) {
      const sx = end.x - a.x, sy = end.y - a.y;
      const t = Math.max(0, Math.min(1, ((b.x - a.x) * sx + (b.y - a.y) * sy) / (sx * sx + sy * sy)));
      const dx = b.x - a.x - sx * t, dy = b.y - a.y - sy * t, d = Math.hypot(dx, dy);
      if (d >= R || d === 0) continue;
      const nx = dx / d, ny = dy / d, into = b.vx * nx + b.vy * ny;
      b.x += nx * (R - d);
      b.y += ny * (R - d);
      if (into >= 0) continue;
      b.vx -= nx * into * (1 + CUSHION_BOUNCE);
      b.vy -= ny * into * (1 + CUSHION_BOUNCE);
      this.onHit(-into, "cushion");
    }
  }
  sink(b) {
    const gone = Math.abs(b.x) > W / 2 + 0.03 || Math.abs(b.y) > H / 2 + 0.03;
    if (!gone && !pockets.some((p) => Math.hypot(b.x - p.x, b.y - p.y) < p.catch)) return;
    b.vx = b.vy = 0;
    b.potted = true;
    this.shot.potted.push(b.id);
    this.onHit(1, "pocket");
  }
};

// src/rules.ts
var groupName = (group) => group === "solid" ? "solids" : "stripes";
var Rules = class {
  turn = 0;
  groups = [null, null];
  winner = null;
  breaking = true;
  /** Balls the side must hit first: its group, then the eight. */
  targets(world2, player = this.turn) {
    const onTable = world2.balls.filter((b) => b.id && !b.potted).map((b) => b.id);
    const group = this.groups[player];
    if (!group) return this.breaking ? onTable : onTable.filter((id) => id !== 8);
    const own = onTable.filter((id) => kindOf(id) === group);
    return own.length ? own : [8];
  }
  left(world2, player) {
    const group = this.groups[player];
    return group ? world2.balls.filter((b) => b.kind === group && !b.potted).map((b) => b.id) : [];
  }
  /** targetsBefore is what targets() gave before the shot. */
  judge(shot, targetsBefore, names2) {
    const me = this.turn, other = 1 - me;
    const potted = shot.potted.filter((id) => id);
    const broke = this.breaking;
    this.breaking = false;
    let foul = "";
    if (shot.potted.includes(0)) foul = "the cue ball fell into a pocket";
    else if (shot.first === null) foul = "no ball was hit";
    else if (!targetsBefore.includes(shot.first)) foul = this.groups[me] ? `${targetsBefore[0] === 8 ? "the eight" : `one of the ${groupName(this.groups[me])}`} had to be hit first` : "the eight must not be hit first";
    if (potted.includes(8) && !broke) {
      const won = targetsBefore.length === 1 && targetsBefore[0] === 8 && !foul;
      this.winner = won ? me : other;
      return { text: won ? `${names2[me]} pots the eight.` : `${names2[me]} potted the eight ${foul ? "with a foul" : "too early"}.`, foul: !!foul, respotEight: false };
    }
    const respotEight = potted.includes(8);
    if (foul) {
      this.turn = other;
      return { text: `Foul: ${foul}. Ball in hand for ${names2[other]}.`, foul: true, respotEight };
    }
    const scored = potted.filter((id) => id !== 8);
    if (!broke && !this.groups[me] && scored.length) {
      const group = kindOf(scored[0]);
      this.groups[me] = group;
      this.groups[other] = group === "solid" ? "stripe" : "solid";
      return { text: `${names2[me]} plays ${groupName(group)} and goes on.`, foul: false, respotEight };
    }
    const keeps = this.groups[me] ? scored.some((id) => kindOf(id) === this.groups[me]) : scored.length > 0;
    if (!keeps) this.turn = other;
    return { text: keeps ? `${names2[me]} goes on.` : `${names2[other]} to play.`, foul: false, respotEight };
  }
};

// src/bot.ts
var SKILL = {
  easy: { error: 0.035, looks: 10 },
  medium: { error: 0.012, looks: 26 },
  hard: { error: 2e-3, looks: 70 }
};
function plan(world2, rules2, level) {
  const { error, looks } = SKILL[level];
  const miss = () => (Math.random() + Math.random() - 1) * error;
  const cue = world2.cue;
  if (rules2.breaking) return { angle: miss(), power: level === "easy" ? 0.8 : 1 };
  const targets2 = rules2.targets(world2);
  const tries = [];
  for (const id of targets2) {
    const ball = world2.ball(id);
    for (const pocket of pockets) {
      const toPocket = unit(ball, pocket);
      const ghost = { x: ball.x - toPocket.x * 2 * R, y: ball.y - toPocket.y * 2 * R };
      const aim = unit(cue, ghost);
      const cut = aim.x * toPocket.x + aim.y * toPocket.y;
      if (cut < 0.2 || Math.abs(ghost.x) > W / 2 - R || Math.abs(ghost.y) > H / 2 - R) continue;
      const way = dist(cue, ghost) + dist(ball, pocket) / cut;
      const ease = cut / way;
      for (const power2 of [0.2 + way * 0.16, 0.34 + way * 0.2]) tries.push({ angle: Math.atan2(aim.y, aim.x), power: Math.min(1, power2 / Math.sqrt(cut)), ease });
    }
    tries.push({ angle: Math.atan2(ball.y - cue.y, ball.x - cue.x), power: 0.35, ease: 0.02 });
  }
  tries.sort((a, b) => b.ease - a.ease);
  tries.length = Math.min(tries.length, looks);
  for (let i = 0; i < looks; i++) tries.push({ angle: Math.random() * Math.PI * 2, power: 0.4 + Math.random() * 0.4, ease: 0 });
  let best = tries[0], bestScore = -Infinity;
  for (const shot of tries) {
    const copy = world2.clone();
    copy.shoot(shot.angle, shot.power);
    const result = copy.run();
    const fair = result.first !== null && targets2.includes(result.first) && !result.potted.includes(0);
    const own = result.potted.filter((id) => targets2.includes(id) && id !== 8).length;
    const theirs = result.potted.filter((id) => id && id !== 8 && !targets2.includes(id) && kindOf(id) !== "cue").length;
    let score = (fair ? 0 : -60) + own * 30 - theirs * 12 + shot.ease * 10;
    if (result.potted.includes(8)) score += fair && targets2[0] === 8 ? 500 : -900;
    if (score > bestScore) {
      bestScore = score;
      best = shot;
    }
  }
  return { angle: best.angle + miss(), power: best.power };
}
function place(world2, rules2) {
  let best = { x: -W / 4, y: 0 }, bestEase = -1;
  for (const id of rules2.targets(world2)) {
    const ball = world2.ball(id);
    for (const pocket of pockets) {
      const line = unit(ball, pocket), spot = { x: ball.x - line.x * 0.28, y: ball.y - line.y * 0.28 };
      const ease = 1 / (0.2 + dist(ball, pocket));
      if (ease > bestEase && world2.fits(spot.x, spot.y) && free(world2, spot, ball, id) && free(world2, ball, pocket, id)) {
        best = spot;
        bestEase = ease;
      }
    }
  }
  while (!world2.fits(best.x, best.y)) best = { x: (Math.random() - 0.5) * (W - 0.2), y: (Math.random() - 0.5) * (H - 0.2) };
  return best;
}
function free(world2, from, to, ignore) {
  const line = unit(from, to), length = dist(from, to);
  return world2.balls.every((b) => {
    if (b.potted || b.id === 0 || b.id === ignore) return true;
    const along = (b.x - from.x) * line.x + (b.y - from.y) * line.y;
    return along < 0 || along > length || Math.abs((b.x - from.x) * line.y - (b.y - from.y) * line.x) > 2 * R;
  });
}
var dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
var unit = (a, b) => {
  const d = dist(a, b) || 1;
  return { x: (b.x - a.x) / d, y: (b.y - a.y) / d };
};

// src/render.ts
var COLORS = ["#f7f5ec", "#eab308", "#1d4ed8", "#d32f2f", "#6d28d9", "#ea6a00", "#15803d", "#7f1d1d", "#161616"];
var FRAME = 0.15;
var Renderer = class {
  constructor(canvas2) {
    this.canvas = canvas2;
    this.ctx = canvas2.getContext("2d");
  }
  canvas;
  ctx;
  scale = 1;
  upright = false;
  resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.canvas.clientWidth * ratio);
    this.canvas.height = Math.round(this.canvas.clientHeight * ratio);
    this.upright = this.canvas.height > this.canvas.width;
    const long = this.upright ? this.canvas.height : this.canvas.width, short = this.upright ? this.canvas.width : this.canvas.height;
    this.scale = Math.min(long / (W + 2 * FRAME), short / (H + 2 * FRAME));
  }
  /** Page position to table position. */
  toTable(clientX, clientY) {
    const box = this.canvas.getBoundingClientRect(), k = this.canvas.width / box.width / this.scale;
    const x = (clientX - box.left - box.width / 2) * k, y = (clientY - box.top - box.height / 2) * k;
    return this.upright ? { x: -y, y: x } : { x, y };
  }
  /** How many page pixels a table length covers. */
  pixels(length) {
    return length * this.scale * this.canvas.clientWidth / this.canvas.width;
  }
  draw(scene) {
    const { ctx, canvas: canvas2, scale } = this, { world: world2, aim, debug: debug2 } = scene;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas2.width, canvas2.height);
    ctx.translate(canvas2.width / 2, canvas2.height / 2);
    if (this.upright) ctx.rotate(-Math.PI / 2);
    ctx.scale(scale, scale);
    this.table();
    if (debug2.cushions) this.lines(cushions, "#ffe94a", 6e-3);
    if (debug2.pockets) for (const p of pockets) this.ring(p, p.catch, "#ff6b6b");
    if (scene.inHand) this.ring(world2.cue, R * 1.9, "rgba(255,255,255,.75)");
    if (aim && scene.guide) this.guide(world2, aim.angle);
    for (const b of world2.balls) if (!b.potted) this.ball(b);
    if (aim) this.stick(world2.cue, aim.angle, aim.power);
    if (debug2.circles) {
      for (const b of world2.balls) if (!b.potted) this.ring(b, R + 4e-3, "#7dff8a");
    }
    if (debug2.speed) this.lines(world2.balls.filter((b) => !b.potted).map((b) => ({ a: b, b: { x: b.x + b.vx * 0.1, y: b.y + b.vy * 0.1 } })), "#ffc864", 6e-3);
  }
  table() {
    const { ctx } = this, x = W / 2, y = H / 2;
    const box = (grow, radius, fill) => {
      ctx.beginPath();
      ctx.roundRect(-x - grow, -y - grow, W + 2 * grow, H + 2 * grow, radius);
      ctx.fillStyle = fill;
      ctx.fill();
    };
    const wood = ctx.createLinearGradient(0, -y - FRAME, 0, y + FRAME);
    wood.addColorStop(0, "#7a4a2a");
    wood.addColorStop(0.5, "#5a3420");
    wood.addColorStop(1, "#3f2415");
    box(FRAME, 0.09, wood);
    box(0.052, 0.05, "#0d5230");
    const felt = ctx.createRadialGradient(0, 0, 0.1, 0, 0, W * 0.62);
    felt.addColorStop(0, "#1f8a52");
    felt.addColorStop(1, "#136239");
    box(0, 0, felt);
    ctx.fillStyle = "rgba(255,236,205,.75)";
    for (const s of [-1, 1]) {
      for (const i of [-3, -2, -1, 1, 2, 3]) this.dot(i * W / 8, s * (y + FRAME * 0.68), 8e-3);
      for (const i of [-1, 0, 1]) this.dot(s * (x + FRAME * 0.68), i * H / 4, 8e-3);
    }
    ctx.fillStyle = "rgba(255,255,255,.4)";
    this.dot(FOOT_X, 0, 7e-3);
    this.lines([{ a: { x: HEAD_X, y: -y }, b: { x: HEAD_X, y } }], "rgba(255,255,255,.16)", 4e-3);
    this.lines(cushions, "#0a3f25", 8e-3);
    for (const p of pockets) {
      ctx.fillStyle = "#2a170d";
      this.dot(p.x, p.y, 0.072);
      ctx.fillStyle = "#050505";
      this.dot(p.x, p.y, 0.061);
    }
  }
  ball(b) {
    const { ctx } = this, color = COLORS[b.id > 8 ? b.id - 8 : b.id];
    ctx.fillStyle = "rgba(0,0,0,.3)";
    this.dot(b.x + R * 0.2, b.y + R * 0.25, R);
    ctx.fillStyle = b.kind === "stripe" ? COLORS[0] : color;
    this.dot(b.x, b.y, R);
    ctx.save();
    ctx.translate(b.x, b.y);
    if (this.upright) ctx.rotate(Math.PI / 2);
    if (b.kind === "stripe") {
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, R, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = color;
      ctx.fillRect(-R, -R * 0.56, 2 * R, R * 1.12);
      ctx.restore();
    }
    if (b.id) {
      ctx.fillStyle = COLORS[0];
      this.dot(0, 0, R * 0.52);
      ctx.scale(R / 20, R / 20);
      ctx.fillStyle = "#161616";
      ctx.font = "700 13px Inter, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(b.id), 0, 1);
      ctx.scale(20 / R, 20 / R);
    }
    const shine = ctx.createRadialGradient(-R * 0.35, -R * 0.4, 0, 0, 0, R);
    shine.addColorStop(0, "rgba(255,255,255,.55)");
    shine.addColorStop(0.35, "rgba(255,255,255,.08)");
    shine.addColorStop(1, "rgba(0,0,0,.22)");
    ctx.fillStyle = shine;
    this.dot(0, 0, R);
    ctx.restore();
  }
  /** The line to the first ball or cushion, the cue ball there, and where the ball goes. */
  guide(world2, angle2) {
    const cue = world2.cue, dx = Math.cos(angle2), dy = Math.sin(angle2);
    let length = Infinity, hit = null;
    if (dx) length = Math.min(length, (Math.sign(dx) * (W / 2 - R) - cue.x) / dx);
    if (dy) length = Math.min(length, (Math.sign(dy) * (H / 2 - R) - cue.y) / dy);
    for (const b of world2.balls) {
      if (b.potted || b.id === 0) continue;
      const along = (b.x - cue.x) * dx + (b.y - cue.y) * dy, off = (b.x - cue.x) * dy - (b.y - cue.y) * dx;
      if (along <= 0 || Math.abs(off) >= 2 * R) continue;
      const at = along - Math.sqrt(4 * R * R - off * off);
      if (at < length) {
        length = at;
        hit = b;
      }
    }
    const end = { x: cue.x + dx * length, y: cue.y + dy * length };
    this.lines([{ a: cue, b: end }], "rgba(255,255,255,.6)", 4e-3);
    this.ring(end, R, "rgba(255,255,255,.8)");
    if (!hit) return;
    const nx = (hit.x - end.x) / (2 * R), ny = (hit.y - end.y) / (2 * R);
    this.lines([{ a: hit, b: { x: hit.x + nx * 0.2, y: hit.y + ny * 0.2 } }], "rgba(255,226,120,.9)", 5e-3);
  }
  stick(cue, angle2, power2) {
    const { ctx } = this;
    ctx.save();
    ctx.translate(cue.x, cue.y);
    ctx.rotate(angle2);
    ctx.translate(-R * 1.5 - power2 * 0.3, 0);
    ctx.fillStyle = "rgba(0,0,0,.25)";
    ctx.fillRect(-1.1, 8e-3, 1.1, 0.014);
    const taper = (from, to, fill) => {
      const half = (at) => 65e-4 + at * 75e-4;
      ctx.beginPath();
      ctx.moveTo(-from, -half(from));
      ctx.lineTo(-to, -half(to));
      ctx.lineTo(-to, half(to));
      ctx.lineTo(-from, half(from));
      ctx.fillStyle = fill;
      ctx.fill();
    };
    taper(0, 0.012, "#5aa9e6");
    taper(0.012, 0.03, "#fbf6e8");
    taper(0.03, 0.7, "#e2bd7c");
    taper(0.7, 1.1, "#3a1c12");
    ctx.restore();
  }
  dot(x, y, radius) {
    const { ctx } = this;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ring(at, radius, color) {
    const { ctx } = this;
    ctx.beginPath();
    ctx.arc(at.x, at.y, radius, 0, Math.PI * 2);
    ctx.strokeStyle = color;
    ctx.lineWidth = 4e-3;
    ctx.stroke();
  }
  lines(list, color, width) {
    const { ctx } = this;
    ctx.beginPath();
    for (const { a, b } of list) {
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    ctx.stroke();
  }
};

// src/main.ts
var $ = (id) => document.getElementById(id);
var STORE = "urage.billards.v1";
var saved = { computer: true, level: "medium", guide: true, sound: true };
try {
  Object.assign(saved, JSON.parse(localStorage.getItem(STORE) || "{}"));
} catch {
}
var canvas = $("gameCanvas");
var power = $("power");
var renderer = new Renderer(canvas);
var world = new World();
var rules = new Rules();
var phase = "aim";
var angle = 0;
var pull = 0;
var inHand = false;
var targets = [];
var drag = null;
var dirty = true;
var game = 0;
var hits = 0;
var debug = { cushions: false, pockets: false, speed: false, circles: false };
var names = () => saved.computer ? ["Player 1", "Computer"] : ["Player 1", "Player 2"];
var mine = () => phase === "aim";
function newGame() {
  game++;
  rules = new Rules();
  world.rack();
  inHand = false;
  angle = 0;
  say(`${names()[0]} breaks.`);
  startTurn();
}
function startTurn() {
  phase = saved.computer && rules.turn === 1 ? "bot" : "aim";
  pull = 0;
  update();
  if (phase === "bot") void botTurn();
}
function shoot(strength) {
  targets = rules.targets(world);
  inHand = false;
  drag = null;
  hits = 0;
  phase = "rolling";
  world.shoot(angle, strength);
  sound(strength * MAX_SPEED, "cue");
  update();
}
function settle() {
  const verdict = rules.judge(world.shot, targets, names());
  if (verdict.respotEight) world.respot(8, W / 4);
  if (world.cue.potted) world.respot(0, -W / 4);
  inHand = verdict.foul;
  say(verdict.text, verdict.foul);
  if (rules.winner === null) return startTurn();
  phase = "over";
  inHand = false;
  $("overTitle").textContent = `${names()[rules.winner]} wins`;
  $("overText").textContent = verdict.text;
  update();
}
async function botTurn() {
  const current = game, pause = (ms) => new Promise((done) => setTimeout(done, ms));
  await pause(500);
  if (current !== game) return;
  if (inHand) {
    Object.assign(world.cue, place(world, rules));
    dirty = true;
    await pause(400);
  }
  if (current !== game) return;
  const shot = plan(world, rules, saved.level);
  const from = angle, turn = Math.atan2(Math.sin(shot.angle - from), Math.cos(shot.angle - from));
  for (let t = 0; t <= 1; t += 0.05) {
    angle = from + turn * Math.min(1, t * 1.6);
    pull = shot.power * Math.max(0, t * 2 - 1);
    dirty = true;
    await pause(32);
    if (current !== game) return;
  }
  angle = shot.angle;
  shoot(shot.power);
}
function say(text, foul = false) {
  $("message").textContent = text;
  $("message").dataset.tone = foul ? "error" : "";
}
function update() {
  dirty = true;
  names().forEach((name, player) => {
    const box = $(`player${player}`), group = rules.groups[player], left = rules.left(world, player);
    box.classList.toggle("active", rules.turn === player && phase !== "over");
    box.querySelector("strong").textContent = name;
    const ids = group ? [1, 2, 3, 4, 5, 6, 7].map((i) => group === "solid" ? i : i + 8) : [];
    box.querySelector(".bil-balls").innerHTML = ids.length ? ids.map((id) => `<i class="${left.includes(id) ? "" : "gone"} ${id > 8 ? "stripe" : ""}" style="--ball:${COLORS[id > 8 ? id - 8 : id]}"></i>`).join("") : "Open table";
    box.title = group ? `${name} plays ${groupName(group)}, ${left.length} left` : `${name}: no group yet`;
  });
  $("over").hidden = phase !== "over";
  for (const id of ["shootBtn", "aimLeft", "aimRight", "power"]) $(id).disabled = !mine();
  $("hint").textContent = inHand && mine() ? "Ball in hand: drag the white ball where you want it." : "Drag on the table to aim. Pull the cue back to shoot, or set the power and press Shoot.";
  $("powerValue").textContent = `${power.value}%`;
  $("level").hidden = !saved.computer;
  document.querySelectorAll("[data-mode]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === "computer" === saved.computer)));
  document.querySelectorAll("[data-level]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.level === saved.level)));
}
function save() {
  try {
    localStorage.setItem(STORE, JSON.stringify(saved));
  } catch {
  }
}
function turnCue(by) {
  if (!mine()) return;
  angle += by;
  dirty = true;
}
function moveCue(x, y) {
  x = Math.max(R - W / 2, Math.min(W / 2 - R, x));
  y = Math.max(R - H / 2, Math.min(H / 2 - R, y));
  if (!world.fits(x, y)) return;
  Object.assign(world.cue, { x, y });
  dirty = true;
}
function fire() {
  if (mine()) shoot(Number(power.value) / 100);
}
canvas.addEventListener("pointerdown", (event) => {
  if (!mine() || event.button) return;
  const at = renderer.toTable(event.clientX, event.clientY), cue = world.cue;
  const dx = at.x - cue.x, dy = at.y - cue.y, reach = Math.max(R * 1.6, R * 22 / renderer.pixels(R));
  const behind = -(dx * Math.cos(angle) + dy * Math.sin(angle)), off = Math.abs(dx * Math.sin(angle) - dy * Math.cos(angle));
  const kind = inHand && Math.hypot(dx, dy) < reach ? "cue" : behind > 0 && off < reach ? "pull" : "aim";
  drag = { kind, from: at };
  canvas.setPointerCapture(event.pointerId);
  if (kind === "aim") {
    angle = Math.atan2(dy, dx);
    dirty = true;
  }
});
canvas.addEventListener("pointermove", (event) => {
  if (!drag) return;
  const at = renderer.toTable(event.clientX, event.clientY), cue = world.cue;
  if (drag.kind === "cue") moveCue(at.x, at.y);
  else if (drag.kind === "aim") angle = Math.atan2(at.y - cue.y, at.x - cue.x);
  else {
    const back = (drag.from.x - at.x) * Math.cos(angle) + (drag.from.y - at.y) * Math.sin(angle);
    pull = Math.max(0, Math.min(1, back / 0.5));
    power.value = String(Math.max(5, Math.round(pull * 100)));
    $("powerValue").textContent = `${power.value}%`;
  }
  dirty = true;
});
canvas.addEventListener("pointerup", () => {
  const release = drag?.kind === "pull" ? pull : 0;
  drag = null;
  pull = 0;
  dirty = true;
  if (release >= 0.05 && mine()) shoot(release);
});
canvas.addEventListener("pointercancel", () => {
  drag = null;
  pull = 0;
  dirty = true;
});
for (const [id, by] of [["aimLeft", -1], ["aimRight", 1]]) {
  let timer = 0;
  const stop = () => clearInterval(timer);
  $(id).addEventListener("pointerdown", () => {
    stop();
    timer = window.setInterval(() => turnCue(by * 4e-3), 40);
  });
  for (const type of ["pointerup", "pointerleave", "pointercancel"]) $(id).addEventListener(type, stop);
  $(id).addEventListener("click", () => turnCue(by * 4e-3));
}
var KEYS = {
  arrowleft: (fine) => turnCue(fine ? -2e-3 : -0.02),
  arrowright: (fine) => turnCue(fine ? 2e-3 : 0.02),
  arrowup: () => setPower(5),
  arrowdown: () => setPower(-5),
  " ": fire,
  enter: fire,
  i: () => nudge(0, -0.02),
  k: () => nudge(0, 0.02),
  j: () => nudge(-0.02, 0),
  l: () => nudge(0.02, 0),
  r: newGame,
  d: () => flip("cushions"),
  p: () => flip("pockets"),
  v: () => flip("speed"),
  c: () => flip("circles")
};
function nudge(x, y) {
  if (mine() && inHand) moveCue(world.cue.x + x, world.cue.y + y);
}
function setPower(by) {
  if (mine()) {
    power.value = String(Number(power.value) + by);
    update();
  }
}
function flip(key) {
  debug[key] = !debug[key];
  $(`debug-${key}`).checked = debug[key];
  dirty = true;
}
document.addEventListener("keydown", (event) => {
  const key = event.key.toLowerCase(), target = event.target;
  if (!KEYS[key] || event.ctrlKey || event.metaKey || event.altKey) return;
  if (/^( |enter|arrow)/.test(key) && target.closest("button, input, summary, a")) return;
  event.preventDefault();
  if (phase === "over" && (key === " " || key === "enter")) return newGame();
  KEYS[key](event.shiftKey);
});
power.addEventListener("input", update);
$("shootBtn").addEventListener("click", fire);
for (const id of ["newBtn", "againBtn"]) $(id).addEventListener("click", newGame);
document.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => {
  const computer = b.dataset.mode === "computer";
  if (computer === saved.computer) return;
  saved.computer = computer;
  save();
  newGame();
}));
document.querySelectorAll("[data-level]").forEach((b) => b.addEventListener("click", () => {
  saved.level = b.dataset.level;
  save();
  update();
}));
for (const key of ["guide", "sound"]) {
  const box = $(`${key}Toggle`);
  box.checked = saved[key];
  box.addEventListener("change", () => {
    saved[key] = box.checked;
    save();
    dirty = true;
  });
}
Object.keys(debug).forEach((key) => $(`debug-${key}`).addEventListener("change", () => {
  debug[key] = $(`debug-${key}`).checked;
  dirty = true;
}));
var audio = null;
function sound(speed, kind) {
  if (kind === "ball") hits++;
  if (!saved.sound || speed < 0.05 || !navigator.userActivation?.hasBeenActive) return;
  audio ||= new AudioContext();
  const now = audio.currentTime, tone = audio.createOscillator(), gain = audio.createGain();
  const [from, to, length] = { ball: [1900, 1300, 0.04], cushion: [240, 120, 0.07], pocket: [170, 55, 0.24], cue: [900, 380, 0.05] }[kind];
  tone.type = kind === "ball" ? "triangle" : "sine";
  tone.frequency.setValueAtTime(from, now);
  tone.frequency.exponentialRampToValueAtTime(to, now + length);
  gain.gain.setValueAtTime(Math.min(0.25, 0.03 + speed * 0.06), now);
  gain.gain.exponentialRampToValueAtTime(1e-4, now + length);
  tone.connect(gain).connect(audio.destination);
  tone.start(now);
  tone.stop(now + length);
}
world.onHit = sound;
var last = 0;
var frames = 0;
var since = 0;
function frame(now) {
  const delta = Math.min((now - last) / 1e3, 0.1);
  last = now;
  if (phase === "rolling") {
    world.advance(delta);
    dirty = true;
    if (!world.moving) settle();
  }
  frames++;
  if (now - since > 500) {
    const on = Object.values(debug).some(Boolean);
    $("debugInfo").textContent = on ? `${Math.round(frames * 1e3 / (now - since))} frames per second, ${world.balls.filter((b) => !b.potted).length} balls on the table, ${hits} ball hits in this shot.` : "";
    frames = 0;
    since = now;
  }
  if (dirty) {
    dirty = false;
    renderer.draw({ world, guide: saved.guide && mine(), inHand: inHand && mine(), debug, aim: phase === "aim" || phase === "bot" ? { angle, power: pull } : null });
  }
  requestAnimationFrame(frame);
}
new ResizeObserver(() => {
  renderer.resize();
  dirty = true;
}).observe(canvas);
renderer.resize();
newGame();
requestAnimationFrame(frame);
Object.assign(window, { billards: { world, get rules() {
  return rules;
}, get phase() {
  return phase;
}, plan, place, World, Rules } });
