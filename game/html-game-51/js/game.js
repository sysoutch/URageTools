// phase: inherit (take the points or not), ready (first roll), rolling, pick, bust, over
const Game = { players: [], current: 0, phase: 'ready', dice: [], kept: [], selected: [], turnScore: 0, offer: null, chase: null };
let timer = 0;

const player = () => Game.players[Game.current];
const selectedValues = () => Game.selected.map(i => Game.dice[i]);
const pendingScore = () => Game.turnScore + getScore(selectedValues());
const diceLeft = () => Game.dice.length - Game.selected.length || (Rules.enableHotDice ? Rules.numDice : 0);
const canKeep = () => Game.phase === 'pick' && isScoring(selectedValues());
const canRoll = () => Game.phase === 'ready' || (canKeep() && diceLeft() > 0);

function later(action, ms) {
  clearTimeout(timer);
  timer = setTimeout(action, ms);
}

function makePlayers() {
  const [first, second] = Rules.playerNames;
  const others = Rules.cpuEnabled
    ? Array.from({ length: Rules.cpuCount }, (_, i) => ({ name: i ? `${second || 'CPU'} ${i + 1}` : second || 'CPU', cpu: true }))
    : [{ name: second || 'Player 2', cpu: false }];
  return [{ name: first || 'Player 1', cpu: false }, ...others].map(p => ({ ...p, score: 0 }));
}

function resetGame() {
  clearTimeout(timer);
  Object.assign(Game, { players: makePlayers(), current: 0, offer: null, chase: null });
  clearLog();
  showNotification(`New game to ${Rules.targetScore.toLocaleString()} points. ${player().name} starts.`);
  beginTurn();
}

function beginTurn() {
  Object.assign(Game, { phase: Game.offer ? 'inherit' : 'ready', dice: [], kept: [], selected: [], turnScore: 0 });
  render();
  if (!player().cpu) return;
  if (Game.offer) later(() => wantsInheritance(Game.offer) ? handleAcceptInheritance() : handleDeclineInheritance(), thinkingTime());
  else later(startRoll, 700);
}

function handleAcceptInheritance() {
  if (Game.phase !== 'inherit') return;
  const { points, dice } = Game.offer;
  Game.offer = null;
  Game.turnScore = points;
  showNotification(`${player().name} takes over ${points.toLocaleString()} points with ${dice} ${dice === 1 ? 'die' : 'dice'}.`);
  rollDice(dice);
}

function handleDeclineInheritance() {
  if (Game.phase !== 'inherit') return;
  Game.offer = null;
  Game.phase = 'ready';
  showNotification(`${player().name} starts fresh.`);
  render();
  if (player().cpu) later(startRoll, 700);
}

/** Locks the selected dice into the turn. */
function keepSelection() {
  Game.turnScore = pendingScore();
  Game.kept.push(...selectedValues());
  Game.dice = Game.dice.filter((_, i) => !Game.selected.includes(i));
  Game.selected = [];
}

function startRoll() {
  if (!canRoll()) return;
  if (Game.phase === 'ready') return rollDice(Rules.numDice);
  keepSelection();
  if (Game.dice.length) return rollDice(Game.dice.length);
  showNotification(`Hot dice. ${player().name} rolls all ${Rules.numDice} again.`, 'success');
  Game.kept = [];
  rollDice(Rules.numDice);
}

function rollDice(count) {
  Game.phase = 'rolling';
  Game.selected = [];
  Game.dice = Array.from({ length: count }, () => 1 + Math.floor(Math.random() * 6));
  render();
  later(() => {
    if (!scoringDice(Game.dice).some(Boolean)) return bust();
    Game.phase = 'pick';
    render();
    if (player().cpu) cpuTurn();
  }, 650);
}

function bust() {
  Game.phase = 'bust';
  showNotification(`Bust. ${player().name} loses ${Game.turnScore.toLocaleString()} points.`, 'error');
  render();
  later(endTurn, 2200);
}

function cpuTurn() {
  const move = chooseMove(Game.dice, Game.turnScore, player().score, Game.chase ? Game.players[Game.chase.leader].score : null);
  const wait = thinkingTime(hasStraight(Game.dice));
  later(() => {
    Game.selected = move.picked;
    render();
    later(move.roll ? startRoll : bankPoints, Math.min(900, wait));
  }, wait);
}

/** 1 and 5 count alone; other values only as a group, so they are picked together. */
function keepDie(index) {
  if (Game.phase !== 'pick' || player().cpu || !scoringDice(Game.dice)[index]) return;
  const value = Game.dice[index], on = !Game.selected.includes(index);
  const group = value === 1 || value === 5 ? [index]
    : Game.dice.map((_, i) => i).filter(i => hasStraight(Game.dice) || Game.dice[i] === value);
  Game.selected = on ? [...new Set([...Game.selected, ...group])] : Game.selected.filter(i => !group.includes(i));
  render();
}

/** Takes the whole straight at once. */
function knock() {
  if (Game.phase !== 'pick' || player().cpu || !hasStraight(Game.dice)) return;
  Game.selected = Game.dice.map((_, i) => i);
  showNotification(`Straight. ${player().name} knocks for ${Rules.straightValue.toLocaleString()} points.`, 'success');
  render();
}

function bankPoints() {
  if (!canKeep()) return;
  keepSelection();
  player().score += Game.turnScore;
  showNotification(`${player().name} banks ${Game.turnScore.toLocaleString()} points.`, 'success');
  Game.offer = Rules.enableInheritance ? { points: Game.turnScore, dice: Game.dice.length || Rules.numDice, from: player().name } : null;
  endTurn();
}

function endTurn() {
  const { players, current } = Game;
  if (Game.chase) {
    Game.chase.left--;
    if (players[current].score > players[Game.chase.leader].score) {
      Game.chase.leader = current;
      showNotification(`${players[current].name} takes the lead.`, 'success');
    }
    if (!Game.chase.left) return finish();
  } else if (players[current].score >= Rules.targetScore) {
    Game.chase = { leader: current, left: players.length - 1 };
    if (!Rules.enableEndgameChase) return finish();
    showNotification(`${players[current].name} reached the target. Everyone else has one last turn.`, 'success');
  }
  Game.current = (current + 1) % players.length;
  beginTurn();
}

function finish() {
  Game.phase = 'over';
  Game.offer = null;
  render();
  showGameOverModal(Game.players[Game.chase.leader]);
}
