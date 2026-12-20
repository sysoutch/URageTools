const $ = id => document.getElementById(id);
const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
const NUMBERS = ['targetScore', 'numDice', 'cpuCount', 'straightValue', 'cpuMinDelay', 'cpuMaxDelay', 'cpuKnockMinDelay', 'cpuKnockMaxDelay'];
const CHOICES = ['aiDifficulty', 'kindMode'];
const SWITCHES = ['enableInheritance', 'enableHotDice', 'enableEndgameChase'];

// ---- table ----------------------------------------------------------------

const pips = value => PIPS[value].map(cell => `<i style="grid-area:${Math.ceil(cell / 3)} / ${(cell - 1) % 3 + 1}"></i>`).join('');
const diceWord = count => `${count} ${count === 1 ? 'die' : 'dice'}`;

function render() {
  renderPlayers();
  renderDice();
  const me = player(), mine = !me.cpu, points = pendingScore();
  $('turnScore').textContent = points.toLocaleString();
  $('turnHint').textContent = turnHint(me);
  $('inheritanceInfo').hidden = Game.phase !== 'inherit';
  if (Game.offer) $('inheritanceDetails').textContent = `${Game.offer.from} left ${Game.offer.points.toLocaleString()} points and ${diceWord(Game.offer.dice)}. If you take them and bust, they are gone.`;
  for (const id of ['acceptInheritance', 'declineInheritance']) $(id).disabled = !mine;
  $('roll').disabled = !mine || !canRoll();
  $('rollLabel').textContent = canKeep() && diceLeft() ? `Roll ${diceWord(diceLeft())}` : 'Roll';
  $('bank').disabled = !mine || !canKeep();
  $('bankLabel').textContent = mine && canKeep() ? `Bank ${points.toLocaleString()}` : 'Bank';
  $('knock').hidden = !(mine && Game.phase === 'pick' && hasStraight(Game.dice) && !Game.selected.length);
  $('cpuIndicator').textContent = !Rules.cpuEnabled ? 'Two players' : `${Rules.cpuCount} computer ${Rules.cpuCount === 1 ? 'player' : 'players'}`;
}

function turnHint(me) {
  const chase = Game.chase && Game.phase !== 'over' ? ` ${Game.players[Game.chase.leader].score.toLocaleString()} to beat.` : '';
  if (Game.phase === 'over') return 'The game is over.';
  if (Game.phase === 'bust') return 'Bust: none of these dice score.';
  if (Game.phase === 'rolling') return `${me.name} rolls.`;
  if (me.cpu) return `${me.name} is thinking.${chase}`;
  if (Game.phase === 'inherit') return `${me.name}, your turn.${chase}`;
  if (Game.phase === 'ready') return `${me.name}, roll the dice.${chase}`;
  if (!Game.selected.length) return `Pick the dice you want to keep.${chase}`;
  return `${getScore(selectedValues()).toLocaleString()} points picked. Roll on or bank.${chase}`;
}

function renderPlayers() {
  const seats = Game.players.map((p, i) => {
    const box = document.createElement('div');
    box.className = 'seat';
    box.classList.toggle('active', i === Game.current && Game.phase !== 'over');
    box.innerHTML = `<i class="bi bi-${p.cpu ? 'cpu' : 'person-fill'}" aria-hidden="true"></i><span></span><strong>${p.score.toLocaleString()}</strong><b style="width:${Math.min(100, p.score / Rules.targetScore * 100)}%"></b>`;
    box.querySelector('span').textContent = p.name;
    box.title = p.name;
    return box;
  });
  $('playersBottom').replaceChildren(seats[0]);
  $('players').replaceChildren(...seats.slice(1));
}

function renderDice() {
  const usable = scoringDice(Game.dice), mine = Game.phase === 'pick' && !player().cpu;
  $('dice').hidden = Game.phase === 'inherit';
  $('dice').replaceChildren(...(Game.dice.length ? Game.dice : Array(Rules.numDice).fill(0)).map((value, i) => {
    const die = document.createElement('button'), on = Game.selected.includes(i);
    die.type = 'button';
    die.className = 'die';
    die.disabled = !mine || !usable[i];
    if (!value) {
      die.classList.add('blank');
      die.setAttribute('aria-label', 'Not rolled yet');
      return die;
    }
    die.classList.toggle('rolling', Game.phase === 'rolling');
    die.classList.toggle('dull', Game.phase !== 'rolling' && !usable[i]);
    die.style.setProperty('--tilt', `${(i * 37 + value * 11) % 13 - 6}deg`);
    die.setAttribute('aria-pressed', on);
    die.setAttribute('aria-label', `Die ${i + 1}: ${value}${on ? ', picked' : ''}`);
    die.innerHTML = pips(value);
    die.addEventListener('click', () => { keepDie(i); $('dice').children[i]?.focus(); });
    return die;
  }));
  $('keptDice').innerHTML = Game.kept.map(value => `<span class="die small" role="img" aria-label="${value}">${pips(value)}</span>`).join('');
  $('keptBox').hidden = !Game.kept.length;
}

// ---- messages -------------------------------------------------------------

function showNotification(text, tone = '') {
  const line = document.createElement('p');
  line.textContent = text;
  line.dataset.tone = tone;
  $('messageContainer').prepend(line);
  while ($('messageContainer').children.length > 40) $('messageContainer').lastChild.remove();
}

function clearLog() { $('messageContainer').replaceChildren(); }

function showGameOverModal(winner) {
  $('winnerDisplay').textContent = `${winner.name} wins`;
  $('winnerMessage').textContent = `With ${winner.score.toLocaleString()} points. The target was ${Rules.targetScore.toLocaleString()}.`;
  $('finalScores').replaceChildren(...[...Game.players].sort((a, b) => b.score - a.score).map((p, i) => {
    const row = document.createElement('li');
    row.id = `finalScore${i + 1}`;
    row.append(Object.assign(document.createElement('span'), { textContent: p.name }), Object.assign(document.createElement('strong'), { textContent: p.score.toLocaleString() }));
    return row;
  }));
  $('gameOverModal').showModal();
}

// ---- settings -------------------------------------------------------------

function fillSettings(values) {
  values.playerNames.forEach((name, i) => { $(`playerName${i + 1}`).value = name; });
  for (const id of [...NUMBERS, ...CHOICES]) $(id).value = values[id];
  for (const id of SWITCHES) $(id).checked = values[id];
  $('cpuEnabled').value = String(values.cpuEnabled);
  showModeFields();
}

function showModeFields() {
  const cpu = $('cpuEnabled').value === 'true', name = $('playerName2');
  for (const box of document.querySelectorAll('[data-cpu-only]')) {
    box.hidden = !cpu;
    for (const field of box.querySelectorAll('input, select')) field.disabled = !cpu;
  }
  name.labels[0].textContent = cpu ? 'Computer name' : 'Second player';
  if (cpu && name.value === 'Player 2') name.value = 'CPU';
  if (!cpu && name.value === 'CPU') name.value = 'Player 2';
}

function saveSettings() {
  const next = { playerNames: [1, 2].map(i => $(`playerName${i}`).value.trim()), cpuEnabled: $('cpuEnabled').value === 'true' };
  for (const id of NUMBERS) next[id] = Number($(id).value);
  for (const id of CHOICES) next[id] = $(id).value;
  for (const id of SWITCHES) next[id] = $(id).checked;
  const restart = ['cpuEnabled', 'cpuCount', 'numDice', 'targetScore'].some(key => next[key] !== Rules[key]);
  Rules = next;
  try { localStorage.setItem('dice5-settings', JSON.stringify(next)); } catch { /* no storage: they last until the page closes */ }
  $('settingsModal').close();
  renderScores();
  if (restart) return resetGame();
  makePlayers().forEach((p, i) => { Game.players[i].name = p.name; });
  showNotification('Settings saved.');
  render();
}

function renderScores() {
  $('straightPoints').textContent = Rules.straightValue.toLocaleString();
  $('straightRow').hidden = Rules.numDice < 6;
  $('kindNote').textContent = Rules.kindMode === 'double' ? 'doubles it' : 'adds the same again';
}

function toggleDarkMode() {
  const dark = $('darkModeToggle').checked;
  document.body.classList.toggle('light-felt', !dark);
  try { localStorage.setItem('dice5-darkMode', dark); } catch { /* as above */ }
}

// ---- start ----------------------------------------------------------------

const ACTIONS = { roll: startRoll, bank: bankPoints, knock, acceptInheritance: handleAcceptInheritance, declineInheritance: handleDeclineInheritance };
for (const [id, action] of Object.entries(ACTIONS)) $(id).addEventListener('click', () => { if (!player().cpu) action(); });
$('resetGame').addEventListener('click', resetGame);
$('gameOverModal').addEventListener('close', resetGame);
$('playAgain').addEventListener('click', () => $('gameOverModal').close());
$('settingsButton').addEventListener('click', () => { fillSettings(Rules); $('settingsModal').showModal(); });
$('cancelSettings').addEventListener('click', () => $('settingsModal').close());
$('defaultSettings').addEventListener('click', () => fillSettings(DEFAULTS));
$('cpuEnabled').addEventListener('change', showModeFields);
$('settingsForm').addEventListener('submit', event => { event.preventDefault(); saveSettings(); });
// A wrong number in the folded part must be seen.
$('settingsForm').addEventListener('invalid', event => { const fold = event.target.closest('details'); if (fold) fold.open = true; }, true);
$('darkModeToggle').addEventListener('change', toggleDarkMode);

const KEYS = { r: 'roll', b: 'bank', k: 'knock', y: 'acceptInheritance', n: 'declineInheritance' };
document.addEventListener('keydown', event => {
  if (event.ctrlKey || event.metaKey || event.altKey || event.repeat || document.querySelector('dialog[open]')) return;
  const key = event.key.toLowerCase();
  if (/^[1-6]$/.test(key)) return keepDie(Number(key) - 1);
  if (KEYS[key] && !player().cpu) ACTIONS[KEYS[key]]();
});

try { $('darkModeToggle').checked = localStorage.getItem('dice5-darkMode') !== 'false'; } catch { $('darkModeToggle').checked = true; }
toggleDarkMode();
renderScores();
resetGame();
