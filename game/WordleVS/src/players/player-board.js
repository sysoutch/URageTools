import {
    AI_GUESS_POOL_TARGET,
    AI_PROMPT_MEMORY_BANK_HINT_LIMIT,
    AI_MATCH_CHOICE_ATTEMPTS,
    AI_MATCH_CHOICE_LIMIT,
    AI_PROBE_FALLBACK_AFTER_ATTEMPTS,
    AI_PROMPT_GUESS_HISTORY_LIMIT,
    AI_PROMPT_MEMORY_HINT_LIMIT,
    AI_RETHINK_MAX_PASSES,
    DEFAULT_AI_MODEL,
    DEFAULT_WORD_LENGTH,
    buildConstraintRegex,
    clampWordLength,
    collectGuessEntries,
    createWordMask,
    describeGuessColors,
    describeGuessEntry,
    deriveWordleConstraints,
    extractOllamaText,
    filterWordsByRegex,
    formatConstraintsForPrompt,
    generateWithOllama,
    getDefaultWordStyleOptions,
    getExtendedKeyboardRow,
    getHardAbsentLetters,
    getLanguageKey,
    getSolvedWordFromConstraints,
    normalizeWordArray,
    normalizeWordStyleOptions,
    parseWordArrayText,
    scoreCandidateWord,
    wordFitsConstraints
} from '../shared.js';

const MAX_GUESSES = 6;

export class PlayerBoard {
    constructor(id, name, container, isAI = false, wordLength = DEFAULT_WORD_LENGTH, styleOptions = getDefaultWordStyleOptions(), options = {}) {
        this.id = id;
        this.name = name;
        this.container = container;
        this.isAI = isAI;
        this.wordLength = clampWordLength(wordLength);
        this.styleOptions = normalizeWordStyleOptions(styleOptions);
        this.guesses = [];
        this.currentGuess = '';
        this.solution = '';
        this.gameOver = false;
        this.thinking = false;
        this.typing = false;
        this.status = 'playing';
        this.peekMode = 'open';
        this.isFocusedBoard = false;
        this.canPeekOtherBoards = false;
        this.roundActionToken = 0;
        this.pendingMoveTimer = null;
        this.guessValidatorProvider = options.guessValidatorProvider || (() => ({ allowed: true, reason: '' }));
        this.keyboardContainer = options.keyboardContainer || null;
        this.language = options.language || '';
        this.guessPoolTarget = Math.max(1, parseInt(options.guessPoolTarget, 10) || AI_GUESS_POOL_TARGET);
        this.stats = {
            passed: 0,
            failed: 0,
            skipped: 0,
            points: 0,
            totalSolveSteps: 0,
            bestSolveSteps: null
        };
        this.roundNote = 'Waiting for the word...';
        this.lastRoundSummary = null;
        this.validationMessage = '';
        this.render();
    }

    reset(solution, roundNumber = 0) {
        this.roundActionToken++;
        this.clearPendingMoveTimer();
        this.solution = solution;
        this.guesses = [];
        this.currentGuess = '';
        this.lastRoundSummary = null;
        this.gameOver = false;
        this.thinking = false;
        this.typing = false;
        this.status = 'playing';
        this.validationMessage = '';
        this.roundNote = roundNumber > 0 ? 'The word is ready.' : 'New word ready.';
        this.updateUI();
    }

    render() {
        const make = (tag, className, parent, text = '') => {
            const element = document.createElement(tag);
            element.className = className;
            element.textContent = text;
            parent?.appendChild(element);
            return element;
        };
        this.boardElement = make('article', 'player-board', null);
        this.boardElement.classList.toggle('is-ai', this.isAI);
        this.boardElement.id = `player-${this.id}`;
        this.boardElement.setAttribute('aria-label', this.name);
        this.boardElement.onclick = () => {
            window.dispatchEvent(new CustomEvent('player-focus', { detail: { playerId: this.id } }));
        };

        const header = make('header', 'board-header', this.boardElement);
        make('i', `bi ${this.isAI ? 'bi-robot' : 'bi-person-fill'}`, header).setAttribute('aria-hidden', 'true');
        const heading = make('div', 'board-heading', header);
        make('strong', 'player-name', heading, this.name).title = this.name;
        this.playerTeamElement = make('span', 'player-team', heading);
        this.playerTeamElement.hidden = true;
        this.playerSubtitleElement = make('span', 'player-subtitle', heading);
        this.playerSubtitleElement.hidden = true;
        this.pointsElement = make('span', 'board-points', header);

        const area = make('div', 'board-area', this.boardElement);
        this.gridElement = make('div', 'wordle-grid', area);
        this.gridElement.style.setProperty('--word-length', String(this.wordLength));
        for (let i = 0; i < MAX_GUESSES; i++) {
            const row = make('div', 'row', this.gridElement);
            for (let j = 0; j < this.wordLength; j++) {
                make('div', 'tile', row).setAttribute('data-state', 'empty');
            }
        }

        const footer = make('footer', 'board-footer', this.boardElement);
        this.boardStateElement = make('strong', 'board-state', footer);
        this.reactionElement = make('span', 'board-reaction', footer);
        this.boardNoteElement = make('p', 'board-note', footer);
        this.boardMetricsElement = make('p', 'board-metrics', footer);

        this.kbElement = make('div', 'keyboard', null);
        this.kbElement.hidden = true;
        this.renderKeyboard();
        if (!this.isAI && this.keyboardContainer) this.keyboardContainer.appendChild(this.kbElement);

        this.container.appendChild(this.boardElement);
    }

    setSubtitle(text = '') {
        if (!this.playerSubtitleElement) return;
        const value = String(text || '').trim();
        this.playerSubtitleElement.textContent = value;
        this.playerSubtitleElement.hidden = value.length === 0;
    }

    setTeamLabel(text = '') {
        if (!this.playerTeamElement) return;
        const value = String(text || '').trim();
        this.playerTeamElement.textContent = value;
        this.playerTeamElement.hidden = value.length === 0;
    }

    setPresentation(peekMode = 'open', focusedPlayerId = this.id, canPeekOtherBoards = false) {
        this.peekMode = peekMode;
        this.isFocusedBoard = focusedPlayerId === this.id;
        this.canPeekOtherBoards = Boolean(canPeekOtherBoards);
        this.kbElement.hidden = this.isAI || !this.isFocusedBoard;
        this.updateUI();
    }

    renderKeyboard() {
        const rows = [
            'QWERTYUIOP',
            'ASDFGHJKL',
            'ZXCVBNM'
        ];
        if (this.styleOptions.allowExtendedLetters) {
            rows.push(getExtendedKeyboardRow(this.language));
        }
        rows.forEach((row, idx) => {
            const rowEl = document.createElement('div');
            rowEl.className = 'kb-row';
            if (idx === 2) {
                rowEl.appendChild(this.createKey('ENTER', 'wide'));
            }
            for (const char of row) {
                rowEl.appendChild(this.createKey(char));
            }
            if (idx === 2) {
                rowEl.appendChild(this.createKey('DEL', 'wide'));
            }
            this.kbElement.appendChild(rowEl);
        });
    }

    createKey(text, className = '') {
        const key = document.createElement('button');
        key.type = 'button';
        key.className = `key ${className}`;
        key.setAttribute('data-key', text);
        if (text === 'DEL') {
            key.innerHTML = '<i class="bi bi-backspace" aria-hidden="true"></i>';
            key.setAttribute('aria-label', 'Delete');
        } else {
            key.textContent = text === 'ENTER' ? 'Enter' : text;
        }
        // Keep the focus where it is, so Enter never presses the last letter again.
        key.onpointerdown = event => event.preventDefault();
        key.onmousedown = event => event.preventDefault();
        key.onclick = () => this.handleInput(text);
        return key;
    }

    isValidLetterInput(key) {
        if (this.styleOptions.allowExtendedLetters) {
            return /^[\p{L}]$/u.test(key);
        }
        return /^[A-Z]$/.test(key);
    }

    getKeyElementByChar(char) {
        if (!char) return null;
        const escapedChar = typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
            ? CSS.escape(char)
            : char.replace(/["\\]/g, '\\$&');
        return this.kbElement.querySelector(`.key[data-key="${escapedChar}"]`);
    }

    getGuessesRemaining() {
        return Math.max(0, MAX_GUESSES - this.guesses.length);
    }

    handleInput(key) {
        if (this.gameOver) return;

        if (key === 'ENTER') {
            if (this.currentGuess.length < this.wordLength && this.solution) {
                this.validationMessage = `The word needs ${this.wordLength} letters.`;
            }
            this.submitGuess();
        } else if (key === 'DEL' || key === 'BACKSPACE') {
            this.validationMessage = '';
            this.currentGuess = this.currentGuess.slice(0, -1);
        } else if (this.isValidLetterInput(key) && this.currentGuess.length < this.wordLength) {
            this.validationMessage = '';
            this.currentGuess += key;
        }
        this.updateUI();
    }

    sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    getGuessValidation(word) {
        const result = this.guessValidatorProvider(word, this);
        if (result === false) {
            return { allowed: false, reason: 'This guess is not allowed.' };
        }
        if (result === true || result == null) {
            return { allowed: true, reason: '' };
        }
        return {
            allowed: result.allowed !== false,
            reason: typeof result.reason === 'string' ? result.reason : ''
        };
    }

    describeSteps(steps) {
        if (!steps || steps <= 0) return '0 guesses';
        return `${steps} ${steps === 1 ? 'guess' : 'guesses'}`;
    }

    getAverageSolveSteps() {
        if (this.stats.passed <= 0) return '\u2014';
        return (this.stats.totalSolveSteps / this.stats.passed).toFixed(1);
    }

    getRevealMode() {
        if (this.isFocusedBoard || this.peekMode === 'open') {
            return this.isFocusedBoard || this.canPeekOtherBoards ? 'open' : 'none';
        }
        if (!this.canPeekOtherBoards) {
            return 'none';
        }
        return this.peekMode === 'colors' ? 'colors' : 'none';
    }

    setRoundSummary(title, text) {
        this.lastRoundSummary = { title, text };
    }

    getState() {
        const steps = this.describeSteps(this.guesses.length);
        if (this.status === 'won') return ['bi-trophy-fill', 'success', `Solved in ${steps}`];
        if (this.status === 'lost') return ['bi-x-circle', 'error', this.guesses.length >= MAX_GUESSES ? 'Out of guesses' : 'Out'];
        if (this.status === 'skipped') return ['bi-skip-forward-fill', '', 'Not finished'];
        if (this.validationMessage) return ['bi-exclamation-circle', 'error', 'Not accepted'];
        if (this.typing) return ['bi-pencil', '', 'Typing'];
        if (this.thinking) return ['bi-three-dots', '', 'Thinking'];
        return ['bi-play', '', `Guess ${Math.min(MAX_GUESSES, this.guesses.length + 1)} of ${MAX_GUESSES}`];
    }

    getReaction() {
        const result = this.guesses.at(-1)?.result;
        if (!result || this.gameOver) return null;
        const correct = result.filter(state => state === 'correct').length;
        const present = result.filter(state => state === 'present').length;
        const progress = (correct * 2) + present;
        if (correct >= this.wordLength - 1) return ['bi-bullseye', 'One letter away'];
        if (progress >= Math.max(4, this.wordLength + 1)) return ['bi-stars', 'Very close'];
        if (correct >= 2 && present >= 1) return ['bi-fire', 'Hot trail'];
        if (progress >= Math.max(3, this.wordLength - 1)) return ['bi-graph-up-arrow', 'Good guess'];
        if (progress === 0) return ['bi-snow', 'Ice cold'];
        return correct === 0 ? ['bi-thermometer-low', 'Lukewarm'] : ['bi-thermometer-half', 'Getting warmer'];
    }

    getNote(revealMode) {
        if (this.gameOver && this.lastRoundSummary) return this.lastRoundSummary.text;
        if (this.validationMessage) return this.validationMessage;
        if (!this.isFocusedBoard && this.peekMode !== 'none' && !this.canPeekOtherBoards) return 'Opens after your first guess.';
        if (!this.isFocusedBoard && revealMode === 'none') return 'Hidden until the word is solved.';
        return this.roundNote;
    }

    setIconText(element, icon, text) {
        const iconElement = document.createElement('i');
        iconElement.className = `bi ${icon}`;
        iconElement.setAttribute('aria-hidden', 'true');
        element.replaceChildren(iconElement, text);
    }

    clearPendingMoveTimer() {
        if (this.pendingMoveTimer) {
            clearTimeout(this.pendingMoveTimer);
            this.pendingMoveTimer = null;
        }
    }

    completeRound(status, note = '') {
        if (this.gameOver && this.status === status) return;

        this.roundActionToken++;
        this.clearPendingMoveTimer();
        this.gameOver = true;
        this.status = status;
        this.thinking = false;
        this.typing = false;
        this.validationMessage = '';
        const steps = this.guesses.length;

        if (status === 'won') {
            this.stats.passed++;
            this.stats.totalSolveSteps += steps;
            this.stats.bestSolveSteps = this.stats.bestSolveSteps === null
                ? steps
                : Math.min(this.stats.bestSolveSteps, steps);
            this.setRoundSummary('Solved', note || 'Counting the points...');
        } else if (status === 'lost') {
            this.stats.failed++;
            this.setRoundSummary('Missed', note || 'No points for this word.');
        } else if (status === 'skipped') {
            this.stats.skipped++;
            this.setRoundSummary('Not finished', note || 'The round ended first.');
        }

        this.currentGuess = '';
        this.updateUI();
    }

    markLost(note = '') {
        if (this.gameOver) return;
        this.completeRound('lost', note);
    }

    markSkipped(note = '') {
        if (this.gameOver) return;
        this.completeRound('skipped', note);
    }

    applyPointDelta(delta, note = '') {
        const normalizedDelta = Number(delta);
        if (!Number.isFinite(normalizedDelta) || normalizedDelta === 0) {
            return 0;
        }
        this.stats.points += normalizedDelta;
        if (this.lastRoundSummary) {
            const fallback = `${normalizedDelta >= 0 ? '+' : ''}${normalizedDelta} points`;
            this.lastRoundSummary.text = note || fallback;
        }
        this.updateUI();
        return normalizedDelta;
    }

    awardSolvePoints(points, note = '') {
        const normalizedPoints = Math.max(0, parseInt(points, 10) || 0);
        this.applyPointDelta(normalizedPoints, note || `+${normalizedPoints} points`);
    }

    submitGuess() {
        if (typeof this.solution !== 'string' || this.solution.length !== this.wordLength) {
            return false;
        }
        if (this.gameOver || this.currentGuess.length !== this.wordLength) return false;

        const submittedWord = this.currentGuess;
        const validation = this.getGuessValidation(submittedWord);
        if (!validation.allowed) {
            this.validationMessage = validation.reason || 'This guess is not allowed.';
            this.roundNote = this.validationMessage;
            this.updateUI();
            return false;
        }

        this.validationMessage = '';
        this.roundNote = '';
        const result = this.checkGuess(submittedWord);
        this.guesses.push({ word: submittedWord, result });
        window.dispatchEvent(new CustomEvent('player-submitted-guess', {
            detail: {
                playerId: this.id,
                word: submittedWord,
                result
            }
        }));

        if (submittedWord === this.solution) {
            this.completeRound('won');
            window.dispatchEvent(new CustomEvent('player-finished', {
                detail: {
                    playerId: this.id,
                    status: 'won',
                    guessesUsed: this.guesses.length
                }
            }));
        } else if (this.guesses.length >= MAX_GUESSES) {
            this.completeRound('lost', 'No points for this word.');
            window.dispatchEvent(new CustomEvent('player-finished', {
                detail: {
                    playerId: this.id,
                    status: 'lost',
                    guessesUsed: this.guesses.length
                }
            }));
        } else if (this.isAI) {
            this.makeMove();
        }

        this.currentGuess = '';
        this.updateUI();
        return true;
    }

    checkGuess(guess) {
        const result = Array(this.wordLength).fill('absent');
        const solArr = this.solution.split('');
        const guessArr = guess.split('');

        for (let i = 0; i < this.wordLength; i++) {
            if (guessArr[i] === solArr[i]) {
                result[i] = 'correct';
                solArr[i] = null;
                guessArr[i] = null;
            }
        }

        for (let i = 0; i < this.wordLength; i++) {
            if (guessArr[i] && solArr.includes(guessArr[i])) {
                result[i] = 'present';
                solArr[solArr.indexOf(guessArr[i])] = null;
            }
        }
        return result;
    }

    updateUI() {
        const rows = this.gridElement.querySelectorAll('.row');
        const revealMode = this.getRevealMode();

        rows.forEach(row => {
            row.querySelectorAll('.tile').forEach(tile => {
                tile.textContent = '';
                tile.setAttribute('data-state', 'empty');
            });
        });

        this.kbElement.querySelectorAll('.key').forEach(key => key.removeAttribute('data-state'));

        this.guesses.forEach((guess, rowIndex) => {
            const tiles = rows[rowIndex].querySelectorAll('.tile');
            guess.word.split('').forEach((char, columnIndex) => {
                tiles[columnIndex].textContent = revealMode === 'open' ? char : '';
                tiles[columnIndex].setAttribute('data-state', revealMode === 'none' ? 'masked' : guess.result[columnIndex]);
            });
        });

        const shouldRenderLiveGuess = !this.gameOver && (this.isFocusedBoard || (this.isAI && (this.typing || this.currentGuess.length > 0)));
        if (shouldRenderLiveGuess) {
            const currentRow = rows[this.guesses.length];
            if (currentRow) {
                const tiles = currentRow.querySelectorAll('.tile');
                tiles.forEach((tile, index) => {
                    tile.textContent = this.currentGuess[index] || '';
                    tile.setAttribute('data-state', this.currentGuess[index] ? 'tbd' : 'empty');
                });
            }
        }

        this.guesses.forEach(guess => {
            guess.word.split('').forEach((char, index) => {
                const key = this.getKeyElementByChar(char);
                if (!key) return;
                const currentState = key.getAttribute('data-state');
                const newState = guess.result[index];

                if (newState === 'correct') {
                    key.setAttribute('data-state', 'correct');
                } else if (newState === 'present' && currentState !== 'correct') {
                    key.setAttribute('data-state', 'present');
                } else if (newState === 'absent' && !currentState) {
                    key.setAttribute('data-state', 'absent');
                }
            });
        });

        const [icon, tone, label] = this.getState();
        this.setIconText(this.boardStateElement, icon, label);
        this.boardStateElement.dataset.tone = tone;
        const reaction = this.getReaction();
        this.reactionElement.hidden = !reaction;
        if (reaction) this.setIconText(this.reactionElement, ...reaction);
        this.boardNoteElement.textContent = this.getNote(revealMode);
        this.pointsElement.textContent = `${this.stats.points} ${Math.abs(this.stats.points) === 1 ? 'point' : 'points'}`;
        this.boardMetricsElement.hidden = this.stats.passed === 0;
        this.boardMetricsElement.textContent = `${this.stats.passed} solved, best ${this.stats.bestSolveSteps}, average ${this.getAverageSolveSteps()}`;
        this.boardElement.classList.toggle('is-complete', this.gameOver);
        this.boardElement.classList.toggle('is-thinking', this.thinking);
        this.boardElement.classList.toggle('is-typing', this.typing);
        this.boardElement.dataset.status = this.status;
        this.boardElement.dataset.revealMode = revealMode;
    }
}
