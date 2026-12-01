let players = [], busted = [], levels = [], currentLevel = 0;
    let remainingMs = 0, elapsedMs = 0, lastTick = 0, clockInterval = null;
    let audioContext, buyIn, startingChips;
    let nextPlayerId = 0;
    const soundToggle = document.getElementById('clock-sound');
    const playButton = document.getElementById('play-btn');
    let auditLog = [];
    let chips = [{v:100, c:'#fff'}, {v:500, c:'#ef4444'}, {v:1000, c:'#3b82f6'}, {v:5000, c:'#10b981'}, {v:25000, c:'#000'}];

    function init() { applySettings(true); renderChips(); }

    function addLog(msg) {
        auditLog.push(`[${new Date().toLocaleTimeString()}] ${msg}`);
    }

    function applySettings(silent = false) {
        const fields = ['set-sb', 'set-time', 'set-buyin', 'set-chips'].map(id => document.getElementById(id));
        const invalid = fields.find(field => !field.validity.valid);
        if (invalid) {
            invalid.reportValidity();
            return;
        }
        const sb = parseInt(document.getElementById('set-sb').value);
        const time = parseInt(document.getElementById('set-time').value);
        buyIn = Number(document.getElementById('set-buyin').value);
        startingChips = Number(document.getElementById('set-chips').value);
        stopClock('START');
        playButton.disabled = false;
        levels = [];
        let curSB = sb;
        let cumulative = 0;

        for(let i=1; i<=30; i++) {
            levels.push({ type:'level', number: i, sb: curSB, bb: curSB*2, ante: i>=5 ? curSB*2 : 0, duration: time*60, t: cumulative });
            cumulative += time*60;
            if(i % 4 === 0) { levels.push({ type:'break', duration: 15*60, t: cumulative }); cumulative += 15*60; }
            curSB = (i % 2 === 0) ? curSB * 2 : Math.max(curSB + 1, Math.round(curSB * 1.5 / 25) * 25);
        }
        currentLevel = 0; remainingMs = levels[0].duration * 1000; elapsedMs = 0;
        if(!silent) { players = []; busted = []; auditLog = []; addLog("Tournament Initialized."); }
        updateUI(); renderStructure(); calcPayouts(); renderPlayers();
        showTab('clock');
    }

    function stopClock(label) {
        clearInterval(clockInterval);
        clockInterval = null;
        playButton.textContent = label;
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
                remainingMs = 0;
                stopClock('FINISHED');
                playButton.disabled = true;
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
        if (changed || previousSeconds !== Math.ceil(remainingMs / 1000) || previousTotal !== Math.floor(elapsedMs / 1000)) {
            updateUI();
        }
    }

    function toggleClock() {
        if (clockInterval !== null) {
            tickClock();
            if (clockInterval !== null) {
                stopClock('RESUME');
                addLog('Timer Paused');
            }
            return;
        }
        if (remainingMs <= 0) return;
        prepareSound();
        lastTick = performance.now();
        clockInterval = setInterval(tickClock, 250);
        playButton.textContent = 'PAUSE';
        addLog('Timer Started');
    }

    function changeLevel(dir, manual) {
        if (clockInterval !== null) tickClock();
        const next = currentLevel + dir;
        if (!levels[next]) return;
        currentLevel = next;
        remainingMs = levels[currentLevel].duration * 1000;
        lastTick = performance.now();
        if (playButton.disabled) {
            playButton.disabled = false;
            playButton.textContent = 'START';
        }
        if(manual) addLog(`Manual change to ${levels[currentLevel].type === 'break' ? 'break' : 'level ' + levels[currentLevel].number}`);
        updateUI(); renderStructure();
    }

    function updateUI() {
        const lvl = levels[currentLevel];
        const next = levels[currentLevel+1];
        document.getElementById('timer-text').innerText = fmt(Math.ceil(remainingMs / 1000));
        document.getElementById('total-runtime').innerText = fmt(Math.floor(elapsedMs / 1000), true);
        
        if(lvl.type === 'break') {
            document.getElementById('level-label').innerText = "BREAK";
            document.getElementById('blind-text').innerText = "PAUSED";
            document.getElementById('ante-text').innerText = "COLOR UP CHIPS";
        } else {
            document.getElementById('level-label').innerText = `LEVEL ${lvl.number}`;
            document.getElementById('blind-text').innerText = `${lvl.sb.toLocaleString()} / ${lvl.bb.toLocaleString()}`;
            document.getElementById('ante-text').innerText = lvl.ante > 0 ? `BB ANTE: ${lvl.ante.toLocaleString()}` : 'NO ANTE';
        }
        document.getElementById('next-blind').innerText = !next ? 'END' : next.type === 'break' ? 'BREAK' : `${next.sb.toLocaleString()} / ${next.bb.toLocaleString()}`;
        document.getElementById('players-ratio').innerText = `${players.length} / ${players.length + busted.length}`;
        document.getElementById('avg-stack').innerText = players.length ? Math.floor(((players.length + busted.length) * startingChips) / players.length).toLocaleString() : '0';
    }

    function renderStructure() {
        document.getElementById('structure-body').innerHTML = levels.map((l, i) => `
            <tr class="${i === currentLevel ? 'active-row' : ''} ${l.type === 'break' ? 'break-row' : ''}">
                <td>${l.type === 'break' ? '-' : l.number}</td>
                <td>${l.type === 'break' ? 'BREAK' : l.sb.toLocaleString() + ' / ' + l.bb.toLocaleString()}</td>
                <td>${l.type === 'break' ? '-' : l.ante.toLocaleString()}</td>
                <td>${Math.floor(l.t/60)}m</td>
            </tr>
        `).join('');
    }

    function addPlayer() {
        const name = document.getElementById('player-name-input').value.trim();
        if(!name) return;
        players.push({ id: ++nextPlayerId, name });
        document.getElementById('player-name-input').value = '';
        addLog(`Joined: ${name}`);
        renderPlayers(); updateUI(); calcPayouts();
    }

    function eliminate(id) {
        const idx = players.findIndex(p => p.id === id);
        if (idx < 0) return;
        const p = players.splice(idx, 1)[0];
        p.rank = players.length + 1;
        busted.unshift(p);
        addLog(`Busted: ${p.name} at ${p.rank}th place`);
        renderPlayers(); updateUI(); calcPayouts();
    }

    function renderPlayers() {
        document.getElementById('active-players-list').replaceChildren(...players.map(player => {
            const card = playerCard(player.name);
            const button = document.createElement('button');
            button.className = 'bust-btn';
            button.textContent = 'BUST';
            button.addEventListener('click', () => eliminate(player.id));
            card.append(button);
            return card;
        }));
        document.getElementById('busted-players-list').replaceChildren(...busted.map(player => playerCard(`#${player.rank} ${player.name}`)));
    }

    function playerCard(label) {
        const card = document.createElement('div');
        card.className = 'player-card';
        const name = document.createElement('span');
        name.textContent = label;
        card.append(name);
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
            row.insertCell().textContent = `${i+1} Place (${pct}%)`;
            row.insertCell().textContent = winner?.name || '---';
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
        busted.forEach(p => content += `${p.rank}th: ${p.name}\n`);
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
        document.getElementById('clock-chip-legend').innerHTML = chips.map(c => `<div style="display:flex; align-items:center; gap:8px; background:#1f1f23; padding:5px 12px; border-radius:20px; border:1px solid #333;"><div style="width:12px; height:12px; border-radius:50%; background:${c.c}"></div><span style="font-size:0.75rem; font-weight:bold">${c.v.toLocaleString()}</span></div>`).join('');
    }

    function showTab(id) {
        document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        document.getElementById('view-' + id).classList.add('active');
        const tab = [...document.querySelectorAll('.tab-btn')].find(button => button.dataset.view === id);
        tab?.classList.add('active');
    }

    soundToggle.addEventListener('change', prepareSound);
    init();
