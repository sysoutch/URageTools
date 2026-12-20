import {
    DEFAULT_AI_MODEL,
    DEFAULT_WORD_MODEL,
    ROUND_TRANSITION_DELAY_MS,
    clampWordLength,
    createWordMask,
    extractOllamaText,
    generateWithOllama,
    getBuiltinWords
} from '../shared.js';
import { ComputerAI, OllamaAI, PlayerBoard } from '../players.js';

const AI_STUCK_REVEAL_FAILURE_THRESHOLD = 3;

export function installGameManagerRoundFlowMethods(GameManager) {
    class RoundFlowMethods {
        getActivePlayers() {
            if (this.mode === 'elimination') {
                return this.players.filter(player => player.status !== 'lost');
            }
            return this.players;
        }

        ensureFocusedPlayer() {
            const focusableHumans = this.getActivePlayers().filter(player => !player.isAI && !player.gameOver);
            if (focusableHumans.length === 0) return;
            const isFocusedValid = focusableHumans.some(player => player.id === this.focusedPlayerId);
            if (!isFocusedValid) {
                this.setFocusedPlayer(focusableHumans[0].id);
            }
        }

        getRoundRevision() {
            return this.roundSharedRevision;
        }

        async handleAIRevealSolution(payload = {}) {
            if (this.gameEnded || this.roundTransitioning) {
                return { handled: false, note: '' };
            }

            const playerId = parseInt(payload.playerId, 10);
            const player = this.players.find(currentPlayer => currentPlayer.id === playerId);
            if (!player || player.gameOver) {
                return { handled: false, note: '' };
            }

            const language = this.getSelectedLanguage();
            const candidate = String(payload.solution || player.solution || '').trim().toUpperCase();
            if (candidate.length !== this.wordLength) {
                return { handled: false, note: 'Reveal skipped because the round solution is unavailable.' };
            }

            let review = { accepted: false, yesVotes: 0, noVotes: 0, reviewers: [], reviewApplied: false };
            let languageAccepted = false;
            const token = this.matchToken;
            try {
                review = await this.reviewCandidateWithModels(candidate, language);
                languageAccepted = review.accepted ? await this.verifyWordLanguage(candidate, language) : false;
            } catch (error) {
                console.warn(`AI reveal review failed for "${candidate}"`, error);
            }

            if (token !== this.matchToken || player.gameOver) return { handled: false, note: '' };
            const accepted = review.accepted && languageAccepted;
            let penaltyPoints = 0;
            if (accepted) {
                penaltyPoints = this.applyPenaltyPoints(
                    player,
                    this.getAIRevealPenaltyPoints(),
                    `Looked at the word, minus ${this.getAIRevealPenaltyPoints()} points.`
                );
            }

            const statusMessage = `${player.name} gave up and saw the word.`;
            player.markSkipped(accepted ? `Looked at the word, minus ${penaltyPoints} points.` : 'Looked at the word.');
            player.roundNote = player.lastRoundSummary?.text || '';
            player.updateUI();

            this.updateRoundStatus(statusMessage);
            this.checkGameStatus();
            return {
                handled: true,
                accepted,
                penaltyPoints,
                note: player.roundNote
            };
        }

        markRemainingPlayersSkipped(exemptPlayerId, note) {
            this.getActivePlayers().forEach(player => {
                if (player.id === exemptPlayerId || player.gameOver) return;
                player.markSkipped(note);
            });
        }

        shouldAutoCloseRoundOnSolve() {
            return this.peekMode === 'open' && this.mode !== 'elimination';
        }

        buildEliminationCheckpointRequirements(wordLength = this.wordLength, checkpointCount = this.eliminationCheckpointCount) {
            const normalizedLength = clampWordLength(wordLength);
            const normalizedCount = Math.max(1, Math.min(normalizedLength, parseInt(checkpointCount, 10) || 1));
            return Array.from({ length: normalizedCount }, (_, index) =>
                Math.max(1, Math.ceil((normalizedLength * (index + 1)) / normalizedCount))
            );
        }

        buildEliminationCheckpointTimes(roundTimeLimit = this.eliminationRoundTimeLimit, checkpointCount = this.eliminationCheckpointCount) {
            const totalTime = Math.max(5, parseInt(roundTimeLimit, 10) || 30);
            const normalizedCount = Math.max(1, parseInt(checkpointCount, 10) || 1);
            return Array.from({ length: normalizedCount }, (_, index) =>
                Math.max(1, Math.ceil((totalTime * (index + 1)) / normalizedCount))
            );
        }

        getPlayerLockedGreenCount(player) {
            if (!player || !Array.isArray(player.guesses)) return 0;
            const locked = new Set();
            player.guesses.forEach(guess => {
                if (!Array.isArray(guess?.result)) return;
                guess.result.forEach((state, index) => {
                    if (state === 'correct') {
                        locked.add(index);
                    }
                });
            });
            return locked.size;
        }

        describeGreenRequirement(requiredGreens) {
            const normalized = Math.max(1, parseInt(requiredGreens, 10) || 1);
            return `${normalized} green ${normalized === 1 ? 'letter' : 'letters'}`;
        }

        clearEliminationRoundTimer() {
            if (this.mode !== 'elimination') return;
            clearInterval(this.timerInterval);
            this.timerInterval = null;
        }

        updateEliminationRoundStatus(prefix = '') {
            const activePlayers = this.getActivePlayers();
            if (activePlayers.length === 0) {
                this.updateRoundStatus(prefix || 'Everyone is out.');
                return;
            }
            const checkpointNumber = Math.min(this.eliminationCheckpointIndex + 1, this.eliminationCheckpointRequirements.length);
            const requirement = this.eliminationCheckpointRequirements[this.eliminationCheckpointIndex] || this.wordLength;
            const safeCount = activePlayers.filter(player => player.status === 'won').length;
            const elapsed = this.eliminationRoundTimeLimit - this.timeLeft;
            const secondsLeft = Math.max(0, (this.eliminationCheckpointTimes[this.eliminationCheckpointIndex] || 0) - elapsed);
            const baseText = `Checkpoint ${checkpointNumber} of ${this.eliminationCheckpointRequirements.length} in ${secondsLeft} s: ${this.describeGreenRequirement(requirement)}. ${safeCount} of ${activePlayers.length} solved.`;
            this.updateRoundStatus(prefix ? `${prefix} ${baseText}` : baseText);
        }

        async evaluateEliminationCheckpoint(checkpointIndex = this.eliminationCheckpointIndex) {
            if (this.mode !== 'elimination' || this.gameEnded || this.roundTransitioning) return;
            const requirement = this.eliminationCheckpointRequirements[checkpointIndex];
            if (!Number.isFinite(requirement)) return;

            const checkpointNumber = checkpointIndex + 1;
            const totalCheckpoints = this.eliminationCheckpointRequirements.length;
            const isFinalCheckpoint = checkpointNumber >= totalCheckpoints;
            const activePlayers = this.getActivePlayers();

            activePlayers.forEach(player => {
                if (player.status === 'won') return;
                const greenCount = this.getPlayerLockedGreenCount(player);
                if (greenCount >= requirement) {
                    if (!player.gameOver) {
                        player.roundNote = `Checkpoint ${checkpointNumber} passed with ${greenCount} green.`;
                        player.updateUI();
                    }
                    return;
                }
                player.markLost(`Out at checkpoint ${checkpointNumber}: ${greenCount} of ${this.describeGreenRequirement(requirement)}.`);
            });

            this.eliminationCheckpointIndex = checkpointIndex + 1;
            const survivors = this.getActivePlayers();
            if (survivors.length === 0) {
                this.clearEliminationRoundTimer();
                this.endGame(this.players.length === 1 ? `Out after ${this.players[0].stats.passed} solved` : 'Everyone is out, nobody wins');
                return;
            }
            if (survivors.length === 1 && this.players.length > 1) {
                this.clearEliminationRoundTimer();
                this.endGame(`${this.verb(survivors[0], 'win', 'wins')}, everyone else is out`);
                return;
            }
            if (isFinalCheckpoint) {
                this.clearEliminationRoundTimer();
                await this.queueNextRound('Last checkpoint passed.');
                return;
            }

            this.updateEliminationRoundStatus();
        }

        getSharedGuessContext(forPlayerId) {
            return this.players
                .filter(player => player.id !== forPlayerId)
                .map(player => ({
                    player: player.name,
                    guesses: player.guesses.map(guess => ({ word: guess.word, result: guess.result }))
                }))
                .filter(entry => entry.guesses.length > 0);
        }

        sleep(ms) {
            return new Promise(resolve => setTimeout(resolve, ms));
        }

        async queueNextRound(reason) {
            if (this.gameEnded || this.roundTransitioning) return;
            this.roundTransitioning = true;
            this.clearEliminationRoundTimer();
            this.updateRoundStatus(`${reason} Next word in a moment...`);
            const token = this.matchToken;
            await this.sleep(ROUND_TRANSITION_DELAY_MS);
            if (this.gameEnded || token !== this.matchToken) return;
            await this.nextRound();
        }

        markUnfinishedPlayersAsSkipped() {
            this.getActivePlayers().forEach(player => {
                if (player.gameOver) return;
                player.markSkipped('Time is up.');
            });
        }

        async handlePlayerFinished(event) {
            if (this.gameEnded) return;

            const detail = event?.detail || {};
            const player = this.players.find(currentPlayer => currentPlayer.id === detail.playerId);
            if (!player) {
                this.checkGameStatus();
                return;
            }

            if (detail.status === 'won') {
                const guessCount = detail.guessesUsed || player.guesses.length;
                const points = this.awardSolvePoints(player, guessCount);
                const stepLabel = this.describeSteps(guessCount);
                const token = this.matchToken;
                const closesRound = this.shouldAutoCloseRoundOnSolve();
                if (closesRound) {
                    this.markRemainingPlayersSkipped(player.id, `${this.verb(player, 'were', 'was')} first.`);
                    this.timedRoundActive = false;
                }

                const review = await this.reviewSolvedWordForRound(player.solution, this.getSelectedLanguage());
                if (this.gameEnded || token !== this.matchToken) return;
                const reviewNote = review.accepted ? '' : ' The models do not know this word, it will not come again.';

                if (closesRound && this.mode === 'standard') {
                    this.endGame(this.players.length === 1 ? `Solved in ${stepLabel}` : `${this.verb(player, 'win', 'wins')} in ${stepLabel}`);
                    return;
                }
                if (closesRound) {
                    if (this.gamesToWin > 0 && player.stats.passed >= this.gamesToWin) {
                        this.endGame(`${player.name} solved ${player.stats.passed} and ${player.name === 'You' ? 'win' : 'wins'}`);
                    } else {
                        this.queueNextRound(`${player.name} solved it in ${stepLabel}, ${points} points.${reviewNote}`);
                    }
                    return;
                }

                if (this.mode === 'elimination' && !this.roundTransitioning && this.getActivePlayers().every(other => other.status === 'won')) {
                    this.clearEliminationRoundTimer();
                    this.queueNextRound('Everyone solved it.');
                    return;
                }
            }

            this.checkGameStatus();
        }

        stopPlayers() {
            this.matchToken++;
            clearInterval(this.timerInterval);
            this.players.forEach(player => {
                player.roundActionToken++;
                player.clearPendingMoveTimer();
                player.gameOver = true;
                player.kbElement.remove();
            });
        }

        showSetup() {
            this.stopPlayers();
            this.gameEnded = false;
            this.roundTransitioning = false;
            this.roundNumber = 0;
            this.roundFirstSolverId = null;
            this.roundScoredPlayerIds = new Set();
            this.latestSolvedWordReview = null;
            this.currentRoundSolvedWordReview = null;
            this.peekMode = this.getSelectedPeekMode();
            this.currentSetupStepKey = 'basics';
            this.currentSetupSourcePanel = 'upload';
            this.rejectedGenerationWordsByLanguage = {};
            this.usedRoundSolutionsByLanguage = {};
            this.currentRoundAIKnowledgeSamples = {};
            this.currentRoundAIOpeningGuesses = {};
            this.currentRoundCandidatePool = [];
            this.currentMatchCandidatePool = [];
            this.timedRoundActive = false;
            this.updateRoundNumber(0);
            this.updateRoundStatus('Setup');
            this.setTimerVisibility(false);
            this.refreshWordSourceState();
            this.updateAIOptionsVisibility();
            document.getElementById('time-left').textContent = '0';
            this.setViewState('setup');
            document.body.dataset.peekMode = this.peekMode;
            document.body.dataset.playerCount = '0';
            this.players = [];
            this.teamModeEnabled = false;
            this.resetTeamState();
            clearInterval(this.timerInterval);
        }

        async startGame() {
            this.stopPlayers();
            this.setSetupMessage('');
            const humanPlayerCount = this.getSelectedHumanPlayerCount();
            const aiPlayerCount = this.getSelectedAIPlayerCount();
            const tactic = document.getElementById('ai-tactic').value;
            const language = this.getSelectedLanguage();
            const problem = humanPlayerCount + aiPlayerCount <= 0 ? ['basics', 'Add at least one person or AI.']
                : !language ? ['basics', 'Type the name of the language.']
                : this.isUploadedWordsEnabled() && !this.getUploadedWordsForLanguage(language, this.getSelectedWordLength(), this.getWordStyleOptions(true)).length
                    ? ['sources', `Your own list has no ${language} words with ${this.getSelectedWordLength()} letters.`]
                : aiPlayerCount > 0 && this.getSelectedAIBackend() === 'llm' && this.ollamaReady === false
                    ? ['ai', 'Ollama is not running. Start it and check again, or let the computer play.'] : null;
            if (problem) {
                if (document.body.dataset.view !== 'setup') this.showSetup();
                this.setSetupWizardStep(problem[0]);
                this.setSetupMessage(problem[1]);
                return;
            }
            this.wordLength = this.getSelectedWordLength();
            this.wordPoolSize = this.getSelectedWordPoolSize();
            this.wordStyleOptions = this.getWordStyleOptions(true);
            this.peekMode = this.getSelectedPeekMode();
            this.teamModeEnabled = this.isTeamModeEnabled();
            this.aiBackend = this.getSelectedAIBackend();
            this.aiWordKnowledge = this.getSelectedAIWordKnowledge();
            this.aiDecisionMode = this.getSelectedAIDecisionMode();
            this.aiGuessPoolTarget = this.getSelectedAIGuessPoolTarget();
            this.wordModel = this.getSelectedModel('word-model', 'custom-word-model', DEFAULT_WORD_MODEL);
            const selectedAIModels = this.aiBackend === 'llm'
                ? this.getSelectedAIModels(aiPlayerCount)
                : Array.from({ length: aiPlayerCount }, () => 'computer');
            const aiPlayerNames = this.aiBackend === 'llm'
                ? this.buildAIPlayerNames(selectedAIModels)
                : Array.from({ length: aiPlayerCount }, (_, index) => aiPlayerCount === 1 ? 'Computer' : `Computer ${index + 1}`);
            this.aiModel = selectedAIModels[0] || DEFAULT_AI_MODEL;

            this.mode = document.getElementById('game-mode').value;
            this.gameEnded = false;
            this.roundTransitioning = false;
            this.roundNumber = 0;
            this.roundFirstSolverId = null;
            this.roundScoredPlayerIds = new Set();
            this.latestSolvedWordReview = null;
            this.currentRoundSolvedWordReview = null;
            this.eliminationRoundTimeLimit = this.getSelectedEliminationRoundTimeLimit();
            this.eliminationCheckpointCount = this.getSelectedEliminationCheckpointCount(this.wordLength);
            this.eliminationCheckpointIndex = 0;
            this.eliminationCheckpointRequirements = this.buildEliminationCheckpointRequirements(this.wordLength, this.eliminationCheckpointCount);
            this.eliminationCheckpointTimes = this.buildEliminationCheckpointTimes(this.eliminationRoundTimeLimit, this.eliminationCheckpointCount);
            this.rejectedGenerationWordsByLanguage = {};
            this.usedRoundSolutionsByLanguage = {};
            this.currentRoundAIKnowledgeSamples = {};
            this.currentRoundAIOpeningGuesses = {};
            this.currentRoundCandidatePool = [];
            this.currentMatchCandidatePool = [];
            this.timedRoundActive = false;
            this.updateRoundNumber(0);
            this.updateRoundStatus('Preparing match...');

            const wrapper = document.getElementById('players-wrapper');
            wrapper.innerHTML = '';
            const keyboardContainer = document.getElementById('keyboard-dock');
            this.players = [];
            this.resetTeamState();
            this.setViewState('match');
            document.body.dataset.mode = this.mode;
            document.body.dataset.peekMode = this.peekMode;
            document.body.dataset.playerCount = String(humanPlayerCount + aiPlayerCount);

            this.players = [];
            for (let index = 0; index < humanPlayerCount; index++) {
                this.players.push(new PlayerBoard(
                    index,
                    humanPlayerCount === 1 ? 'You' : `Player ${index + 1}`,
                    wrapper,
                    false,
                    this.wordLength,
                    this.wordStyleOptions,
                    {
                        keyboardContainer,
                        language,
                        guessValidatorProvider: guess => this.validateSubmittedGuess(guess, language, this.wordLength, this.wordStyleOptions)
                    }
                ));
            }

            for (let index = 0; index < aiPlayerCount; index++) {
                const aiPlayerId = this.players.length;
                const aiName = aiPlayerNames[index] || selectedAIModels[index] || DEFAULT_AI_MODEL;
                const AIClass = this.aiBackend === 'computer' ? ComputerAI : OllamaAI;
                this.players.push(new AIClass(
                    aiPlayerId,
                    aiName,
                    wrapper,
                    tactic,
                    language,
                    selectedAIModels[index] || DEFAULT_AI_MODEL,
                    this.wordLength,
                    this.wordStyleOptions,
                    {
                        canGuessProvider: () => !this.gameEnded && !this.roundTransitioning,
                        memoryEnabledProvider: () => this.isLLMMemoryEnabled(),
                        memoryWordsProvider: (model, lang, wordLength, styleOptions) => this.getModelMemoryWords(model, lang, wordLength, styleOptions, 80, 'ai'),
                        memoryBankProvider: (model, lang, wordLength, styleOptions) => this.getModelGuessMemory(model, lang, wordLength, styleOptions, 160, 'ai'),
                        rememberWordHook: (model, lang, word, wordLength, styleOptions) => this.rememberModelWord(model, lang, word, wordLength, styleOptions, 'ai'),
                        rememberGuessMemoryHook: (model, lang, entry, wordLength, styleOptions) => this.rememberModelGuessMemory(model, lang, entry, wordLength, styleOptions, 'ai'),
                        dictionaryWordsProvider: (lang, wordLength, styleOptions) => this.getAIKnowledgeWords(
                            lang,
                            wordLength,
                            styleOptions,
                            aiPlayerId,
                            selectedAIModels[index] || DEFAULT_AI_MODEL
                        ),
                        knownWordsProvider: () => this.getAIWordUniverse(language, this.wordLength, this.wordStyleOptions),
                        openingGuessProvider: (lang, wordLength, styleOptions, playerId, model) => this.getAIOpeningGuess(
                            lang,
                            wordLength,
                            styleOptions,
                            playerId,
                            model
                        ),
                        knowledgeModeProvider: () => this.aiWordKnowledge,
                        decisionModeProvider: () => this.aiDecisionMode,
                        runLLMTaskProvider: task => this.runQueuedAITask(task),
                        revealFailureThresholdProvider: () => AI_STUCK_REVEAL_FAILURE_THRESHOLD,
                        handleRevealSolutionHook: payload => this.handleAIRevealSolution(payload),
                        matchStateProvider: () => ({
                            mode: this.mode,
                            roundNumber: this.roundNumber,
                            timeLeft: this.timeLeft,
                            targetGames: this.gamesToWin,
                            winsSoFar: this.players[aiPlayerId]?.stats?.passed || 0,
                            checkpointIndex: this.eliminationCheckpointIndex,
                            checkpointRequirement: this.eliminationCheckpointRequirements[this.eliminationCheckpointIndex] || 0
                        }),
                        allowedWordsProvider: (lang, wordLength, styleOptions) => this.getAllowedGuessWords(lang, wordLength, styleOptions),
                        guessPoolTarget: this.aiGuessPoolTarget,
                        getSharedRoundContext: () => (this.peekMode === 'open' && this.canPlayerPeekOthers(aiPlayerId))
                            ? this.getSharedGuessContext(aiPlayerId)
                            : [],
                        getRoundRevision: () => this.getRoundRevision(),
                        guessValidatorProvider: guess => this.validateSubmittedGuess(guess, language, this.wordLength, this.wordStyleOptions)
                    }
                ));
            }

            if (this.players.length > 0) {
                this.assignPlayerTeams();
                const firstHuman = this.players.find(player => !player.isAI);
                this.setFocusedPlayer((firstHuman || this.players[0]).id);
            }
            this.applyPeekModePresentation();
            this.renderTeamPanel();

            clearInterval(this.timerInterval);
            if (this.mode === 'timed') {
                this.timeLeft = Math.max(10, parseInt(document.getElementById('time-limit').value, 10) || 300);
                this.gamesToWin = Math.max(0, parseInt(document.getElementById('target-games').value, 10) || 0);
                this.setTimerVisibility(true);
                this.startTimer();
            } else if (this.mode === 'elimination') {
                this.timeLeft = this.eliminationRoundTimeLimit;
                document.getElementById('time-left').textContent = String(this.timeLeft);
                this.setTimerVisibility(true);
            } else {
                this.timeLeft = 0;
                document.getElementById('time-left').textContent = '0';
                this.setTimerVisibility(false);
            }

            document.getElementById('current-mode').textContent = this.mode === 'timed'
                ? this.gamesToWin > 0 ? `First to ${this.gamesToWin} words` : 'As many words as you can'
                : this.mode === 'elimination' ? 'Elimination' : this.players.length > 1 ? 'First to solve wins' : 'One word';
            await this.nextRound();
        }

        startTimer() {
            document.getElementById('time-left').textContent = String(this.timeLeft);
            this.timerInterval = setInterval(() => {
                if (this.gameEnded) return;
                if (!this.timedRoundActive) return;
                this.timeLeft = Math.max(0, this.timeLeft - 1);
                document.getElementById('time-left').textContent = String(this.timeLeft);
                if (this.timeLeft <= 0) {
                    clearInterval(this.timerInterval);
                    this.markUnfinishedPlayersAsSkipped();
                    this.endGame('Time is up');
                }
            }, 1000);
        }

        startEliminationRoundTimer() {
            this.clearEliminationRoundTimer();
            this.timeLeft = this.eliminationRoundTimeLimit;
            this.eliminationCheckpointIndex = 0;
            this.eliminationCheckpointRequirements = this.buildEliminationCheckpointRequirements(this.wordLength, this.eliminationCheckpointCount);
            this.eliminationCheckpointTimes = this.buildEliminationCheckpointTimes(this.eliminationRoundTimeLimit, this.eliminationCheckpointCount);
            document.getElementById('time-left').textContent = String(this.timeLeft);
            this.updateEliminationRoundStatus();

            this.timerInterval = setInterval(() => {
                if (this.gameEnded || this.roundTransitioning) return;
                this.timeLeft = Math.max(0, this.timeLeft - 1);
                document.getElementById('time-left').textContent = String(this.timeLeft);

                const elapsed = this.eliminationRoundTimeLimit - this.timeLeft;
                while (
                    this.eliminationCheckpointIndex < this.eliminationCheckpointTimes.length
                    && elapsed >= this.eliminationCheckpointTimes[this.eliminationCheckpointIndex]
                    && !this.gameEnded
                    && !this.roundTransitioning
                ) {
                    this.evaluateEliminationCheckpoint(this.eliminationCheckpointIndex);
                }

                if (!this.gameEnded && !this.roundTransitioning && this.timeLeft > 0) {
                    this.updateEliminationRoundStatus();
                }
            }, 1000);
        }

        async nextRound() {
            if (this.gameEnded) return;
            this.clearEliminationRoundTimer();
            this.roundTransitioning = true;
            this.timedRoundActive = false;
            this.currentRoundCandidatePool = [];
            this.roundNumber++;
            this.roundSharedRevision = 0;
            this.roundFirstSolverId = null;
            this.roundScoredPlayerIds = new Set();
            this.currentRoundSolvedWordReview = null;
            this.currentRoundAIKnowledgeSamples = {};
            this.currentRoundAIOpeningGuesses = {};
            this.updateRoundNumber(this.roundNumber);
            this.updateRoundStatus('Looking for a word...');

            const token = this.matchToken;
            const language = this.getSelectedLanguage();
            const styleOptions = this.wordStyleOptions;
            this.roundWordSource = this.roundWordSource === 'builtin' && this.currentMatchCandidatePool.length ? 'builtin' : 'model';
            const targetPoolSize = this.wordPoolSize;
            const storedMemoryWords = this.getRoundMemoryWords(language, this.wordLength, styleOptions);
            const promptMemoryWords = this.getPromptMemoryWords(storedMemoryWords);
            let solution = '';
            let attempts = 0;
            const maxAttempts = 4;
            const rejectedWordsThisRound = new Set([
                ...this.getRejectedGenerationWords(language, this.wordLength, styleOptions),
                ...this.getPersistentlyRejectedWords(language, this.wordLength, styleOptions)
            ]);
            const shouldReuseExistingPool = this.mode !== 'standard'
                && this.currentMatchCandidatePool.length > 0
                && this.getCurrentMatchCandidatePool(this.wordLength, styleOptions)
                    .some(candidate => !this.getUsedRoundSolutions(language, this.wordLength, styleOptions).has(candidate));

            if (!solution && shouldReuseExistingPool) {
                const reusablePool = this.getCurrentMatchCandidatePool(this.wordLength, styleOptions)
                    .filter(candidate => !rejectedWordsThisRound.has(candidate));
                if (reusablePool.length > 0) {
                    this.currentRoundCandidatePool = [...reusablePool];
                    solution = this.pickRandomRoundSolution(reusablePool, language, this.wordLength, styleOptions, rejectedWordsThisRound);
                }
            }

            if (this.isUploadedWordsEnabled()) {
                const uploadedWords = this.getUploadedWordsForLanguage(language, this.wordLength, styleOptions);
                if (uploadedWords.length > 0) {
                    this.currentRoundCandidatePool = [...uploadedWords];
                    this.currentMatchCandidatePool = [...uploadedWords];
                    solution = this.pickRandomRoundSolution(uploadedWords, language, this.wordLength, styleOptions, rejectedWordsThisRound);
                }
            }

            while (this.ollamaReady !== false && solution.length !== this.wordLength && attempts < maxAttempts) {
                attempts++;
                try {
                    const memoryHint = promptMemoryWords.length
                        ? `- Previously confirmed valid words in ${language}: ${promptMemoryWords.join(', ')}.`
                        : '';
                    const rejectionHint = rejectedWordsThisRound.size
                        ? `- Do not include any of these rejected words for this round: ${Array.from(rejectedWordsThisRound).slice(0, 160).join(', ')}.`
                        : '';
                    const ruleLines = this.getWordPromptRuleLines(language, this.wordLength, styleOptions);
                    const basePrompt = `Task: Generate a candidate pool for a ${this.wordLength}-letter ${language} Wordle round.
Think of the full pool immediately and return JSON only with this schema:
{"candidates":["${createWordMask(this.wordLength)}"]}
Rules:
- Return exactly ${targetPoolSize} unique candidate words.
- WordleVS will randomly choose the final answer itself, so do not nominate a final word.
${ruleLines.join('\n')}
- Do not output anything except valid JSON.`;
                    const promptParts = [basePrompt];
                    if (memoryHint) promptParts.push(memoryHint);
                    if (rejectionHint) promptParts.push(rejectionHint);
                    const prompt = promptParts.join('\n');

                    const data = await generateWithOllama({
                        model: this.wordModel,
                        prompt,
                        format: 'json',
                        stream: false,
                        think: false,
                        options: {
                            temperature: 0.2,
                            num_predict: Math.max(320, Math.min(1200, targetPoolSize * 16)),
                            top_p: 0.9
                        }
                    });

                    let generationData = await this.parseCandidatePoolResponse(
                        extractOllamaText(data),
                        targetPoolSize,
                        this.wordLength,
                        styleOptions,
                        language
                    );
                    let candidatePool = this.buildRoundCandidatePool(
                        generationData.candidates,
                        storedMemoryWords,
                        rejectedWordsThisRound,
                        this.wordLength,
                        styleOptions
                    );

                    if (candidatePool.length === 0) {
                        const retryRejectionHint = rejectedWordsThisRound.size
                            ? `- Do not include any of these words: ${Array.from(rejectedWordsThisRound).slice(0, 160).join(', ')}.`
                            : '';
                        const retryPrompt = `Retry the same task.
Return JSON only with schema:
{"candidates":["${createWordMask(this.wordLength)}"]}
Rules:
- Return exactly ${targetPoolSize} unique candidate words.
- WordleVS will randomly choose the final answer itself.
${ruleLines.join('\n')}
${retryRejectionHint}
- Do not output anything except valid JSON.`;
                        const retryData = await generateWithOllama({
                            model: this.wordModel,
                            prompt: retryPrompt,
                            format: 'json',
                            stream: false,
                            think: false,
                            options: {
                                temperature: 0.0,
                                num_predict: Math.max(320, Math.min(1200, targetPoolSize * 16))
                            }
                        });
                        generationData = await this.parseCandidatePoolResponse(
                            extractOllamaText(retryData),
                            targetPoolSize,
                            this.wordLength,
                            styleOptions,
                            language
                        );
                        candidatePool = this.buildRoundCandidatePool(
                            generationData.candidates,
                            storedMemoryWords,
                            rejectedWordsThisRound,
                            this.wordLength,
                            styleOptions
                        );
                    }

                    if (candidatePool.length === 0 && attempts === maxAttempts) {
                        console.warn(`Word generator returned no usable candidates; expected ${targetPoolSize}, minimum target ${generationData.minimumPoolSize}.`);
                    }

                    if (generationData.isPartial && candidatePool.length > 0) {
                        console.warn(`[Round ${this.roundNumber}] Proceeding with a partial candidate pool (${generationData.poolSize}/${targetPoolSize}).`);
                    }

                    if (candidatePool.length > 0) {
                        this.currentRoundCandidatePool = [...candidatePool];
                        this.currentMatchCandidatePool = [...candidatePool];
                        solution = this.pickRandomRoundSolution(candidatePool, language, this.wordLength, styleOptions, rejectedWordsThisRound);
                    }
                } catch (error) {
                    console.warn(`Ollama error generating solution (attempt ${attempts}/${maxAttempts})`, error);
                }
                if (token !== this.matchToken || this.gameEnded) return;
            }

            if (solution.length !== this.wordLength) {
                const builtinWords = getBuiltinWords(language, this.wordLength, styleOptions);
                this.currentRoundCandidatePool = [...builtinWords];
                this.currentMatchCandidatePool = [...builtinWords];
                this.roundWordSource = 'builtin';
                solution = this.pickRandomRoundSolution(builtinWords, language, this.wordLength, styleOptions);
            }

            if (solution.length !== this.wordLength) {
                this.showSetup();
                this.setSetupMessage(this.ollamaReady === false
                    ? `There are no built-in ${language} words with ${this.wordLength} letters. Start Ollama, load your own list or change the length.`
                    : `The model found no ${language} word with ${this.wordLength} letters. Try another model, length or word list.`);
                return;
            }

            this.clearRejectedGenerationWords(language, this.wordLength, styleOptions);
            this.markUsedRoundSolution(language, solution, this.wordLength, styleOptions);
            this.rememberModelWord(this.wordModel, language, solution, this.wordLength, styleOptions, 'word');

            this.players.forEach(player => {
                if (this.mode === 'elimination' && player.status === 'lost') return;
                player.reset(solution, this.roundNumber);
            });

            const activePlayers = this.getActivePlayers();
            if (activePlayers.length === 0) {
                this.endGame(this.players.length === 1 ? `Out after ${this.players[0].stats.passed} solved` : 'Everyone is out, nobody wins');
                return;
            }

            this.ensureFocusedPlayer();
            this.updateTypingBar();
            this.roundTransitioning = false;
            this.timedRoundActive = this.mode === 'timed';
            if (this.mode === 'elimination') {
                this.startEliminationRoundTimer();
            } else {
                this.updateRoundStatus('');
            }
            this.triggerAITurns();
        }

        triggerAITurns() {
            this.players.forEach(player => {
                if (player instanceof OllamaAI && !player.gameOver) {
                    player.makeMove();
                }
            });
        }

        verb(player, forYou, forOthers) {
            return `${player.name} ${player.name === 'You' ? forYou : forOthers}`;
        }

        describeWinners(winners) {
            const best = Math.max(...winners.map(player => player.stats.points));
            const first = winners.filter(player => player.stats.points === best);
            return first.length === 1 ? `${this.verb(first[0], 'win', 'wins')} with ${best} points` : `Draw between ${first.map(player => player.name).join(' and ')}`;
        }

        checkGameStatus() {
            if (this.gameEnded) return;

            const activePlayers = this.getActivePlayers();
            const finishedCount = activePlayers.filter(player => player.gameOver).length;
            this.ensureFocusedPlayer();
            this.updateTypingBar();
            if (!this.roundTransitioning && activePlayers.length > 0) {
                if (this.mode === 'elimination') {
                    this.updateEliminationRoundStatus();
                } else {
                    this.updateRoundStatus(finishedCount ? `${finishedCount} of ${activePlayers.length} finished` : '');
                }
            }

            if (this.mode === 'standard') {
                if (activePlayers.length > 0 && finishedCount === activePlayers.length) {
                    const winners = activePlayers.filter(player => player.status === 'won');
                    if (winners.length === 1) {
                        this.endGame(this.players.length === 1 ? `Solved in ${this.describeSteps(winners[0].guesses.length)}` : this.verb(winners[0], 'win', 'wins'));
                    } else if (winners.length > 1) {
                        this.endGame(this.describeWinners(winners));
                    } else {
                        this.endGame('Nobody found the word');
                    }
                }
            } else if (this.mode === 'timed') {
                const winner = this.gamesToWin > 0
                    ? this.players.find(player => player.stats.passed >= this.gamesToWin)
                    : null;
                if (winner) {
                    this.endGame(`${winner.name} solved ${winner.stats.passed} and ${winner.name === 'You' ? 'win' : 'wins'}`);
                } else if (activePlayers.length > 0 && finishedCount === activePlayers.length) {
                    this.queueNextRound('Round over.');
                }
            } else if (this.mode === 'elimination') {
                if (activePlayers.length === 0) {
                    this.endGame(this.players.length === 1 ? `Out after ${this.players[0].stats.passed} solved` : 'Everyone is out, nobody wins');
                } else if (activePlayers.length === 1 && this.players.length > 1) {
                    this.endGame(`${this.verb(activePlayers[0], 'win', 'wins')}, everyone else is out`);
                } else if (finishedCount === activePlayers.length) {
                    this.clearEliminationRoundTimer();
                    this.queueNextRound(`${activePlayers.length} ${activePlayers.length === 1 ? 'player is' : 'players are'} still in.`);
                }
            }
        }
    }

    Object.getOwnPropertyNames(RoundFlowMethods.prototype).forEach(name => {
        if (name === 'constructor') return;
        GameManager.prototype[name] = RoundFlowMethods.prototype[name];
    });
}
