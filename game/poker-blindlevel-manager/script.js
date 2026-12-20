let players = [], busted = [], levels = [], currentLevel = 0;
let remainingMs = 0, elapsedMs = 0, lastTick = 0, clockInterval = null;
let audioContext, buyIn, startingChips;
let nextPlayerId = 0;
const $ = id => document.getElementById(id);
const SETUP = ['set-time', 'set-buyin', 'set-sb', 'set-chips'];
const STORE = 'urage.blindManager.v1';
const soundToggle = $('clock-sound');
const playButton = $('play-btn');
let auditLog = [];
let chips = [{v:100, c:'#fff'}, {v:500, c:'#ef4444'}, {v:1000, c:'#3b82f6'}, {v:5000, c:'#10b981'}, {v:25000, c:'#000'}];

function init() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(STORE)); } catch {}
    if (saved) SETUP.forEach(id => { if (saved.setup?.[id]) $(id).value = saved.setup[id]; });
    applySettings(true);
    if (saved && levels[saved.currentLevel]) {
        ({ players, busted, currentLevel, remainingMs, elapsedMs, auditLog, nextPlayerId } = saved);
        soundToggle.checked = saved.sound;
        if (remainingMs <= 0) finish();
        else if (elapsedMs > 0) setPlayButton('Resume');
        refresh();
    }
    renderChips();
    showTab('clock');
}

// A reload or a closed tab must not end the evening: the clock comes back paused.
function save() {
    const setup = Object.fromEntries(SETUP.map(id => [id, $(id).dataset.used]));
    try { localStorage.setItem(STORE, JSON.stringify({ setup, players, busted, currentLevel, remainingMs, elapsedMs, auditLog, nextPlayerId, sound: soundToggle.checked })); } catch {}
}

function refresh() {
    updateUI(); renderStructure(); renderPlayers(); calcPayouts();
}

function setPlayButton(label, disabled = false) {
    playButton.querySelector('span').textContent = label;
    playButton.querySelector('i').className = `bi bi-${label === 'Pause' ? 'pause-fill' : label === 'Finished' ? 'flag-fill' : 'play-fill'}`;
    playButton.disabled = disabled;
}

function finish() {
    remainingMs = 0;
    stopClock('Finished');
    playButton.disabled = true;
}

function addLog(msg) {
    auditLog.push(`[${new Date().toLocaleTimeString()}] ${msg}`);
}

function applySettings(silent = false) {
    const invalid = SETUP.map($).find(field => !field.validity.valid);
    if (invalid) {
        invalid.reportValidity();
        return;
    }
    SETUP.forEach(id => { $(id).dataset.used = $(id).value; });
    const sb = parseInt(document.getElementById('set-sb').value);
    const time = parseInt(document.getElementById('set-time').value);
    buyIn = Number(document.getElementById('set-buyin').value);
    startingChips = Number(document.getElementById('set-chips').value);
    stopClock('Start');
    levels = [];
    let curSB = sb;
    let cumulative = 0;

    for(let i=1; i<=30; i++) {
        levels.push({ type:'level', number: i, sb: curSB, bb: curSB*2, ante: i>=5 ? curSB*2 : 0, duration: time*60, t: cumulative });
        cumulative += time*60;
        if(i % 4 === 0) { levels.push({ type:'break', duration: 15*60, t: cumulative }); cumulative += 15*60; }
        curSB = nextSmallBlind(curSB, sb);
    }
    currentLevel = 0; remainingMs = levels[0].duration * 1000; elapsedMs = 0;
    if (silent) return refresh();
    players = []; busted = []; auditLog = []; addLog('Tournament set up.');
    refresh(); save();
    showTab('clock');
}

// The usual ladder (100, 200, 300, 400, 500, 600, 800, 1,000, 1,500...), only with amounts
// that can be paid with the chips the first level is paid with.
function nextSmallBlind(current, first) {
    const chip = [100, 25, 5, 1].find(value => first % value === 0) || 1;
    for (let power = 10 ** Math.floor(Math.log10(current)); ; power *= 10) {
        for (const step of [1, 1.5, 2, 3, 4, 5, 6, 8]) {
            const blind = step * power;
            if (blind > current && blind % chip === 0) return blind;
        }
    }
}

function stopClock(label) {
    clearInterval(clockInterval);
    clockInterval = null;
    setPlayButton(label);
}

function prepareSound() {
    if (!soundToggle.checked || !window.AudioContext) return;
    try {
        audioContext ||= new AudioContext();
        if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
    } catch {}
}

function playLevelSound() {
    if (!soundToggle.checked || audioContext?.state !== 'running') return;
    const start = audioContext.currentTime;
    const tone = audioContext.createOscillator();
    const gain = audioContext.createGain();
    tone.frequency.setValueAtTime(784, start);
    tone.frequency.setValueAtTime(1047, start + 0.12);
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.exponentialRampToValueAtTime(0.22, start + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.34);
    tone.connect(gain).connect(audioContext.destination);
    tone.start(start);
    tone.stop(start + 0.35);
}

function tickClock() {
    const previousSeconds = Math.ceil(remainingMs / 1000);
    const previousTotal = Math.floor(elapsedMs / 1000);
    const now = performance.now();
    let elapsed = now - lastTick;
    lastTick = now;
    let changed = false;
    while (elapsed >= remainingMs && remainingMs > 0) {
        elapsed -= remainingMs;
        elapsedMs += remainingMs;
        changed = true;
        if (currentLevel === levels.length - 1) {
            finish();
            addLog('Tournament timer finished.');
            break;
        }
        currentLevel++;
        remainingMs = levels[currentLevel].duration * 1000;
    }
    if (remainingMs > 0) {
        remainingMs -= elapsed;
        elapsedMs += elapsed;
    }
    if (changed) {
        playLevelSound();
        renderStructure();
    }
    if (changed || previousTotal % 5 === 0) save();
    if (changed || previousSeconds !== Math.ceil(remainingMs / 1000) || previousTotal !== Math.floor(elapsedMs / 1000)) {
        updateUI();
    }
}

function toggleClock() {
    if (clockInterval !== null) {
        tickClock();
        if (clockInterval !== null) {
            stopClock('Resume');
            addLog('Timer paused');
            save();
        }
        return;
    }
    if (remainingMs <= 0) return;
    prepareSound();
    lastTick = performance.now();
    clockInterval = setInterval(tickClock, 250);
    setPlayButton('Pause');
    addLog('Timer started');
}

function changeLevel(dir, manual) {
    if (clockInterval !== null) tickClock();
    const next = currentLevel + dir;
    if (!levels[next]) return;
    currentLevel = next;
    remainingMs = levels[currentLevel].duration * 1000;
    lastTick = performance.now();
    if (playButton.disabled) setPlayButton('Resume');
    if(manual) addLog(`Manual change to ${levels[currentLevel].type === 'break' ? 'break' : 'level ' + levels[currentLevel].number}`);
    updateUI(); renderStructure(); save();
}

function blinds(level) {
    return level.type === 'break' ? 'Break' : `${level.sb.toLocaleString()} / ${level.bb.toLocaleString()}`;
}

function updateUI() {
    const lvl = levels[currentLevel];
    const next = levels[currentLevel + 1];
    const isBreak = lvl.type === 'break';
    const time = fmt(Math.ceil(remainingMs / 1000));
    $('timer-text').textContent = time;
    $('timer-text').style.setProperty('--chars', Math.max(5, time.length));
    $('level-progress').value = 1 - remainingMs / (lvl.duration * 1000);
    $('total-runtime').textContent = fmt(Math.floor(elapsedMs / 1000), true);
    $('view-clock').classList.toggle('is-break', isBreak);
    $('level-label').textContent = isBreak ? 'No blinds' : `Level ${lvl.number}`;
    $('blind-text').textContent = blinds(lvl);
    $('blind-text').style.setProperty('--chars', blinds(lvl).length);
    $('ante-text').textContent = isBreak ? 'Time to color up the small chips' : lvl.ante ? `Big blind ante ${lvl.ante.toLocaleString()}` : 'No ante';
    $('prev-btn').disabled = currentLevel === 0;
    $('next-btn').disabled = !next;
    $('next-blind').textContent = next ? blinds(next) : 'End';
    const entries = players.length + busted.length;
    $('players-ratio').textContent = `${players.length} / ${entries}`;
    $('avg-stack').textContent = players.length ? Math.floor(entries * startingChips / players.length).toLocaleString() : '0';
}

function renderStructure() {
    $('structure-body').innerHTML = levels.map((l, i) => `
        <tr class="${i === currentLevel ? 'active-row' : ''} ${l.type === 'break' ? 'break-row' : ''}"${i === currentLevel ? ' aria-current="step"' : ''}>
            <td>${l.number || ''}</td>
            <td>${blinds(l)}</td>
            <td>${l.ante ? l.ante.toLocaleString() : '-'}</td>
            <td>${Math.floor(l.t / 3600)}:${String(Math.floor(l.t / 60) % 60).padStart(2, '0')} h</td>
        </tr>
    `).join('');
    $('upcoming-list').innerHTML = levels.slice(currentLevel + 1, currentLevel + 7).map(l =>
        `<li><span>${l.number ? `Level ${l.number}` : '15 minutes'}</span>${blinds(l)}</li>`).join('') || '<li><span>This is the last level.</span></li>';
}

function addPlayer() {
    const name = document.getElementById('player-name-input').value.trim();
    if(!name) return;
    players.push({ id: ++nextPlayerId, name });
    document.getElementById('player-name-input').value = '';
    addLog(`Joined: ${name}`);
    renderPlayers(); updateUI(); calcPayouts(); save();
}

function eliminate(id) {
    const idx = players.findIndex(p => p.id === id);
    if (idx < 0) return;
    const p = players.splice(idx, 1)[0];
    p.rank = players.length + 1;
    busted.unshift(p);
    addLog(`Out: ${p.name} in ${ordinal(p.rank)} place`);
    renderPlayers(); updateUI(); calcPayouts(); save();
}

function undoBust() {
    const player = busted.shift();
    delete player.rank;
    players.push(player);
    addLog(`Back in: ${player.name}`);
    renderPlayers(); updateUI(); calcPayouts(); save();
}

function renderPlayers() {
    const action = (label, run) => {
        const button = document.createElement('button');
        button.className = 'small';
        button.textContent = label;
        button.addEventListener('click', run);
        return button;
    };
    $('active-players-list').replaceChildren(...players.map(player => {
        const card = playerCard(player.name);
        card.append(action('Knocked out', () => eliminate(player.id)));
        return card;
    }));
    $('busted-players-list').replaceChildren(...busted.map((player, index) => {
        const card = playerCard(player.name, ordinal(player.rank));
        if (index === 0) card.append(action('Undo', undoBust));
        return card;
    }));
    if (!players.length) $('active-players-list').append(emptyNote(busted.length ? 'Everybody is out.' : 'Add everyone who bought in. The prize pool follows.'));
    if (!busted.length) $('busted-players-list').append(emptyNote('Nobody yet.'));
}

function emptyNote(text) {
    const note = document.createElement('p');
    note.className = 'tool-hint';
    note.textContent = text;
    return note;
}

function ordinal(n) {
    const suffix = n % 100 >= 11 && n % 100 <= 13 ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th';
    return n + suffix;
}

function playerCard(label, place) {
    const card = document.createElement('div');
    card.className = 'player-card';
    if (place) card.append(Object.assign(document.createElement('b'), { textContent: place }));
    card.append(Object.assign(document.createElement('span'), { textContent: label }));
    return card;
}

function calcPayouts() {
    const count = players.length + busted.length;
    const total = count * buyIn;
    document.getElementById('total-pool').innerText = `$${total.toLocaleString()}`;
    let struct = count >= 15 ? [50, 25, 15, 10] : (count >= 8 ? [60, 30, 10] : [70, 30]);
    if(count < 4) struct = [100];

    const payoutBody = document.getElementById('payout-body');
    payoutBody.replaceChildren();
    struct.forEach((pct, i) => {
        const winner = busted.find(p => p.rank === i+1) || (players.length === 1 && i === 0 ? players[0] : null);
        const row = payoutBody.insertRow();
        row.insertCell().textContent = `${ordinal(i + 1)} (${pct}%)`;
        row.insertCell().textContent = winner?.name || 'Open';
        row.insertCell().textContent = `$${Math.floor(total*pct/100).toLocaleString()}`;
    });
}

function exportTournamentData() {
    const total = (players.length + busted.length) * buyIn;
    let content = `TOURNAMENT SUMMARY - ${new Date().toLocaleDateString()}\n`;
    content += `==========================================\n`;
    content += `Total Entries: ${players.length + busted.length}\n`;
    content += `Total Prize Pool: $${total.toLocaleString()}\n`;
    content += `Total Duration: ${document.getElementById('total-runtime').innerText}\n\n`;
    content += `FINAL RANKINGS:\n`;
    if(players.length === 1) content += `1st: ${players[0].name} (WINNER)\n`;
    busted.forEach(p => content += `${ordinal(p.rank)}: ${p.name}\n`);
    content += `\nAUDIT LOG:\n`;
    auditLog.forEach(line => content += `${line}\n`);

    const blob = new Blob([content], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `poker_results_${Date.now()}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function fmt(s, long) {
    const h = Math.floor(s/3600), m = Math.floor((s%3600)/60), sec = s%60;
    return long ? `${h}:${m.toString().padStart(2,'0')}:${sec.toString().padStart(2,'0')}` : `${Math.floor(s/60)}:${sec.toString().padStart(2,'0')}`;
}

function renderChips() {
    $('clock-chip-legend').innerHTML = chips.map(c => `<span class="blind-chip"><i style="--chip:${c.c}${c.c === '#fff' ? ';border-color:#777' : ''}"></i>${c.v.toLocaleString()}</span>`).join('');
}

function showTab(id) {
    document.querySelectorAll('.view').forEach(view => view.classList.toggle('active', view.id === `view-${id}`));
    document.querySelectorAll('.tab-btn').forEach(tab => tab.setAttribute('aria-selected', tab.dataset.view === id));
    if (id === 'structure') document.querySelector('.active-row')?.scrollIntoView({ block: 'center' });
}

document.querySelectorAll('.tab-btn').forEach(tab => tab.addEventListener('click', () => showTab(tab.dataset.view)));
playButton.addEventListener('click', toggleClock);
$('prev-btn').addEventListener('click', () => changeLevel(-1, true));
$('next-btn').addEventListener('click', () => changeLevel(1, true));
$('export-btn').addEventListener('click', exportTournamentData);
$('player-form').addEventListener('submit', event => { event.preventDefault(); addPlayer(); $('player-name-input').focus(); });
$('setup-form').addEventListener('submit', event => {
    event.preventDefault();
    const invalid = SETUP.map($).find(field => !field.validity.valid);
    if (invalid) return invalid.reportValidity();
    if (players.length || busted.length || elapsedMs > 0) $('reset-dialog').showModal();
    else applySettings();
});
$('reset-dialog').addEventListener('close', event => { if (event.target.returnValue === 'reset') applySettings(); event.target.returnValue = ''; });
document.addEventListener('keydown', event => {
    if (event.code !== 'Space' || event.target.closest('button:not(.tab-btn), input, dialog') || !$('view-clock').classList.contains('active')) return;
    event.preventDefault();
    toggleClock();
});
window.addEventListener('pagehide', save);
soundToggle.addEventListener('change', () => { prepareSound(); save(); });
init();
