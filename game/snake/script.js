const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const TILE_COUNT = 20;
const GRID_SIZE = 20;
const BITES_PER_LEVEL = 5;
const TICKS = [130, 118, 107, 97, 88, 80, 73, 67, 62, 58, 55];
const OPPOSITE = { up: 'down', down: 'up', left: 'right', right: 'left' };
const MODE_HINTS = {
	greedy: 'Takes the shortest way to the food and traps itself sooner or later.',
	safe: 'Prefers open space over food.',
	balanced: 'Weighs food against open space.',
	survival: 'Circles behind its own tail and only fetches food when it gets hungry.',
	perfect: 'Follows a loop through every square, so it never dies and fills the board.'
};
const $ = id => document.getElementById(id);

let state = {
	snake: [],
	food: null,
	direction: 'right',
	turns: [],            // steering not yet used, at most two
	score: 0,
	highScore: parseInt(localStorage.getItem('snakeHigh')) || 0,
	speedLevel: 1,
	lastTime: 0,
	timeAccumulator: 0,
	aiMode: false,
	aiType: 'balanced',
	aiHelped: false,      // a run the AI touched does not count as your best
	phase: 'ready'        // ready | playing | paused | over
};

function init() {
	state.snake = [];
	for (let i = 0; i < 5; i++) state.snake.push({ x: 10 - i, y: 10 });
	state.direction = 'right';
	state.turns = [];
	state.hungry = 0;       // steps since the last bite
	state.food = spawnFood();
	state.score = 0;
	state.speedLevel = 1;
	state.timeAccumulator = 0;
	state.aiHelped = state.aiMode;
	state.phase = 'ready';
	updateUI();
}

// The body must lie along the loop in order; then any jump that stays between
// head and tail is safe, and the loop itself always is.
function perfectMove() {
	const index = state.snake.map(getCycleIndex);
	const size = hamiltonianPath.length;
	let covered = 0;
	for (let i = 1; i < index.length; i++) covered += cycleDistance(index[i], index[i - 1]);
	const loop = followCycle();
	if (covered >= size) return simulateMove(loop) ? loop : balancedMove();

	const toFood = cycleDistance(index[0], getCycleIndex(state.food));
	const toTail = cycleDistance(index[0], index[index.length - 1]);
	let best = loop, bestJump = 1;
	for (const move of getSafeMoves()) {
		const jump = cycleDistance(index[0], getCycleIndex(simulateMove(move).head));
		if (jump > bestJump && jump <= toFood && jump < toTail) { best = move; bestJump = jump; }
	}
	return best;
}

function getCycleIndex(pos) {
	return hamiltonianPath.findIndex(p => p.x === pos.x && p.y === pos.y);
}

function cycleDistance(from, to) {
	if (to >= from) return to - from;
	return hamiltonianPath.length - from + to;
}

function followCycle() {
	const head = state.snake[0];
	const index = getCycleIndex(head);
	const next = hamiltonianPath[(index + 1) % hamiltonianPath.length];
	return directionTo(head, next);
}

function directionTo(from, to) {
	if (to.x === (from.x + 1) % TILE_COUNT) return 'right';
	if (to.x === (from.x - 1 + TILE_COUNT) % TILE_COUNT) return 'left';
	if (to.y === (from.y + 1) % TILE_COUNT) return 'down';
	if (to.y === (from.y - 1 + TILE_COUNT) % TILE_COUNT) return 'up';
}

function spawnFood() {
	const free = [];
	for (let y = 0; y < TILE_COUNT; y++) for (let x = 0; x < TILE_COUNT; x++) {
		if (!state.snake.some(s => s.x === x && s.y === y)) free.push({ x, y });
	}
	return free[Math.floor(Math.random() * free.length)] || null;
}

function startGame() {
	if (state.phase === 'over') init();
	state.phase = 'playing';
	state.lastTime = performance.now();
	updateUI();
	requestAnimationFrame(gameLoop);
}

function togglePause() {
	if (state.phase === 'paused') return startGame();
	if (state.phase !== 'playing') return;
	state.phase = 'paused';
	updateUI();
}

function gameOver(won) {
	state.phase = 'over';
	state.overAt = performance.now();
	const best = !state.aiHelped && state.score > state.highScore;
	if (best) {
		state.highScore = state.score;
		try { localStorage.setItem('snakeHigh', state.highScore); } catch {}
	}
	$('overTitle').textContent = won ? 'Board filled!' : 'Game over';
	$('finalScore').textContent = state.score;
	$('newBest').hidden = !best;
	updateUI();
}

function gameLoop(ts) {
	if (state.phase !== 'playing') return;
	state.timeAccumulator += Math.min(Math.max(ts - state.lastTime, 0), 250);
	state.lastTime = ts;
	const interval = TICKS[state.speedLevel - 1];
	while (state.timeAccumulator >= interval && state.phase === 'playing') {
		state.timeAccumulator -= interval;
		gameLogic();
	}
	draw();
	requestAnimationFrame(gameLoop);
}

//// AI ////

function getAIMove() {
	if (!state.aiMode) return null;

	switch (state.aiType) {
		case 'greedy': return greedyMove();
		case 'safe': return safeMove();
		case 'survival': return state.hungry > 80 ? safeMove() : followTail();
		case 'balanced': return balancedMove();
		case 'perfect': return perfectMove();
	}
}

// Greedy
function greedyMove() {
	const moves = getSafeMoves();
	let best = moves[0];
	let bestDist = Infinity;

	for (const m of moves) {
		const sim = simulateMove(m);
		const dist = bfsDistance(sim.head, state.food, sim.snake);
		if (dist < bestDist) {
			bestDist = dist;
			best = m;
		}
	}
	return best;
}

// Safe
function safeMove() {
	return scoredMove({ spaceWeight: 2, foodWeight: 1, survivalWeight: 1000 });
}

// Balanced
function balancedMove() {
	return scoredMove({ spaceWeight: 1.5, foodWeight: 2, survivalWeight: 800 });
}

// Shared scoring
function scoredMove(weights) {
	const moves = getSafeMoves();
	let bestMove = null;
	let bestScore = -Infinity;

	for (const move of moves) {
		const sim = simulateMove(move);
		if (!sim) continue;

		// Lookahead (simulate future)
		const survivalDepth = simulateFuture(sim.snake, 4);

		const dist = bfsDistance(sim.head, state.food, sim.snake);
		// Growing takes one square away; that is no reason to avoid food.
		const space = floodFill(sim.head, sim.snake) + sim.snake.length - state.snake.length;

		const tailReachable =
			bfsDistance(sim.head, sim.snake[sim.snake.length - 1], sim.snake) !== Infinity;

		let score = 0;

		// punish future death
		if (!survivalDepth) score -= 2000;

		// punish no tail access
		if (!tailReachable) score -= weights.survivalWeight;

		// prefer space
		score += space * weights.spaceWeight;

		// food attraction
		if (dist !== Infinity) score += (50 - dist) * weights.foodWeight;

		if (score > bestScore) {
			bestScore = score;
			bestMove = move;
		}
	}

	return bestMove || followTail();
}

function simulateFuture(snake, depth) {
	let testSnake = [...snake];

	for (let i = 0; i < depth; i++) {
		const moves = getFutureSafeMoves(testSnake);
		if (moves.length === 0) return false;

		// pick safest move (max space)
		let bestMove = moves[0];
		let bestSpace = -1;

		for (const m of moves) {
			const sim = simulateFutureMove(testSnake, m);
			const space = floodFill(sim.head, sim.snake);

			if (space > bestSpace) {
				bestSpace = space;
				bestMove = m;
			}
		}

		const result = simulateFutureMove(testSnake, bestMove);
		testSnake = result.snake;
	}

	return true;
}

function getFutureSafeMoves(snake) {
	return Object.keys(OPPOSITE).filter(move => simulateFutureMove(snake, move));
}

function simulateFutureMove(snake, move) {
	const newSnake = [...snake];
	const head = { ...newSnake[0] };

	if (move === 'up') head.y--;
	if (move === 'down') head.y++;
	if (move === 'left') head.x--;
	if (move === 'right') head.x++;

	if (head.x < 0) head.x = TILE_COUNT - 1;
	if (head.x >= TILE_COUNT) head.x = 0;
	if (head.y < 0) head.y = TILE_COUNT - 1;
	if (head.y >= TILE_COUNT) head.y = 0;

	newSnake.pop(); // the tail moves on in the same step
	if (newSnake.some(s => s.x === head.x && s.y === head.y)) return null;
	newSnake.unshift(head);

	return { head, snake: newSnake };
}

function isWrapMove(head, move) {
	if (move === 'left' && head.x === 0) return true;
	if (move === 'right' && head.x === TILE_COUNT - 1) return true;
	if (move === 'up' && head.y === 0) return true;
	if (move === 'down' && head.y === TILE_COUNT - 1) return true;
	return false;
}

// Helpers
function getSafeMoves() {
	return Object.keys(OPPOSITE).filter(move => OPPOSITE[state.direction] !== move && simulateMove(move));
}

function simulateMove(move) {
	const snake = [...state.snake];
	const head = { ...snake[0] };

	if (move === 'up') head.y--;
	if (move === 'down') head.y++;
	if (move === 'left') head.x--;
	if (move === 'right') head.x++;

	if (head.x < 0) head.x = TILE_COUNT - 1;
	if (head.x >= TILE_COUNT) head.x = 0;
	if (head.y < 0) head.y = TILE_COUNT - 1;
	if (head.y >= TILE_COUNT) head.y = 0;

	if (!(head.x === state.food.x && head.y === state.food.y)) snake.pop();
	if (snake.some(s => s.x === head.x && s.y === head.y)) return null;
	snake.unshift(head);

	return { head, snake };
}

const cell = (x, y) => ((y + TILE_COUNT) % TILE_COUNT) * TILE_COUNT + (x + TILE_COUNT) % TILE_COUNT;

// Steps from start to a target, and how many squares it can reach around the snake.
function reach(start, snake, target) {
	const taken = new Set(snake.map(s => cell(s.x, s.y)));
	if (target) taken.delete(cell(target.x, target.y));
	taken.add(cell(start.x, start.y));
	const queue = [{ ...start, dist: 0 }];
	for (const { x, y, dist } of queue) {
		if (target && x === target.x && y === target.y) return { count: queue.length, dist };
		for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
			const at = cell(x + dx, y + dy);
			if (taken.has(at)) continue;
			taken.add(at);
			queue.push({ x: at % TILE_COUNT, y: Math.floor(at / TILE_COUNT), dist: dist + 1 });
		}
	}
	return { count: queue.length - 1, dist: Infinity };
}

const bfsDistance = (start, target, snake) => reach(start, snake, target).dist;
const floodFill = (start, snake) => reach(start, snake).count;

// Survival
function followTail() {
	const tail = state.snake[state.snake.length - 1];
	const moves = getSafeMoves();

	let bestMove = null;
	let bestScore = -Infinity;

	for (const m of moves) {
		const sim = simulateMove(m);
		if (!sim) continue;

		const dist = bfsDistance(sim.head, tail, sim.snake);
		const space = floodFill(sim.head, sim.snake);

		let score = 0;

		// prefer tail following
		score += (50 - dist);

		// strongly prefer large open areas
		score += space * 3;

		// avoid wrap traps
		if (isWrapMove(state.snake[0], m)) score -= 20;

		if (score > bestScore) {
			bestScore = score;
			bestMove = m;
		}
	}

	return bestMove;
}

//// GAME LOGIC ////

function gameLogic() {
	const turn = state.aiMode ? getAIMove() : state.turns.shift();
	if (turn && OPPOSITE[state.direction] !== turn) state.direction = turn;

	const head = { ...state.snake[0] };
	if (state.direction === 'up') head.y--;
	if (state.direction === 'down') head.y++;
	if (state.direction === 'left') head.x--;
	if (state.direction === 'right') head.x++;
	head.x = (head.x + TILE_COUNT) % TILE_COUNT;
	head.y = (head.y + TILE_COUNT) % TILE_COUNT;

	const eats = head.x === state.food.x && head.y === state.food.y;
	if (!eats) state.snake.pop(); // the tail moves out of the way first
	if (state.snake.some(s => s.x === head.x && s.y === head.y)) return gameOver(false);
	state.snake.unshift(head);
	state.hungry = eats ? 0 : state.hungry + 1;
	if (!eats) return;

	state.score += 10;
	state.speedLevel = Math.min(1 + Math.floor(state.score / 10 / BITES_PER_LEVEL), TICKS.length);
	state.food = spawnFood();
	if (!state.food) return gameOver(true);
	updateUI();
}

//// UI ////

function toggleAI() {
	setAI(!state.aiMode);
}

function setAI(on) {
	state.aiMode = on;
	state.turns = [];
	if (on) state.aiHelped = true;
	if (on && (state.phase === 'ready' || state.phase === 'over')) startGame();
	else updateUI();
}

function cycleAI() {
	const modes = Object.keys(MODE_HINTS);
	setStrategy(modes[(modes.indexOf(state.aiType) + 1) % modes.length]);
}

function setStrategy(type) {
	state.aiType = type;
	updateUI();
}

let hamiltonianPath = [];

function generateHamiltonianCycle() {
	hamiltonianPath = [];

	for (let y = 0; y < TILE_COUNT; y++) {
		if (y % 2 === 0) {
			for (let x = 0; x < TILE_COUNT; x++) {
				hamiltonianPath.push({ x, y });
			}
		} else {
			for (let x = TILE_COUNT - 1; x >= 0; x--) {
				hamiltonianPath.push({ x, y });
			}
		}
	}
}

function resize() {
	const size = Math.round(canvas.clientWidth * Math.min(window.devicePixelRatio || 1, 2)) || 400;
	if (canvas.width !== size) canvas.width = canvas.height = size;
	draw();
}

function draw() {
	const side = TILE_COUNT * GRID_SIZE;
	ctx.setTransform(canvas.width / side, 0, 0, canvas.height / side, 0, 0);
	ctx.fillStyle = '#05100a';
	ctx.fillRect(0, 0, side, side);

	// Checkered screen, so distances are easy to read.
	ctx.fillStyle = 'rgba(77,255,124,.035)';
	for (let y = 0; y < TILE_COUNT; y++) for (let x = y % 2; x < TILE_COUNT; x += 2) ctx.fillRect(x * GRID_SIZE, y * GRID_SIZE, GRID_SIZE, GRID_SIZE);

	if (state.aiMode && $('planToggle').checked) drawPlan();

	if (state.food) {
		ctx.fillStyle = '#ff4fd8';
		ctx.beginPath();
		ctx.roundRect(state.food.x * GRID_SIZE + 3, state.food.y * GRID_SIZE + 3, GRID_SIZE - 6, GRID_SIZE - 6, 5);
		ctx.fill();
	}

	state.snake.forEach((seg, idx) => {
		const x = seg.x * GRID_SIZE, y = seg.y * GRID_SIZE;
		ctx.fillStyle = idx === 0 ? '#7dff9c' : `rgb(20, ${Math.round(225 - 120 * idx / state.snake.length)}, 80)`;
		ctx.beginPath();
		ctx.roundRect(x + 1, y + 1, GRID_SIZE - 2, GRID_SIZE - 2, idx === 0 ? 6 : 4);
		ctx.fill();
		if (idx > 0) return;
		const ahead = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[state.direction];
		ctx.fillStyle = '#04140a';
		for (const side of [-4, 4]) ctx.fillRect(x + 8.5 + ahead[0] * 4 + ahead[1] * side, y + 8.5 + ahead[1] * 4 + ahead[0] * side, 3, 3);
	});
}

// What the AI works with: its loop, or the squares it can still reach.
function drawPlan() {
	if (state.aiType === 'perfect') {
		ctx.strokeStyle = 'rgba(90,190,255,.28)';
		ctx.lineWidth = 1.5;
		ctx.beginPath();
		hamiltonianPath.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo']((p.x + .5) * GRID_SIZE, (p.y + .5) * GRID_SIZE));
		ctx.stroke();
		return;
	}
	ctx.fillStyle = 'rgba(60,200,255,.1)';
	const taken = new Set(state.snake.map(s => `${s.x},${s.y}`));
	const queue = [state.snake[0]];
	while (queue.length) {
		const { x, y } = queue.pop();
		for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
			const nx = (x + dx + TILE_COUNT) % TILE_COUNT, ny = (y + dy + TILE_COUNT) % TILE_COUNT, key = `${nx},${ny}`;
			if (taken.has(key)) continue;
			taken.add(key);
			ctx.fillRect(nx * GRID_SIZE, ny * GRID_SIZE, GRID_SIZE, GRID_SIZE);
			queue.push({ x: nx, y: ny });
		}
	}
}

function updateUI() {
	$('scoreBoard').textContent = state.score;
	$('highScore').textContent = state.highScore;
	$('speedDisplay').textContent = `${+(TICKS[0] / TICKS[state.speedLevel - 1]).toFixed(1)}x`;
	$('aiBtn').checked = state.aiMode;
	$('modeBtn').value = state.aiType;
	$('modeHint').textContent = MODE_HINTS[state.aiType];
	$('startModal').hidden = state.phase !== 'ready';
	$('pauseModal').hidden = state.phase !== 'paused';
	$('gameOverModal').hidden = state.phase !== 'over';
	$('pauseBtn').disabled = state.phase !== 'playing' && state.phase !== 'paused';
	draw();
}

function resetGame() {
	init();
	startGame();
}

function steer(direction) {
	if (state.phase === 'over' && performance.now() - state.overAt < 600) return; // still mashing the keys
	if (state.phase !== 'playing') startGame();
	const last = state.turns.at(-1) || state.direction;
	if (direction !== last && direction !== OPPOSITE[last] && state.turns.length < 2) state.turns.push(direction);
}

const KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right' };
document.addEventListener('keydown', e => {
	if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest('select')) return;
	const pauseKey = e.code === 'KeyP' || e.code === 'Space' && !e.target.closest('button, input');
	if (!KEYS[e.code] && !pauseKey) return;
	e.preventDefault();
	if (KEYS[e.code]) steer(KEYS[e.code]);
	else if (state.phase === 'ready' || state.phase === 'over') startGame();
	else togglePause();
});

// Swipe: every stretch of finger movement steers once, without lifting.
let touch = null;
canvas.addEventListener('pointerdown', e => { touch = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', e => {
	if (!touch) return;
	const dx = e.clientX - touch.x, dy = e.clientY - touch.y;
	if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
	steer(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
	touch = { x: e.clientX, y: e.clientY };
});
for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, () => { touch = null; });
document.querySelectorAll('[data-dir]').forEach(button => {
	button.addEventListener('pointerdown', () => steer(button.dataset.dir));
	button.addEventListener('click', e => { if (!e.detail) steer(button.dataset.dir); }); // keyboard
});

$('aiBtn').addEventListener('change', toggleAI);
$('modeBtn').addEventListener('change', e => setStrategy(e.target.value));
$('planToggle').addEventListener('change', draw);
$('pauseBtn').addEventListener('click', togglePause);
for (const id of ['startBtn', 'resumeBtn']) $(id).addEventListener('click', () => { document.activeElement.blur(); startGame(); });
for (const id of ['newBtn', 'againBtn']) $(id).addEventListener('click', () => { document.activeElement.blur(); resetGame(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && state.phase === 'playing') togglePause(); });

generateHamiltonianCycle();
init();
new ResizeObserver(resize).observe(canvas);
