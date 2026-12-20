// Turns, controls and the page around the table.

import { H, MAX_SPEED, R, W, World, type Vec } from './physics';
import { Rules, groupName } from './rules';
import { plan, place, type Level } from './bot';
import { COLORS, Renderer } from './render';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const STORE = 'urage.billards.v1';
const saved = { computer: true, level: 'medium' as Level, guide: true, sound: true };
try { Object.assign(saved, JSON.parse(localStorage.getItem(STORE) || '{}')); } catch { /* blocked storage: play with the defaults */ }

type Phase = 'aim' | 'rolling' | 'bot' | 'over';
const canvas = $<HTMLCanvasElement>('gameCanvas');
const power = $<HTMLInputElement>('power');
const renderer = new Renderer(canvas);
const world = new World();
let rules = new Rules();
let phase: Phase = 'aim';
let angle = 0, pull = 0, inHand = false, targets: number[] = [];
let drag: { kind: 'aim' | 'pull' | 'cue'; from: Vec } | null = null;
let dirty = true, game = 0, hits = 0;

const debug = { cushions: false, pockets: false, speed: false, circles: false };
const names = () => saved.computer ? ['Player 1', 'Computer'] : ['Player 1', 'Player 2'];
const mine = () => phase === 'aim';

// ---- turns ----------------------------------------------------------------

function newGame(): void {
  game++;
  rules = new Rules();
  world.rack();
  inHand = false;
  angle = 0;
  say(`${names()[0]} breaks.`);
  startTurn();
}

function startTurn(): void {
  phase = saved.computer && rules.turn === 1 ? 'bot' : 'aim';
  pull = 0;
  update();
  if (phase === 'bot') void botTurn();
}

function shoot(strength: number): void {
  targets = rules.targets(world);
  inHand = false;
  drag = null;
  hits = 0;
  phase = 'rolling';
  world.shoot(angle, strength);
  sound(strength * MAX_SPEED, 'cue');
  update();
}

function settle(): void {
  const verdict = rules.judge(world.shot, targets, names());
  if (verdict.respotEight) world.respot(8, W / 4);
  if (world.cue.potted) world.respot(0, -W / 4);
  inHand = verdict.foul;
  say(verdict.text, verdict.foul);
  if (rules.winner === null) return startTurn();
  phase = 'over';
  inHand = false;
  $('overTitle').textContent = `${names()[rules.winner]} wins`;
  $('overText').textContent = verdict.text;
  update();
}

async function botTurn(): Promise<void> {
  const current = game, pause = (ms: number) => new Promise(done => setTimeout(done, ms));
  await pause(500);
  if (current !== game) return;
  if (inHand) { Object.assign(world.cue, place(world, rules)); dirty = true; await pause(400); }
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

// ---- page -----------------------------------------------------------------

function say(text: string, foul = false): void {
  $('message').textContent = text;
  $('message').dataset.tone = foul ? 'error' : '';
}

function update(): void {
  dirty = true;
  names().forEach((name, player) => {
    const box = $(`player${player}`), group = rules.groups[player], left = rules.left(world, player);
    box.classList.toggle('active', rules.turn === player && phase !== 'over');
    box.querySelector('strong')!.textContent = name;
    const ids = group ? [1, 2, 3, 4, 5, 6, 7].map(i => group === 'solid' ? i : i + 8) : [];
    box.querySelector('.bil-balls')!.innerHTML = ids.length
      ? ids.map(id => `<i class="${left.includes(id) ? '' : 'gone'} ${id > 8 ? 'stripe' : ''}" style="--ball:${COLORS[id > 8 ? id - 8 : id]}"></i>`).join('')
      : 'Open table';
    box.title = group ? `${name} plays ${groupName(group)}, ${left.length} left` : `${name}: no group yet`;
  });
  $('over').hidden = phase !== 'over';
  for (const id of ['shootBtn', 'aimLeft', 'aimRight', 'power']) ($(id) as HTMLButtonElement).disabled = !mine();
  $('hint').textContent = inHand && mine() ? 'Ball in hand: drag the white ball where you want it.' : 'Drag on the table to aim. Pull the cue back to shoot, or set the power and press Shoot.';
  $('powerValue').textContent = `${power.value}%`;
  $('level').hidden = !saved.computer;
  document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.mode === 'computer') === saved.computer)));
  document.querySelectorAll<HTMLButtonElement>('[data-level]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.level === saved.level)));
}

function save(): void {
  try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch { /* nothing to do */ }
}

// ---- aiming ---------------------------------------------------------------

function turnCue(by: number): void {
  if (!mine()) return;
  angle += by;
  dirty = true;
}

function moveCue(x: number, y: number): void {
  x = Math.max(R - W / 2, Math.min(W / 2 - R, x));
  y = Math.max(R - H / 2, Math.min(H / 2 - R, y));
  if (!world.fits(x, y)) return;
  Object.assign(world.cue, { x, y });
  dirty = true;
}

function fire(): void { if (mine()) shoot(Number(power.value) / 100); }

canvas.addEventListener('pointerdown', event => {
  if (!mine() || event.button) return;
  const at = renderer.toTable(event.clientX, event.clientY), cue = world.cue;
  const dx = at.x - cue.x, dy = at.y - cue.y, reach = Math.max(R * 1.6, R * 22 / renderer.pixels(R));
  const behind = -(dx * Math.cos(angle) + dy * Math.sin(angle)), off = Math.abs(dx * Math.sin(angle) - dy * Math.cos(angle));
  const kind = inHand && Math.hypot(dx, dy) < reach ? 'cue' : behind > 0 && off < reach ? 'pull' : 'aim';
  drag = { kind, from: at };
  canvas.setPointerCapture(event.pointerId);
  if (kind === 'aim') { angle = Math.atan2(dy, dx); dirty = true; }
});

canvas.addEventListener('pointermove', event => {
  if (!drag) return;
  const at = renderer.toTable(event.clientX, event.clientY), cue = world.cue;
  if (drag.kind === 'cue') moveCue(at.x, at.y);
  else if (drag.kind === 'aim') angle = Math.atan2(at.y - cue.y, at.x - cue.x);
  else {
    const back = (drag.from.x - at.x) * Math.cos(angle) + (drag.from.y - at.y) * Math.sin(angle);
    pull = Math.max(0, Math.min(1, back / 0.5));
    power.value = String(Math.max(5, Math.round(pull * 100)));
    $('powerValue').textContent = `${power.value}%`;
  }
  dirty = true;
});

canvas.addEventListener('pointerup', () => {
  const release = drag?.kind === 'pull' ? pull : 0;
  drag = null;
  pull = 0;
  dirty = true;
  if (release >= 0.05 && mine()) shoot(release);
});
canvas.addEventListener('pointercancel', () => { drag = null; pull = 0; dirty = true; });

for (const [id, by] of [['aimLeft', -1], ['aimRight', 1]] as const) {
  let timer = 0;
  const stop = () => clearInterval(timer);
  $(id).addEventListener('pointerdown', () => { stop(); timer = window.setInterval(() => turnCue(by * 0.004), 40); });
  for (const type of ['pointerup', 'pointerleave', 'pointercancel']) $(id).addEventListener(type, stop);
  $(id).addEventListener('click', () => turnCue(by * 0.004));
}

const KEYS: Record<string, (fine: boolean) => void> = {
  arrowleft: fine => turnCue(fine ? -0.002 : -0.02),
  arrowright: fine => turnCue(fine ? 0.002 : 0.02),
  arrowup: () => setPower(5),
  arrowdown: () => setPower(-5),
  ' ': fire, enter: fire,
  i: () => nudge(0, -0.02), k: () => nudge(0, 0.02), j: () => nudge(-0.02, 0), l: () => nudge(0.02, 0),
  r: newGame,
  d: () => flip('cushions'), p: () => flip('pockets'), v: () => flip('speed'), c: () => flip('circles'),
};
function nudge(x: number, y: number): void { if (mine() && inHand) moveCue(world.cue.x + x, world.cue.y + y); }
function setPower(by: number): void { if (mine()) { power.value = String(Number(power.value) + by); update(); } }
function flip(key: keyof typeof debug): void {
  debug[key] = !debug[key];
  $<HTMLInputElement>(`debug-${key}`).checked = debug[key];
  dirty = true;
}
document.addEventListener('keydown', event => {
  const key = event.key.toLowerCase(), target = event.target as HTMLElement;
  if (!KEYS[key] || event.ctrlKey || event.metaKey || event.altKey) return;
  if (/^( |enter|arrow)/.test(key) && target.closest('button, input, summary, a')) return;
  event.preventDefault();
  if (phase === 'over' && (key === ' ' || key === 'enter')) return newGame();
  KEYS[key](event.shiftKey);
});

power.addEventListener('input', update);
$('shootBtn').addEventListener('click', fire);
for (const id of ['newBtn', 'againBtn']) $(id).addEventListener('click', newGame);
document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach(b => b.addEventListener('click', () => {
  const computer = b.dataset.mode === 'computer';
  if (computer === saved.computer) return;
  saved.computer = computer;
  save();
  newGame();
}));
document.querySelectorAll<HTMLButtonElement>('[data-level]').forEach(b => b.addEventListener('click', () => { saved.level = b.dataset.level as Level; save(); update(); }));
for (const key of ['guide', 'sound'] as const) {
  const box = $<HTMLInputElement>(`${key}Toggle`);
  box.checked = saved[key];
  box.addEventListener('change', () => { saved[key] = box.checked; save(); dirty = true; });
}
(Object.keys(debug) as (keyof typeof debug)[]).forEach(key => $(`debug-${key}`).addEventListener('change', () => { debug[key] = $<HTMLInputElement>(`debug-${key}`).checked; dirty = true; }));

// ---- sound ----------------------------------------------------------------

let audio: AudioContext | null = null;
function sound(speed: number, kind: 'ball' | 'cushion' | 'pocket' | 'cue'): void {
  if (kind === 'ball') hits++;
  if (!saved.sound || speed < 0.05 || !navigator.userActivation?.hasBeenActive) return;
  audio ||= new AudioContext();
  const now = audio.currentTime, tone = audio.createOscillator(), gain = audio.createGain();
  const [from, to, length] = { ball: [1900, 1300, 0.04], cushion: [240, 120, 0.07], pocket: [170, 55, 0.24], cue: [900, 380, 0.05] }[kind];
  tone.type = kind === 'ball' ? 'triangle' : 'sine';
  tone.frequency.setValueAtTime(from, now);
  tone.frequency.exponentialRampToValueAtTime(to, now + length);
  gain.gain.setValueAtTime(Math.min(0.25, 0.03 + speed * 0.06), now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + length);
  tone.connect(gain).connect(audio.destination);
  tone.start(now);
  tone.stop(now + length);
}
world.onHit = sound;

// ---- frames ---------------------------------------------------------------

let last = 0, frames = 0, since = 0;
function frame(now: number): void {
  const delta = Math.min((now - last) / 1000, 0.1);
  last = now;
  if (phase === 'rolling') {
    world.advance(delta);
    dirty = true;
    if (!world.moving) settle();
  }
  frames++;
  if (now - since > 500) {
    const on = Object.values(debug).some(Boolean);
    $('debugInfo').textContent = on ? `${Math.round(frames * 1000 / (now - since))} frames per second, ${world.balls.filter(b => !b.potted).length} balls on the table, ${hits} ball hits in this shot.` : '';
    frames = 0;
    since = now;
  }
  if (dirty) {
    dirty = false;
    renderer.draw({ world, guide: saved.guide && mine(), inHand: inHand && mine(), debug, aim: phase === 'aim' || phase === 'bot' ? { angle, power: pull } : null });
  }
  requestAnimationFrame(frame);
}

new ResizeObserver(() => { renderer.resize(); dirty = true; }).observe(canvas);
renderer.resize();
newGame();
requestAnimationFrame(frame);
Object.assign(window, { billards: { world, get rules() { return rules; }, get phase() { return phase; }, plan, place, World, Rules } });
