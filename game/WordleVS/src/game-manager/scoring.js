export function installGameManagerScoringMethods(GameManager, constants = {}) {
    const { FIRST_SOLVE_BONUS = 2, AI_REVEAL_VALID_WORD_PENALTY = 3 } = constants;

    class ScoringMethods {
        describeSteps(steps) {
            if (!steps || steps <= 0) return '0 guesses';
            return `${steps} ${steps === 1 ? 'guess' : 'guesses'}`;
        }

        calculateSolvePoints(guessCount, isFirstSolver = false) {
            const normalizedGuessCount = Math.max(1, Math.min(6, parseInt(guessCount, 10) || 6));
            const efficiencyPoints = Math.max(1, this.wordLength + 2 - normalizedGuessCount);
            return efficiencyPoints + (isFirstSolver ? FIRST_SOLVE_BONUS : 0);
        }

        awardSolvePoints(player, guessCount) {
            if (!player || this.roundScoredPlayerIds.has(player.id)) return 0;

            const isFirstSolver = this.roundFirstSolverId === null;
            if (isFirstSolver) {
                this.roundFirstSolverId = player.id;
            }

            const points = this.calculateSolvePoints(guessCount, isFirstSolver);
            this.roundScoredPlayerIds.add(player.id);
            player.awardSolvePoints(
                points,
                `${points} points${isFirstSolver && this.players.length > 1 ? `, ${FIRST_SOLVE_BONUS} of them for being first` : ''}.`
            );
            return points;
        }

        getAIRevealPenaltyPoints() {
            const configured = parseInt(AI_REVEAL_VALID_WORD_PENALTY, 10);
            return Number.isFinite(configured) ? Math.max(1, configured) : 3;
        }

        applyPenaltyPoints(player, points, note = '') {
            if (!player) return 0;
            const penalty = Math.max(0, parseInt(points, 10) || 0);
            if (penalty <= 0) return 0;

            if (typeof player.applyPointDelta === 'function') {
                player.applyPointDelta(-penalty, note || `Minus ${penalty} points.`);
            } else {
                player.stats.points = (player.stats.points || 0) - penalty;
                if (player.lastRoundSummary) {
                    player.lastRoundSummary.text = note || `Minus ${penalty} points.`;
                }
                if (typeof player.updateUI === 'function') {
                    player.updateUI();
                }
            }
            return penalty;
        }

        escapeHTML(value) {
            return String(value ?? '')
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#39;');
        }

        renderStatsGuessRows(player) {
            if (!Array.isArray(player?.guesses) || player.guesses.length === 0) {
                return '<p class="tool-hint">No guesses.</p>';
            }

            return player.guesses.map(guess => {
                const letters = String(guess.word || '').split('');
                const result = Array.isArray(guess.result) ? guess.result : [];
                const tiles = letters.map((letter, index) =>
                    `<span class="tile" data-state="${this.escapeHTML(result[index] || 'empty')}">${this.escapeHTML(letter)}</span>`
                ).join('');
                return `<div class="stats-guess-row">${tiles}</div>`;
            }).join('');
        }

        renderPlayerRoundRecap(player) {
            const label = player.status === 'won' ? this.describeSteps(player.guesses.length) : player.status === 'lost' ? 'Missed' : 'Not finished';
            return `<article class="stats-recap">
            <header><strong title="${this.escapeHTML(player.name)}">${this.escapeHTML(player.name)}</strong><span class="tool-badge">${label}</span></header>
            <div class="stats-recap-grid">${this.renderStatsGuessRows(player)}</div>
            <p class="tool-hint">${this.escapeHTML(player.lastRoundSummary?.text || '')}</p>
        </article>`;
        }

        renderTeamSummary() {
            if (!this.teamModeEnabled) {
                return '';
            }

            const cards = Array.from({ length: this.teamCount }, (_, teamId) => {
                const teamName = this.getTeamName(teamId);
                const members = this.players.filter(player => player.teamId === teamId);
                const points = members.reduce((sum, player) => sum + (player.stats.points || 0), 0);
                const solved = members.reduce((sum, player) => sum + (player.stats.passed || 0), 0);
                return `<div><dt>${this.escapeHTML(teamName)}, ${solved} solved</dt><dd>${points} points</dd></div>`;
            }).join('');

            return `<dl class="tool-stats stats-teams">${cards}</dl>`;
        }

        endGame(message) {
            if (this.gameEnded) return;
            this.gameEnded = true;
            this.roundTransitioning = false;
            clearInterval(this.timerInterval);
            this.updateRoundStatus(message);
            this.matchToken++;
            this.setViewState('stats');

            const rankedPlayers = [...this.players].sort((left, right) =>
                (right.stats.points - left.stats.points)
                || (right.stats.passed - left.stats.passed)
                || ((left.stats.bestSolveSteps ?? Infinity) - (right.stats.bestSolveSteps ?? Infinity))
                || left.name.localeCompare(right.name)
            );
            const solution = this.players.find(player => player.solution)?.solution || '';
            const review = this.latestSolvedWordReview;
            const note = review?.word === solution && review.reviewApplied ? ` ${review.note}` : '';
            const best = player => player.stats.bestSolveSteps ?? '-';
            const average = player => player.stats.passed > 0 ? (player.stats.totalSolveSteps / player.stats.passed).toFixed(1) : '-';
            const word = solution.split('').map(letter => `<span class="tile" data-state="correct">${this.escapeHTML(letter)}</span>`).join('');

            const statsHTML = `<header class="stats-head">
                <h2>${this.escapeHTML(message)}</h2>
                ${solution ? `<p class="visually-hidden">The word was ${this.escapeHTML(solution)}</p><div class="stats-word" aria-hidden="true">${word}</div>` : ''}
                <p class="tool-hint">${this.roundNumber} ${this.roundNumber === 1 ? 'word' : 'words'} played.${this.escapeHTML(note)}</p>
            </header>
            ${this.renderTeamSummary()}
            <div class="stats-recaps">${rankedPlayers.map(player => this.renderPlayerRoundRecap(player)).join('')}</div>
            <div class="tool-table-wrap"><table class="tool-table">
            <thead><tr><th>Player</th><th>Points</th><th>Solved</th><th>Best</th><th>Average</th><th>Missed</th><th>Not finished</th></tr></thead>
            <tbody>${rankedPlayers.map(player => `<tr><td>${this.escapeHTML(player.name)}</td><td>${player.stats.points}</td><td>${player.stats.passed}</td><td>${best(player)}</td><td>${average(player)}</td><td>${player.stats.failed}</td><td>${player.stats.skipped}</td></tr>`).join('')}</tbody>
            </table></div>`;
            document.getElementById('stats-content').innerHTML = statsHTML;
        }
    }

    Object.getOwnPropertyNames(ScoringMethods.prototype).forEach(name => {
        if (name === 'constructor') return;
        GameManager.prototype[name] = ScoringMethods.prototype[name];
    });
}
