// Draws the table as large as its box allows; in a tall box the table stands upright.

import { H, HEAD_X, FOOT_X, R, W, cushions, pockets, type Ball, type Vec, type World } from './physics';

export const COLORS = ['#f7f5ec', '#eab308', '#1d4ed8', '#d32f2f', '#6d28d9', '#ea6a00', '#15803d', '#7f1d1d', '#161616'];
const FRAME = 0.15;

export interface Scene {
  world: World;
  aim: { angle: number; power: number } | null;
  guide: boolean;
  inHand: boolean;
  debug: { cushions: boolean; pockets: boolean; speed: boolean; circles: boolean };
}

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private scale = 1;
  private upright = false;

  constructor(private canvas: HTMLCanvasElement) { this.ctx = canvas.getContext('2d')!; }

  resize(): void {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.canvas.clientWidth * ratio);
    this.canvas.height = Math.round(this.canvas.clientHeight * ratio);
    this.upright = this.canvas.height > this.canvas.width;
    const long = this.upright ? this.canvas.height : this.canvas.width, short = this.upright ? this.canvas.width : this.canvas.height;
    this.scale = Math.min(long / (W + 2 * FRAME), short / (H + 2 * FRAME));
  }

  /** Page position to table position. */
  toTable(clientX: number, clientY: number): Vec {
    const box = this.canvas.getBoundingClientRect(), k = this.canvas.width / box.width / this.scale;
    const x = (clientX - box.left - box.width / 2) * k, y = (clientY - box.top - box.height / 2) * k;
    return this.upright ? { x: -y, y: x } : { x, y };
  }

  /** How many page pixels a table length covers. */
  pixels(length: number): number { return length * this.scale * this.canvas.clientWidth / this.canvas.width; }

  draw(scene: Scene): void {
    const { ctx, canvas, scale } = this, { world, aim, debug } = scene;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.translate(canvas.width / 2, canvas.height / 2);
    if (this.upright) ctx.rotate(-Math.PI / 2);
    ctx.scale(scale, scale);
    this.table();
    if (debug.cushions) this.lines(cushions, '#ffe94a', 0.006);
    if (debug.pockets) for (const p of pockets) this.ring(p, p.catch, '#ff6b6b');
    if (scene.inHand) this.ring(world.cue, R * 1.9, 'rgba(255,255,255,.75)');
    if (aim && scene.guide) this.guide(world, aim.angle);
    for (const b of world.balls) if (!b.potted) this.ball(b);
    if (aim) this.stick(world.cue, aim.angle, aim.power);
    if (debug.circles) for (const b of world.balls) if (!b.potted) this.ring(b, R + 0.004, '#7dff8a');
    if (debug.speed) this.lines(world.balls.filter(b => !b.potted).map(b => ({ a: b, b: { x: b.x + b.vx * 0.1, y: b.y + b.vy * 0.1 } })), '#ffc864', 0.006);
  }

  private table(): void {
    const { ctx } = this, x = W / 2, y = H / 2;
    const box = (grow: number, radius: number, fill: string | CanvasGradient) => {
      ctx.beginPath(); ctx.roundRect(-x - grow, -y - grow, W + 2 * grow, H + 2 * grow, radius); ctx.fillStyle = fill; ctx.fill();
    };
    const wood = ctx.createLinearGradient(0, -y - FRAME, 0, y + FRAME);
    wood.addColorStop(0, '#7a4a2a'); wood.addColorStop(.5, '#5a3420'); wood.addColorStop(1, '#3f2415');
    box(FRAME, 0.09, wood);
    box(0.052, 0.05, '#0d5230');
    const felt = ctx.createRadialGradient(0, 0, 0.1, 0, 0, W * 0.62);
    felt.addColorStop(0, '#1f8a52'); felt.addColorStop(1, '#136239');
    box(0, 0, felt);

    // Diamonds on the wood help to judge angles.
    ctx.fillStyle = 'rgba(255,236,205,.75)';
    for (const s of [-1, 1]) {
      for (const i of [-3, -2, -1, 1, 2, 3]) this.dot(i * W / 8, s * (y + FRAME * .68), 0.008);
      for (const i of [-1, 0, 1]) this.dot(s * (x + FRAME * .68), i * H / 4, 0.008);
    }
    ctx.fillStyle = 'rgba(255,255,255,.4)';
    this.dot(FOOT_X, 0, 0.007);
    this.lines([{ a: { x: HEAD_X, y: -y }, b: { x: HEAD_X, y } }], 'rgba(255,255,255,.16)', 0.004);

    this.lines(cushions, '#0a3f25', 0.008);
    for (const p of pockets) {
      ctx.fillStyle = '#2a170d'; this.dot(p.x, p.y, 0.072);
      ctx.fillStyle = '#050505'; this.dot(p.x, p.y, 0.061);
    }
  }

  private ball(b: Ball): void {
    const { ctx } = this, color = COLORS[b.id > 8 ? b.id - 8 : b.id];
    ctx.fillStyle = 'rgba(0,0,0,.3)'; this.dot(b.x + R * .2, b.y + R * .25, R);
    ctx.fillStyle = b.kind === 'stripe' ? COLORS[0] : color; this.dot(b.x, b.y, R);
    ctx.save();
    ctx.translate(b.x, b.y);
    if (this.upright) ctx.rotate(Math.PI / 2);
    if (b.kind === 'stripe') {
      ctx.save();
      ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.clip();
      ctx.fillStyle = color; ctx.fillRect(-R, -R * .56, 2 * R, R * 1.12);
      ctx.restore();
    }
    if (b.id) {
      ctx.fillStyle = COLORS[0]; this.dot(0, 0, R * .52);
      // Text is drawn in pixels: the table unit is too small for a font size.
      ctx.scale(R / 20, R / 20);
      ctx.fillStyle = '#161616'; ctx.font = '700 13px Inter, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(b.id), 0, 1);
      ctx.scale(20 / R, 20 / R);
    }
    const shine = ctx.createRadialGradient(-R * .35, -R * .4, 0, 0, 0, R);
    shine.addColorStop(0, 'rgba(255,255,255,.55)'); shine.addColorStop(.35, 'rgba(255,255,255,.08)'); shine.addColorStop(1, 'rgba(0,0,0,.22)');
    ctx.fillStyle = shine; this.dot(0, 0, R);
    ctx.restore();
  }

  /** The line to the first ball or cushion, the cue ball there, and where the ball goes. */
  private guide(world: World, angle: number): void {
    const cue = world.cue, dx = Math.cos(angle), dy = Math.sin(angle);
    let length = Infinity, hit: Ball | null = null;
    if (dx) length = Math.min(length, (Math.sign(dx) * (W / 2 - R) - cue.x) / dx);
    if (dy) length = Math.min(length, (Math.sign(dy) * (H / 2 - R) - cue.y) / dy);
    for (const b of world.balls) {
      if (b.potted || b.id === 0) continue;
      const along = (b.x - cue.x) * dx + (b.y - cue.y) * dy, off = (b.x - cue.x) * dy - (b.y - cue.y) * dx;
      if (along <= 0 || Math.abs(off) >= 2 * R) continue;
      const at = along - Math.sqrt(4 * R * R - off * off);
      if (at < length) { length = at; hit = b; }
    }
    const end = { x: cue.x + dx * length, y: cue.y + dy * length };
    this.lines([{ a: cue, b: end }], 'rgba(255,255,255,.6)', 0.004);
    this.ring(end, R, 'rgba(255,255,255,.8)');
    if (!hit) return;
    const nx = (hit.x - end.x) / (2 * R), ny = (hit.y - end.y) / (2 * R);
    this.lines([{ a: hit, b: { x: hit.x + nx * 0.2, y: hit.y + ny * 0.2 } }], 'rgba(255,226,120,.9)', 0.005);
  }

  private stick(cue: Vec, angle: number, power: number): void {
    const { ctx } = this;
    ctx.save();
    ctx.translate(cue.x, cue.y); ctx.rotate(angle); ctx.translate(-R * 1.5 - power * 0.3, 0);
    ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(-1.1, 0.008, 1.1, 0.014);
    const taper = (from: number, to: number, fill: string) => {
      const half = (at: number) => 0.0065 + at * 0.0075;
      ctx.beginPath(); ctx.moveTo(-from, -half(from)); ctx.lineTo(-to, -half(to)); ctx.lineTo(-to, half(to)); ctx.lineTo(-from, half(from)); ctx.fillStyle = fill; ctx.fill();
    };
    taper(0, 0.012, '#5aa9e6'); taper(0.012, 0.03, '#fbf6e8'); taper(0.03, 0.7, '#e2bd7c'); taper(0.7, 1.1, '#3a1c12');
    ctx.restore();
  }

  private dot(x: number, y: number, radius: number): void { const { ctx } = this; ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill(); }
  private ring(at: Vec, radius: number, color: string): void { const { ctx } = this; ctx.beginPath(); ctx.arc(at.x, at.y, radius, 0, Math.PI * 2); ctx.strokeStyle = color; ctx.lineWidth = 0.004; ctx.stroke(); }
  private lines(list: { a: Vec; b: Vec }[], color: string, width: number): void {
    const { ctx } = this;
    ctx.beginPath();
    for (const { a, b } of list) { ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); }
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.stroke();
  }
}
