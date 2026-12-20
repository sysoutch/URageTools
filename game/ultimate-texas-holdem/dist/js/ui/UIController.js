/**
 * UIController - Manages all UI rendering and user interaction.
 *
 * Responsibilities:
 * - Render game components (table, players, cards, chips)
 * - Handle user input (betting buttons, action buttons)
 * - Update UI based on game state changes
 * - Manage modals, HUDs, and overlays
 * - Coordinate animations with game events
 * - Support responsive layout adjustments
 *
 * Dependencies: EventBus, AnimationManager, StateManager, Constants
 * Events consumed: 'round:start', 'cardsDealt', 'handEvaluated', 'payoutComplete'
 * Events emitted: 'userAction', 'betPlaced', 'settingsChanged'
 *
 * Public API:
 * - constructor()
 * - init()
 * - renderTable()
 * - renderPlayers(players)
 * - renderCards(holeCards, communityCards)
 * - updateBettingUI(anteBet, playBet)
 * - showActionButtons(visible)
 * - showModal(type, data)
 * - hideModal()
 */

import { bus } from '../core/EventBus.js';
import { state } from '../core/StateManager.js';
import { AnimationManager } from '../animations/AnimationManager.js';
import { AISeatManager } from './AISeatManager.js';
import { HandEvaluator } from '../poker/HandEvaluator.js';
import { DEALER_QUALIFICATION_OPTIONS } from '../poker/DealerQualification.js';
import { EVENTS, THEMES, THEME_COLORS } from '../config/constants.js';

const HAND_WARNING_OPTIONS = [
  ['HIGH_CARD', 'High Card'],
  ['ONE_PAIR', 'One Pair'],
  ['TWO_PAIR', 'Two Pair'],
  ['THREE_OF_A_KIND', 'Three of a Kind'],
  ['STRAIGHT', 'Straight'],
  ['FLUSH', 'Flush'],
  ['FULL_HOUSE', 'Full House'],
  ['FOUR_OF_A_KIND', 'Four of a Kind'],
  ['STRAIGHT_FLUSH', 'Straight Flush'],
  ['ROYAL_FLUSH', 'Royal Flush'],
];

const HAND_WARNING_RANKS = Object.fromEntries(HAND_WARNING_OPTIONS.map(([key], index) => [key, index]));

export class UIController {
  #animationManager;
  #aiSeatManager;
  #elements = new Map();
  #currentTheme;
  #isInitialized;
  #_prevCommunityCount = 0;
  #latestDealerHandName = '-';
  #latestPlayerHandName = '-';
  #latestDealerCards = [];
  #latestPlayerCards = [];
  #latestCommunityCards = [];
  #playerBestCardIds = new Set();
  #dealerBestCardIds = new Set();
  #shownCards = new Set();

  /**
   * Create a UIController instance.
   */
  constructor() {
    this.#animationManager = new AnimationManager();
    this.#aiSeatManager = new AISeatManager();
    this.#currentTheme = THEMES.CLASSIC;
    this.#isInitialized = false;
  }

  /**
   * Initialize the UI controller and bind events.
   */
  init() {
    if (this.#isInitialized) return;

    this.#bindEvents();
    this.#loadTheme(this.#currentTheme);
    this.renderTable();
    this.#bindButtons();
    this.#aiSeatManager.start(document.getElementById('table-ai-seats'));

    this.#isInitialized = true;
    console.log('[UIController] UI initialized.');
  }

  /**
   * Bind click handlers to all pre-built HTML buttons.
   */
  #bindButtons() {
    // Ante controls
    const anteMinus = document.getElementById('btn-ante-minus');
    const antePlus = document.getElementById('btn-ante-plus');
    if (anteMinus) anteMinus.addEventListener('click', () => this.handleAnteBet(-5));
    if (antePlus) antePlus.addEventListener('click', () => this.handleAnteBet(5));

    // Play controls
    const playMinus = document.getElementById('btn-play-minus');
    const playPlus = document.getElementById('btn-play-plus');
    if (playMinus) playMinus.addEventListener('click', () => this.handlePlayBet(-1));
    if (playPlus) playPlus.addEventListener('click', () => this.handlePlayBet(1));

    // Trips controls
    const tripsMinus = document.getElementById('btn-trips-minus');
    const tripsPlus = document.getElementById('btn-trips-plus');
    if (tripsMinus) tripsMinus.addEventListener('click', () => this.handleTripsBet(-5));
    if (tripsPlus) tripsPlus.addEventListener('click', () => this.handleTripsBet(5));

    this.#bindBetAmountInput('ante-amount', 'ante');
    this.#bindBetAmountInput('trips-amount', 'trips');
    this.#bindBetAmountInput('play-amount', 'play');

    // Action buttons
    const dealBtn = document.getElementById('btn-deal');
    const foldBtn = document.getElementById('btn-fold');
    const checkBtn = document.getElementById('btn-check');
    const betBtn = document.getElementById('btn-bet');
    const restartBtn = document.getElementById('btn-restart');
    const addCashBtn = document.getElementById('btn-add-cash');
    const settingsBtn = document.getElementById('btn-settings');
    const showDealerUpcardToggle = document.getElementById('toggle-show-dealer-upcard');
    const officialRulesToggle = document.getElementById('toggle-official-rules');

    if (dealBtn) dealBtn.addEventListener('click', () => this.handleDeal());
    if (foldBtn) foldBtn.addEventListener('click', () => this.handlePostFlopAction('fold'));
    if (checkBtn) checkBtn.addEventListener('click', () => this.handlePostFlopAction('check'));
    if (betBtn) betBtn.addEventListener('click', () => this.handleBetAction());
    if (restartBtn) restartBtn.addEventListener('click', () => this.#handleNewRound());
    if (addCashBtn) addCashBtn.addEventListener('click', () => this.#handleAddCash());
    if (settingsBtn) settingsBtn.addEventListener('click', () => this.#openSettingsModal());
    document.querySelectorAll('[data-chip]').forEach((chip) => {
      chip.addEventListener('click', () => this.handleAnteBet(Number(chip.dataset.chip)));
    });
    document.addEventListener('keydown', (event) => this.#handleKey(event));
    if (showDealerUpcardToggle) {
      showDealerUpcardToggle.addEventListener('change', (event) => {
        this.#handleDealerUpcardToggle(event.target.checked);
      });
    }
    if (officialRulesToggle) {
      officialRulesToggle.addEventListener('change', (event) => {
        this.#handleOfficialRulesToggle(event.target.checked);
      });
    }
  }

  /**
   * Subscribe to game events for UI updates.
   */
  #bindEvents() {
    // State change events - keep bet displays in sync with StateManager
    bus.on('stateChange', (data) => {
      this.#handleStateChange(data);
    });

    // Round events
    bus.on(EVENTS.ROUND_START, (data) => {
      this.#handleRoundStart(data);
    });

    bus.on(EVENTS.SHOWDOWN_START, () => {
      this.#aiSeatManager.revealHands();
      if (this.#latestDealerCards.length > 0) {
        this.renderDealerHand(this.#latestDealerCards, { revealAll: true });
      }
    });

    // Card events - handle both formats from different sources
    bus.on(EVENTS.CARDS_DEALT, (data) => {
      if (data.holeCards && data.communityCards) {
        this.renderCards(data.holeCards, data.communityCards);
        this.#aiSeatManager.dealHands(data.aiPlayers || []);
        if (data.dealerHand) {
          this.renderDealerHand(data.dealerHand);
        }
      } else if (data.playerHands && data.communityCards) {
        this.renderPlayerHands(data.playerHands, data.communityCards);
      } else if (data.dealerHand) {
        this.renderDealerHand(data.dealerHand);
      } else if (Array.isArray(data.communityCards)) {
        this.renderCommunityCards(data.communityCards);
      }
    });

    // Card dealing events from Deck
    bus.on('cardDealt', (data) => {
      this.#handleCardDealt(data);
    });

    // Hand evaluation events
    bus.on(EVENTS.HAND_EVALUATED, (data) => {
      this.#handleHandEvaluated(data);
    });

    bus.on(EVENTS.AI_ACTION, (data) => {
      this.#aiSeatManager.showAction(data);
    });

    // Payout events
    bus.on(EVENTS.PAYOUT_COMPLETE, (data) => {
      this.#handlePayoutComplete(data);
    });

    // Betting events
    bus.on(EVENTS.BET_PLACED, (data) => {
      this.updateBettingUI();
      this.#updateButtonStates();
    });
    bus.on(EVENTS.BET_INVALID, (data) => {
      this.#setResultStatus(data?.message || 'This bet is not available with the current bankroll.', true);
      this.#updateButtonStates();
    });

    // User action events
    bus.on(EVENTS.USER_ACTION, (data) => {
      this.updateBettingUI();
      this.#updateButtonStates();
    });

    // Round end events
    bus.on(EVENTS.ROUND_END, () => {
      this.#aiSeatManager.releasePlayers();
      this.#handleRoundEnd();
    });

    // Settings events
    bus.on('settingsChanged', (data) => {
      if (data.theme) {
        this.#loadTheme(data.theme);
      }
    });
  }

  /**
   * Handle state changes from StateManager.
   */
  #handleStateChange(data) {
    const current = data.current;

    if (
      current.showDealerUpcard !== data.previous.showDealerUpcard
      || current.debugRevealDealerCards !== data.previous.debugRevealDealerCards
    ) {
      this.#syncDealerUpcardToggle();
      if (this.#latestDealerCards.length > 0 && current.round !== 'showdown') {
        this.renderDealerHand(this.#latestDealerCards);
      }
    }

    if (current.tableRulePreset !== data.previous.tableRulePreset) {
      this.#syncOfficialRulesToggle();
      this.#syncRulesPresentation();
      this.#updateButtonStates();
    }

    // Update bet displays when anteBet or playBet change in state
    if (current.anteBet !== undefined || current.blindBet !== undefined || current.playBet !== undefined || current.tripsBet !== undefined || current.selectedPlayMultiplier !== undefined || current.round) {
      this.#updateBetDisplays();
    }

    // Update button states on any round/phase change
    if (current.round || current.phase) {
      this.#updateButtonStates();
    }
  }

  /**
   * Update bet amount displays directly from StateManager.
   */
  #updateBetDisplays() {
    const gameState = state.get();
    const anteAmountEl = document.getElementById('ante-amount');
    const blindAmountEl = document.getElementById('blind-amount');
    const playAmountEl = document.getElementById('play-amount');
    const tripsAmountEl = document.getElementById('trips-amount');
    const handsPlayedEl = document.getElementById('hands-played-display');
    const selectedPlayMultiplier = gameState.preflopRaiseMode === 'THREE_ONLY'
      ? 3
      : gameState.selectedPlayMultiplier || 3;
    const playDisplayAmount = gameState.playBet > 0
      ? gameState.playBet
      : (gameState.round === 'ante' || gameState.round === 'preflop') && (gameState.anteBet || 0) > 0
        ? (gameState.anteBet || 0) * selectedPlayMultiplier
        : 0;

    if (anteAmountEl) anteAmountEl.value = String(gameState.anteBet || 0);
    if (blindAmountEl) blindAmountEl.value = String(gameState.blindBet || 0);
    if (playAmountEl) playAmountEl.value = String(playDisplayAmount);
    if (tripsAmountEl) tripsAmountEl.value = String(gameState.tripsBet || 0);
    if (handsPlayedEl) handsPlayedEl.textContent = `${gameState.handsPlayed || 0}`;
  }

  /**
   * Handle round start event.
   */
  #handleRoundStart(data) {
    const { round } = data;
    const gameState = state.get();

    if (data.aiPlayers?.length) {
      this.#aiSeatManager.seatPlayers(data.aiPlayers);
    }

    if (round === 'ante' && data.freshStart) {
      this.resetForNextRound();
      this.#updateBetDisplays();
      this.#setResultStatus(
        (gameState.anteBet || 0) > 0
          ? this.#getOpeningStatusMessage(true)
          : this.#getOpeningStatusMessage(false)
      );
      this.#latestPlayerHandName = '-';
      this.#latestDealerHandName = '-';
      this.#latestDealerCards = [];
      this.#latestPlayerCards = [];
      this.#latestCommunityCards = [];
      this.#playerBestCardIds.clear();
      this.#dealerBestCardIds.clear();
    } else if (round === 'preflop') {
      this.#setResultStatus(state.get('preflopRaiseMode') === 'THREE_ONLY' ? 'Check, or raise 3 times the ante.' : 'Check, or raise 3 or 4 times the ante.');
    } else if (round === 'flop') {
      this.#setResultStatus(gameState.playBet > 0 ? 'Three cards are out.' : 'Three cards are out. Check, or raise twice the ante.');
    } else if (round === 'turn') {
      this.#setResultStatus('The fourth card is out.');
    } else if (round === 'river') {
      this.#setResultStatus(gameState.playBet > 0 ? 'All five cards are out.' : 'Last decision: fold, or raise once the ante.');
    }

    // Update button states based on phase
    this.#updateButtonStates();
  }

  /**
   * Handle hand evaluation event.
   */
  #handleHandEvaluated(data) {
    const { playerId, playerName, hand } = data;

    if (data.isDealer && data.qualifies !== undefined) {
      this.#latestDealerHandName = hand?.name || '-';
      this.#dealerBestCardIds = new Set((hand?.bestCards || []).map(card => card.id));
      this.#refreshShowdownHighlights();
      console.log(`[UIController] Dealer ${hand.name} - ${data.qualifies ? 'QUALIFIES' : 'DOES NOT QUALIFY'}`);
      return;
    }

    if (data.playerId && data.playerName !== 'You') {
      this.#aiSeatManager.setHandName(data.playerId, data.hand?.name);
      return;
    }

    if (playerId === 1 || playerName === 'You') {
      this.#latestPlayerHandName = hand?.name || '-';
      this.#playerBestCardIds = new Set((hand?.bestCards || []).map(card => card.id));
      this.#refreshShowdownHighlights();
    }
  }

  /**
   * Handle payout complete event.
   */
  #handlePayoutComplete(data) {
    const { result, outcomeLabel, playerHandName, dealerHandName } = data;

    const playerResolvedHand = playerHandName || this.#latestPlayerHandName || '-';
    const dealerResolvedHand = dealerHandName || this.#latestDealerHandName || '-';
    const outcomeText = outcomeLabel || (result.netProfit > 0 ? 'WIN' : result.netProfit < 0 ? 'LOSE' : 'PUSH');

    const resultDisplayEl = document.getElementById('result-display');
    const tableStageEl = document.querySelector('.table-stage');
    const profitEl = document.getElementById('net-profit');
    if (resultDisplayEl) {
      resultDisplayEl.classList.remove('center-message--status', 'center-message--error');
      resultDisplayEl.classList.add('center-message--outcome');
    }
    if (tableStageEl) {
      tableStageEl.classList.add('table-stage--showdown');
    }
    if (profitEl && result) {
      const isWin = result.netProfit > 0;
      const isPush = result.netProfit === 0;

      profitEl.textContent = isPush
        ? 'Even'
        : `${isWin ? '+' : '-'}$${Math.abs(result.netProfit).toLocaleString()}`;
      profitEl.className = `net-profit ${isWin ? 'win' : isPush ? 'push' : 'loss'}`;

      // Animate the result display
      this.#animationManager.play(profitEl, 'resultFlash', 500);
    }

    // Show hand name in result display
    const handNameEl = document.getElementById('hand-name');
    if (handNameEl) {
      handNameEl.textContent = { WIN: 'You win', LOSE: 'You lose', PUSH: 'Push', 'Dealer has the same hand as you': 'Same hand as the dealer', "Dealer didn't qualify": 'The dealer does not qualify' }[outcomeText] || outcomeText;
    }

    const playerHandSummaryEl = document.getElementById('player-hand-summary');
    const dealerHandSummaryEl = document.getElementById('dealer-hand-summary');
    if (playerHandSummaryEl) {
      playerHandSummaryEl.textContent = `You: ${playerResolvedHand}`;
    }
    if (dealerHandSummaryEl) {
      dealerHandSummaryEl.textContent = `Dealer: ${dealerResolvedHand}`;
    }
    this.#renderPayoutBreakdown(result.breakdown || []);

    const lastResultEl = document.getElementById('last-result-display');
    if (lastResultEl) {
      const shortOutcomeLabels = {
        WIN: 'Win',
        LOSE: 'Lose',
        "Dealer didn't qualify": 'No dealer hand',
        'Dealer has the same hand as you': 'Tie',
      };
      lastResultEl.textContent = shortOutcomeLabels[outcomeText] || outcomeText;
    }
  }

  /**
   * Handle round end - show new round button.
   */
  #handleRoundEnd() {
    const restartBtn = document.getElementById('btn-restart');
    const dealBtn = document.getElementById('btn-deal');
    const foldBtn = document.getElementById('btn-fold');
    const checkBtn = document.getElementById('btn-check');
    const betBtn = document.getElementById('btn-bet');

    if (restartBtn) {
      restartBtn.hidden = false;
      restartBtn.disabled = false;
    }
    if (dealBtn) dealBtn.hidden = true;
    if (foldBtn) foldBtn.hidden = true;
    if (checkBtn) checkBtn.hidden = true;
    if (betBtn) betBtn.hidden = true;
  }

  /**
   * Handle NEW ROUND button click - emit event to start a new round.
   */
  #handleNewRound() {
    console.log('[UIController] New Round requested.');
    bus.emit(EVENTS.NEW_ROUND_REQUESTED);
  }

  /** Ask for a top-up and credit it through the engine. */
  #handleAddCash() {
    const dialog = this.#openDialog('cash-modal', `
      <form class="tool-fields">
        <h2>Add cash</h2>
        <div class="tool-field">
          <label for="cash-amount">Dollars</label>
          <input id="cash-amount" name="amount" type="number" min="1" max="1000000" step="1" value="500" required>
        </div>
        <div class="tool-row dialog-foot">
          <button type="button" data-close>Cancel</button>
          <button type="submit" class="primary">Add</button>
        </div>
      </form>
    `);
    dialog.querySelector('input').select();
    dialog.querySelector('form').addEventListener('submit', (event) => {
      event.preventDefault();
      const amount = Number.parseInt(new FormData(event.currentTarget).get('amount'), 10);
      dialog.close();
      bus.emit(EVENTS.CASH_ADDED, { amount, playerId: 0 });
      this.#updateButtonStates();
    });
  }

  /** One way for every dialog: focus stays inside, Escape closes, focus goes back. */
  #openDialog(className, content) {
    this.hideModal();
    const dialog = document.createElement('dialog');
    dialog.className = `tool-dialog modal ${className}`;
    dialog.innerHTML = content;
    dialog.addEventListener('close', () => dialog.remove());
    dialog.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', () => dialog.close()));
    this.#getElement('modal-container').appendChild(dialog);
    dialog.showModal();
    return dialog;
  }

  openCashDialog() { this.#handleAddCash(); }

  #handleKey(event) {
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat || document.querySelector('dialog[open]')) return;
    const ids = { d: ['btn-deal', 'btn-restart'], c: ['btn-check'], r: ['btn-bet'], f: ['btn-fold'] }[event.key.toLowerCase()] || [];
    const button = ids.map((id) => document.getElementById(id)).find((entry) => !entry.hidden && !entry.disabled);
    button?.click();
  }

  // ==========================================================================
  // Rendering Methods
  // ==========================================================================

  /**
   * Render the main game table.
   * Caches existing DOM elements for later use instead of overwriting them.
   */
  renderTable() {
    // Cache all critical UI elements immediately so they're available in #getElement
    const ids = [
      'community-cards', 'dealer-area', 'result-display', 'net-profit',
      'bankroll-display', 'modal-container', 'controls-area'
    ];

    ids.forEach(id => {
      const el = document.getElementById(id);
      if (el) this.#elements.set(id, el);
    });

    // Cache the human player's main card container
    const humanCards = document.getElementById('player-cards');
    if (humanCards) {
      this.#elements.set('player-cards', humanCards);
    }

    this.#syncDealerUpcardToggle();
    this.#syncOfficialRulesToggle();
    this.#syncRulesPresentation();
    this.#renderBankrollDisplay(state.get('bankroll') || 0);

    console.log('[UIController] Table rendered with pre-built HTML.');
  }

  /**
   * Render dealer's hand.
   */
  renderDealerHand(dealerHand, options = {}) {
    const dealerArea = this.#getElement('dealer-area');
    if (!dealerArea || !dealerHand) return;
    this.#latestDealerCards = [...dealerHand];

    const revealAll = options.revealAll || state.get('round') === 'showdown';
    const showDealerUpcard = state.get('showDealerUpcard');
    const debugRevealDealerCards = state.get('debugRevealDealerCards');

    dealerArea.innerHTML = `
      <div class="dealer-cards" id="dealer-cards">
        ${dealerHand.map((card, idx) => {
          const shouldReveal = revealAll || debugRevealDealerCards || (showDealerUpcard && idx === 1);
          return this.#createCardHTML(card, shouldReveal, shouldReveal && this.#shouldDimDealerCard(card));
        }).join('')}
      </div>
    `;
  }

  /** Only cards that were not shown this way yet fly in. */
  #isNewCard(card, faceUp) {
    const key = `${card.id}:${faceUp}`;
    if (this.#shownCards.has(key)) return false;
    this.#shownCards.add(key);
    return true;
  }

  /**
   * Render cards on the table.
   */
  renderCards(holeCards, communityCards) {
    // Render player's hole cards (face up for human player)
    const playerCardsEl = this.#getElement('player-cards');
    if (playerCardsEl && holeCards) {
      this.#latestPlayerCards = [...holeCards];
      playerCardsEl.innerHTML = holeCards
        .map(card => this.#createCardHTML(card, true, this.#shouldDimPlayerCard(card)))
        .join('');
    }

    // Render community cards
    const communityEl = this.#getElement('community-cards');
    if (communityEl && communityCards) {
      this.#latestCommunityCards = [...communityCards];
      communityEl.innerHTML = Array.from({ length: 5 }, (_, index) => {
        const card = communityCards[index];
        return `<div class="card-slot">${card ? this.#createCardHTML(card, true, this.#shouldDimCommunityCard(card)) : ''}</div>`;
      }).join('');
    }

    this.#updateCurrentHandIndicator();
  }

  /**
   * Create HTML for a single card.
   */
  #createCardHTML(card, faceUp = false, dimmed = false) {
    const suitSymbol = { hearts: '&hearts;', diamonds: '&diams;', clubs: '&clubs;', spades: '&spades;' };
    const rankSymbol = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
    const rank = rankSymbol[card.rank] || card.rank;
    const suit = suitSymbol[card.suit];

    return `
      <div class="card ${this.#isNewCard(card, faceUp) ? 'card--new' : ''} ${faceUp ? 'card--face-up' : 'card--face-down'} card--${card.suit} ${dimmed ? 'card--dimmed' : ''}" data-card-id="${card.id}">
        <div class="card__front">
          <div class="card__corner">
            <span class="card__rank">${rank}</span>
            <span class="card__suit card__suit--${card.suit}">${suit}</span>
          </div>
          <div class="card__pip card__pip--${card.suit}">${suit}</div>
          <div class="card__corner card__corner--bottom">
            <span class="card__rank">${rank}</span>
            <span class="card__suit card__suit--${card.suit}">${suit}</span>
          </div>
        </div>
        <div class="card__back"></div>
      </div>
    `;
  }

  // ==========================================================================
  // Betting UI Methods
  // ==========================================================================

  /**
   * Update the betting UI with current bet amounts.
   */
  updateBettingUI() {
    const gameState = state.get();
    this.#renderBankrollDisplay(gameState.bankroll || 0);
  }

  /**
   * Reset the betting UI for a new round.
   */
  resetBettingUI() {
    this.#updateBetDisplays();
  }

  /**
   * Update UI state based on current phase.
   */
  #updateButtonStates() {
    const gameState = state.get();
    const usesOfficialRules = this.#usesOfficialRules(gameState);
    document.querySelector('.table-stage')?.classList.toggle('table-stage--opening', gameState.round === 'ante');

    // Ante controls - always enabled during ante round
    const anteMinus = document.getElementById('btn-ante-minus');
    const antePlus = document.getElementById('btn-ante-plus');
    const anteInput = document.getElementById('ante-amount');
    const bankrollRemainingForAnte = this.#getMaxAnte(gameState);
    if (anteMinus) anteMinus.disabled = gameState.round !== 'ante' || gameState.anteBet <= 0;
    if (antePlus) antePlus.disabled = gameState.round !== 'ante' || gameState.anteBet + 5 > bankrollRemainingForAnte;
    if (anteInput) {
      anteInput.disabled = gameState.round !== 'ante';
      anteInput.min = '0';
      anteInput.max = String(bankrollRemainingForAnte);
      anteInput.step = '5';
    }

    const tripsMinus = document.getElementById('btn-trips-minus');
    const tripsPlus = document.getElementById('btn-trips-plus');
    const tripsInput = document.getElementById('trips-amount');
    const bankrollRemainingForTrips = this.#getMaxTrips(gameState);
    if (tripsMinus) tripsMinus.disabled = gameState.round !== 'ante' || gameState.tripsBet <= 0;
    if (tripsPlus) tripsPlus.disabled = gameState.round !== 'ante' || (gameState.tripsBet || 0) + 5 > bankrollRemainingForTrips;
    if (tripsInput) {
      tripsInput.disabled = gameState.round !== 'ante';
      tripsInput.min = '0';
      tripsInput.max = String(bankrollRemainingForTrips);
      tripsInput.step = '5';
    }

    // Play controls - used to pick the preflop bet multiplier
    const playMinus = document.getElementById('btn-play-minus');
    const playPlus = document.getElementById('btn-play-plus');
    const playInput = document.getElementById('play-amount');
    const officialRulesToggle = document.getElementById('toggle-official-rules');
    const canAdjustPreflopMultiplier =
      (gameState.round === 'ante' && gameState.anteBet > 0)
      || gameState.round === 'preflop';
    const allowsFourX = gameState.preflopRaiseMode !== 'THREE_ONLY';
    const selectedPlayMultiplier = allowsFourX ? gameState.selectedPlayMultiplier || 3 : 3;
    if (playMinus) playMinus.disabled = !canAdjustPreflopMultiplier || selectedPlayMultiplier <= 3;
    if (playPlus) playPlus.disabled = !canAdjustPreflopMultiplier || !allowsFourX || selectedPlayMultiplier >= 4;
    if (playInput) {
      playInput.disabled = !canAdjustPreflopMultiplier;
      playInput.min = String((gameState.anteBet || 0) * 3);
      playInput.max = String((gameState.anteBet || 0) * (allowsFourX ? 4 : 3));
      playInput.step = String(gameState.anteBet || 5);
    }

    if (officialRulesToggle) {
      officialRulesToggle.disabled = !['ante', 'idle'].includes(gameState.round);
    }

    const blindZone = document.getElementById('blind-zone');
    const blindInput = document.getElementById('blind-amount');
    if (blindZone) {
      blindZone.classList.toggle('bet-zone--inactive', !usesOfficialRules);
    }
    if (blindInput) {
      blindInput.disabled = true;
      blindInput.readOnly = true;
    }

    // Deal button - visible during ante round once the ante is placed
    const dealBtn = document.getElementById('btn-deal');
    const restartBtn = document.getElementById('btn-restart');
    if (dealBtn) {
      dealBtn.hidden = gameState.round !== 'ante';
      dealBtn.disabled = gameState.anteBet === 0;
    }
    if (restartBtn) restartBtn.hidden = !(gameState.round === 'idle');

    // Street action buttons
    const foldBtn = document.getElementById('btn-fold');
    const checkBtn = document.getElementById('btn-check');
    const betBtn = document.getElementById('btn-bet');
    const hasDecision = ['preflop', 'flop', 'river'].includes(gameState.round)
      && ['decision', 'betting'].includes(gameState.phase);
    const isPreflopRound = gameState.round === 'preflop';
    const isFlop = gameState.round === 'flop';
    const isRiver = gameState.round === 'river';

    if (foldBtn) {
      foldBtn.disabled = !isRiver;
      foldBtn.hidden = !isRiver;
      this.#setActionButtonContent(foldBtn, 'x-lg', 'Fold');
    }
    if (checkBtn) {
      const canCheck = isPreflopRound || isFlop;
      checkBtn.disabled = !canCheck;
      this.#setActionButtonContent(checkBtn, 'check-lg', 'Check');
      checkBtn.hidden = !canCheck;
    }
    if (betBtn) {
      const betLabel = isPreflopRound
        ? `Raise ${selectedPlayMultiplier}x`
        : isFlop
          ? 'Raise 2x'
          : isRiver
            ? 'Raise 1x'
            : 'Raise';
      const betAmount = isPreflopRound
        ? (gameState.anteBet || 0) * selectedPlayMultiplier
        : isFlop
          ? (gameState.anteBet || 0) * 2
          : isRiver
            ? (gameState.anteBet || 0)
            : 0;
      const availableForPlay = this.#getAvailableForPlay(gameState);
      const canAffordBet = betAmount > 0 && betAmount <= availableForPlay;
      betBtn.disabled = !hasDecision || !canAffordBet;
      betBtn.title = hasDecision && !canAffordBet
        ? `Not enough cash: $${betAmount.toLocaleString()} required, $${availableForPlay.toLocaleString()} available.`
        : '';
      this.#setActionButtonContent(
        betBtn,
        'arrow-up',
        betLabel,
        betAmount > 0 ? `$${betAmount.toLocaleString()}` : null
      );
      betBtn.hidden = !hasDecision;
    }

    if (dealBtn) {
      this.#setActionButtonContent(dealBtn, 'suit-spade-fill', 'Deal');
    }

    document.querySelectorAll('[data-chip]').forEach((chip) => {
      chip.disabled = gameState.round !== 'ante' || bankrollRemainingForAnte - gameState.anteBet < Number(chip.dataset.chip);
    });
    const saloonBtn = document.getElementById('btn-saloon');
    if (saloonBtn) saloonBtn.disabled = !['ante', 'idle'].includes(gameState.round);
    document.querySelector('.bet-zone--play')?.classList.toggle('bet-zone--planned', !gameState.playBet);

    this.#renderBankrollDisplay(gameState.bankroll || 0);
  }

  /**
   * Handle ante bet button clicks.
   * @param {number} delta - Amount to add/subtract from ante.
   */
  handleAnteBet(delta) {
    const gameState = state.get();
    if (gameState.round !== 'ante') return;

    let newAmount = gameState.anteBet + delta;
    if (delta > 0) {
      const maxAnte = this.#getMaxAnte(gameState);
      // Clamp between min and bankroll
      newAmount = Math.max(5, Math.min(newAmount, maxAnte));
      // Round to nearest 5
      newAmount = Math.floor(newAmount / 5) * 5;
    } else {
      newAmount = Math.max(0, newAmount);
    }

    if (newAmount !== gameState.anteBet) {
      this.#placeAnteBet(newAmount);
    }
  }

  /**
   * Handle trips bet button clicks.
   * @param {number} delta - Amount to add/subtract from trips.
   */
  handleTripsBet(delta) {
    const gameState = state.get();
    if (gameState.round !== 'ante') return;

    let newAmount = (gameState.tripsBet || 0) + delta;
    if (delta > 0) {
      const maxTrips = this.#getMaxTrips(gameState);
      newAmount = Math.max(5, Math.min(newAmount, maxTrips));
      newAmount = Math.floor(newAmount / 5) * 5;
    } else {
      newAmount = Math.max(0, newAmount);
    }

    if (newAmount !== (gameState.tripsBet || 0)) {
      this.#placeTripsBet(newAmount);
    }
  }

  /**
   * Handle play bet button clicks.
   * @param {number} delta - Multiplier change (-1 or +1).
   */
  handlePlayBet(delta) {
    const gameState = state.get();
    if (!['ante', 'preflop'].includes(gameState.round) || gameState.anteBet === 0) return;

    const maximumMultiplier = gameState.preflopRaiseMode === 'THREE_ONLY' ? 3 : 4;
    const nextMultiplier = Math.max(3, Math.min(maximumMultiplier, (gameState.selectedPlayMultiplier || 3) + delta));
    state.set({ selectedPlayMultiplier: nextMultiplier });
  }

  /**
   * Handle manual bet amount entry.
   * @param {'ante'|'trips'|'play'} betType - Bet input to commit.
   * @param {string} rawValue - Raw input string.
   */
  handleManualBetEntry(betType, rawValue) {
    const gameState = state.get();
    const parsedAmount = Number.parseInt(rawValue, 10);

    if (Number.isNaN(parsedAmount)) {
      this.#updateBetDisplays();
      return;
    }

    if (betType === 'ante' && gameState.round === 'ante') {
      const maxAnte = this.#getMaxAnte(gameState);
      const nextAnte = this.#normalizeChipAmount(parsedAmount, maxAnte);
      if (nextAnte !== gameState.anteBet) {
        this.#placeAnteBet(nextAnte);
      } else {
        this.#updateBetDisplays();
      }
      return;
    }

    if (betType === 'trips' && gameState.round === 'ante') {
      const maxTrips = this.#getMaxTrips(gameState);
      const nextTrips = this.#normalizeChipAmount(parsedAmount, maxTrips);
      if (nextTrips !== (gameState.tripsBet || 0)) {
        this.#placeTripsBet(nextTrips);
      } else {
        this.#updateBetDisplays();
      }
      return;
    }

    if (betType === 'play' && ['ante', 'preflop'].includes(gameState.round) && (gameState.anteBet || 0) > 0) {
      const nextMultiplier = this.#resolvePlayMultiplierFromAmount(parsedAmount, gameState.anteBet || 0);
      state.set({ selectedPlayMultiplier: nextMultiplier });
      return;
    }

    this.#updateBetDisplays();
  }

  /**
   * Handle the deal button click.
   */
  handleDeal() {
    const gameState = state.get();
    if (gameState.round === 'ante' && gameState.anteBet > 0) {
      bus.emit(EVENTS.USER_ACTION, {
        action: 'deal',
        playerId: 0,
      });
    }
  }

  /**
   * Handle post-flop actions (check, fold, call).
   */
  handlePostFlopAction(action, amount = 0) {
    if (this.#shouldWarnBeforeAction(action)) {
      this.#showHandWarning(action, () => this.#emitUserAction(action, amount));
      return;
    }

    this.#emitUserAction(action, amount);
  }

  /** Emit a confirmed street action to the game engine. */
  #emitUserAction(action, amount = 0) {
    bus.emit(EVENTS.USER_ACTION, {
      action,
      amount,
      playerId: 0,
    });
  }

  /**
   * Handle the street bet action based on the current round.
   */
  handleBetAction() {
    const gameState = state.get();

    if (!['preflop', 'flop', 'river'].includes(gameState.round)) return;

    const amount = gameState.round === 'preflop'
      ? gameState.anteBet * (
          gameState.preflopRaiseMode === 'THREE_ONLY'
            ? 3
            : gameState.selectedPlayMultiplier || 3
        )
      : gameState.round === 'flop'
        ? gameState.anteBet * 2
        : gameState.anteBet;

    const availableForPlay = this.#getAvailableForPlay(gameState);
    if (amount > availableForPlay) {
      this.#setResultStatus(`Not enough cash for this raise. It takes $${amount.toLocaleString()}, you have $${availableForPlay.toLocaleString()} left.`, true);
      return;
    }

    bus.emit(EVENTS.USER_ACTION, {
      action: 'bet',
      amount,
      playerId: 0,
    });
  }

  /**
   * Place an ante bet.
   */
  #placeAnteBet(amount) {
    bus.emit(EVENTS.BET_PLACED, {
      type: 'ante',
      amount,
      playerId: 0,
    });
  }

  /**
   * Place or update the trips side bet.
   */
  #placeTripsBet(amount) {
    bus.emit(EVENTS.BET_PLACED, {
      type: 'trips',
      amount,
      playerId: 0,
    });
  }

  /** Say what to do next; the payout details of the last hand go away. */
  #setResultStatus(message, isError = false) {
    const display = document.getElementById('result-display');
    display.classList.add('center-message--status');
    display.classList.remove('center-message--outcome');
    display.classList.toggle('center-message--error', isError);
    document.querySelector('.table-stage').classList.remove('table-stage--showdown');
    document.getElementById('hand-name').textContent = message;
    for (const id of ['net-profit', 'player-hand-summary', 'dealer-hand-summary']) document.getElementById(id).textContent = '';
    document.getElementById('net-profit').className = '';
    this.#renderPayoutBreakdown([]);
  }

  /**
   * Bind enter/blur handlers to a manual bet input.
   */
  #bindBetAmountInput(inputId, betType) {
    const input = document.getElementById(inputId);
    if (!input) return;

    input.addEventListener('blur', (event) => {
      this.handleManualBetEntry(betType, event.target.value);
    });

    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        event.target.blur();
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        this.#updateBetDisplays();
        event.target.blur();
      }
    });
  }

  /**
   * Snap a typed chip amount to the nearest valid $5 increment.
   */
  #normalizeChipAmount(amount, maxAmount) {
    if (amount <= 0 || maxAmount <= 0) return 0;

    const clamped = Math.min(amount, maxAmount);
    const rounded = Math.round(clamped / 5) * 5;
    return Math.max(5, Math.min(rounded, maxAmount));
  }

  /**
   * Resolve a typed play amount to the nearest legal preflop multiplier.
   */
  #resolvePlayMultiplierFromAmount(amount, anteBet) {
    if (state.get('preflopRaiseMode') === 'THREE_ONLY') {
      return 3;
    }

    const threeX = anteBet * 3;
    const fourX = anteBet * 4;
    return Math.abs(amount - threeX) <= Math.abs(amount - fourX) ? 3 : 4;
  }

  /**
   * Persist the custom dealer upcard rule and refresh the current hand display.
   */
  #handleDealerUpcardToggle(enabled) {
    state.set({ showDealerUpcard: enabled });
  }

  /** Switch the rules between hands; the opening bets follow. */
  #handleOfficialRulesToggle(enabled) {
    const before = state.get();
    state.set({ tableRulePreset: enabled ? 'official' : 'legacy' });
    if (before.round !== 'ante') return;
    const ante = Math.min(before.anteBet || 0, this.#getMaxAnte(state.get()));
    state.set({ anteBet: ante, blindBet: enabled ? ante : 0 });
    this.#placeAnteBet(ante);
  }

  /**
   * Keep the dealer upcard toggle in sync with state.
   */
  #syncDealerUpcardToggle() {
    const toggle = document.getElementById('toggle-show-dealer-upcard');
    if (toggle) {
      toggle.checked = Boolean(state.get('showDealerUpcard'));
    }
  }

  /**
   * Keep the official-rules toggle in sync with state.
   */
  #syncOfficialRulesToggle() {
    const toggle = document.getElementById('toggle-official-rules');
    if (toggle) {
      toggle.checked = this.#usesOfficialRules();
    }
  }

  /**
   * Update rules-sensitive copy and visibility on the table.
   */
  #syncRulesPresentation() {
    const boardBanner = document.getElementById('board-banner');
    const usesOfficialRules = this.#usesOfficialRules();

    if (boardBanner) {
      boardBanner.textContent = usesOfficialRules
        ? 'Blind pays when you win with a straight or better'
        : 'House rules: no blind bet, the ante comes back if the dealer has less than a pair';
    }
  }

  #renderBankrollDisplay(amount) {
    const bankrollEl = document.getElementById('bankroll-display');
    if (!bankrollEl) return;

    const safeAmount = Math.max(0, Number(amount) || 0);
    bankrollEl.dataset.bankrollLabel = `$${safeAmount.toLocaleString()}`;
    bankrollEl.textContent = `$${safeAmount.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  }

  /**
   * Render the round-end payout lines in settlement order.
   * Trips is intentionally shown last so the main hand resolves first.
   * @param {Array<Object>} breakdown - Ordered payout rows from the engine.
   */
  #renderPayoutBreakdown(breakdown = []) {
    const container = document.getElementById('payout-breakdown');
    if (!container) return;

    if (!breakdown.length) {
      container.innerHTML = '';
      return;
    }

    container.innerHTML = breakdown.map((entry) => {
      const amountText = entry.profit === 0
        ? 'Push'
        : `${entry.profit > 0 ? '+' : '-'}$${Math.abs(entry.profit).toLocaleString()}`;
      const amountClass = entry.profit > 0 ? 'is-win' : entry.profit < 0 ? 'is-loss' : 'is-push';

      return `
        <div class="payout-breakdown__row">
          <span class="payout-breakdown__label">${entry.label}</span>
          <span class="payout-breakdown__amount ${amountClass}">${amountText}</span>
          <span class="payout-breakdown__meta">${entry.multiplierLabel}</span>
        </div>
      `;
    }).join('');
  }

  /**
   * Whether the table is currently using the official UTH preset.
   * @param {Object} [gameState=state.get()] - Optional state snapshot.
   * @returns {boolean}
   */
  #usesOfficialRules(gameState = state.get()) {
    return (gameState.tableRulePreset || 'official') !== 'legacy';
  }

  /**
   * Max legal ante for the current preset, accounting for Trips and mirrored Blind in official mode.
   * @param {Object} gameState - State snapshot.
   * @returns {number}
   */
  #getMaxAnte(gameState) {
    const bankrollAfterTrips = Math.max(0, (gameState.bankroll || 0) - (gameState.tripsBet || 0));
    const divisor = this.#usesOfficialRules(gameState) ? 2 : 1;
    return Math.floor(bankrollAfterTrips / divisor / 5) * 5;
  }

  /**
   * Max legal Trips amount after reserving the current opening bet structure.
   * @param {Object} gameState - State snapshot.
   * @returns {number}
   */
  #getMaxTrips(gameState) {
    const openingCost = this.#usesOfficialRules(gameState)
      ? (gameState.anteBet || 0) * 2
      : (gameState.anteBet || 0);
    return Math.max(0, (gameState.bankroll || 0) - openingCost);
  }

  /**
   * Cash not already committed to Ante, Blind, Trips, or an earlier Play bet.
   * @param {Object} gameState - State snapshot.
   * @returns {number}
   */
  #getAvailableForPlay(gameState) {
    return Math.max(
      0,
      (gameState.bankroll || 0)
        - (gameState.anteBet || 0)
        - (gameState.blindBet || 0)
        - (gameState.tripsBet || 0)
        - (gameState.playBet || 0)
    );
  }

  #getOpeningStatusMessage(hasRepeatBet) {
    if ((state.get('bankroll') || 0) < 10) return 'You are out of money. Add cash to play on.';
    return hasRepeatBet ? 'Change your bets or deal.' : 'Place an ante to start.';
  }

  // ==========================================================================
  // Modal Methods
  // ==========================================================================

  /** Show a dialog by name. */
  showModal(type, data = {}) {
    if (type !== 'game-over') {
      console.warn(`[UIController] Unknown modal type: ${type}`);
      return;
    }
    this.#openDialog('modal--game-over', this.#createGameOverModal(data));
  }

  /** Close the open dialog. */
  hideModal() {
    document.querySelectorAll('.modal').forEach((modal) => modal.close());
  }

  #createGameOverModal(data) {
    return `
      <div class="tool-fields">
        <h2>Round complete</h2>
        <p>${data.hand || '-'}: ${data.netProfit >= 0 ? '+' : '-'}$${Math.abs(data.netProfit).toLocaleString()}</p>
        <button type="button" class="primary" data-close>Go on</button>
      </div>
    `;
  }

  // ==========================================================================
  // Theme Methods
  // ==========================================================================

  /**
   * Load a theme by name.
   */
  #loadTheme(themeName) {
    const themeKey = THEMES[themeName] || THEMES.CLASSIC;
    this.#currentTheme = themeKey;

    document.body.className = `theme-${themeKey.toLowerCase()}`;

    // Update CSS variables from THEME_COLORS
    const colors = THEME_COLORS[themeKey] || THEME_COLORS.classic;
    const root = document.documentElement;
    Object.entries(colors).forEach(([key, value]) => {
      root.style.setProperty(`--${key}`, value);
    });
  }

  /**
   * Get the current theme name.
   */
  getTheme() {
    return this.#currentTheme;
  }

  // ==========================================================================
  // Utility Methods
  // ==========================================================================

  /**
   * Get a DOM element by ID from our registry or document.
   */
  #getElement(id) {
    if (this.#elements.has(id)) {
      return this.#elements.get(id);
    }

    const el = document.getElementById(id);
    if (el) {
      this.#elements.set(id, el);
    }
    return el;
  }

  /**
   * Clear the element cache.
   */
  clearCache() {
    this.#elements.clear();
  }

  /**
   * Render player hands on the table.
   */
  renderPlayerHands(playerHands, communityCards) {
    playerHands.forEach(({ playerIndex, hand }) => {
      const cardsEl = this.#getElement(`player-cards-${playerIndex}`);
      if (cardsEl && hand) {
        cardsEl.innerHTML = hand.map((card, cardIdx) =>
          this.#createCardHTML(card, cardIdx === 1)
        ).join('');
      }
    });

    // Also render community cards if provided
    if (communityCards && communityCards.length > 0) {
      this.renderCommunityCards(communityCards);
    }
  }

  /**
   * Render community cards on the table.
   * This method is called incrementally - first with flop (3), then turn (1), then river (1).
   * It must preserve previously rendered cards and only update/add new ones.
   */
  renderCommunityCards(communityCards) {
    const communityEl = this.#getElement('community-cards');
    if (!communityEl || !communityCards || communityCards.length === 0) return;
    this.#latestCommunityCards = [...communityCards];

    // Ensure we have exactly 5 slots for the full board
    let slots = communityEl.querySelectorAll('.card-slot');

    if (slots.length === 0) {
      communityEl.innerHTML = Array(5).fill('<div class="card-slot"></div>').join('');
      slots = communityEl.querySelectorAll('.card-slot');
    }

    // Render each card into its slot - preserve previously rendered cards
    communityCards.forEach((card, index) => {
      if (slots[index]) {
        const existingCard = slots[index].querySelector('.card');
        // Only update if this is a new card or the slot is empty
        if (!existingCard || index >= this.#_prevCommunityCount) {
          slots[index].innerHTML = this.#createCardWrapperHTML(card, false, this.#shouldDimCommunityCard(card));
        }
      }
    });

    // Store current count so we know which cards are "new" next time
    this.#_prevCommunityCount = communityCards.length;
    this.#updateCurrentHandIndicator();
  }

  /** Keep the player's current best made hand visible throughout the round. */
  #updateCurrentHandIndicator() {
    const indicator = document.getElementById('current-hand');
    if (!indicator) {
      return;
    }

    const cards = [...this.#latestPlayerCards, ...this.#latestCommunityCards];
    indicator.textContent = cards.length < 2
      ? 'Your hand'
      : `Your hand: ${this.#getCurrentHandName(cards).toLowerCase()}`;
  }

  /** Evaluate complete boards normally and partial boards by their made ranks. */
  #getCurrentHandName(cards) {
    return this.#getCurrentHandSummary(cards).name;
  }

  /** Return the made-hand name and rank for a partial or complete board. */
  #getCurrentHandSummary(cards) {
    if (cards.length >= 5) {
      const evaluatedHand = HandEvaluator.evaluate(cards);
      return {
        name: evaluatedHand?.name || 'High Card',
        rank: evaluatedHand?.rank ?? HAND_WARNING_RANKS.HIGH_CARD,
      };
    }

    const rankCounts = new Map();
    cards.forEach((card) => rankCounts.set(card.rank, (rankCounts.get(card.rank) || 0) + 1));
    const counts = [...rankCounts.values()].sort((left, right) => right - left);

    if (counts[0] === 4) {
      return { name: 'Four of a Kind', rank: HAND_WARNING_RANKS.FOUR_OF_A_KIND };
    }
    if (counts[0] === 3) {
      return { name: 'Three of a Kind', rank: HAND_WARNING_RANKS.THREE_OF_A_KIND };
    }
    if (counts[0] === 2 && counts[1] === 2) {
      return { name: 'Two Pair', rank: HAND_WARNING_RANKS.TWO_PAIR };
    }
    if (counts[0] === 2) {
      return { name: 'One Pair', rank: HAND_WARNING_RANKS.ONE_PAIR };
    }
    return { name: 'High Card', rank: HAND_WARNING_RANKS.HIGH_CARD };
  }

  /** Whether a risky check or fold meets the configured made-hand threshold. */
  #shouldWarnBeforeAction(action) {
    const settings = state.get();
    const actionEnabled = action === 'check' ? settings.warnOnCheck : action === 'fold' ? settings.warnOnFold : false;
    if (!settings.handWarningEnabled || !actionEnabled) {
      return false;
    }

    const cards = [...this.#latestPlayerCards, ...this.#latestCommunityCards];
    if (cards.length < 2) {
      return false;
    }

    const threshold = HAND_WARNING_RANKS[settings.handWarningThreshold] ?? HAND_WARNING_RANKS.ONE_PAIR;
    return this.#getCurrentHandSummary(cards).rank >= threshold;
  }

  /** Ask before a check or fold that gives up a made hand. */
  #showHandWarning(action, onConfirm) {
    const hand = this.#getCurrentHandSummary([...this.#latestPlayerCards, ...this.#latestCommunityCards]);
    const dialog = this.#openDialog('hand-warning-modal', `
      <div class="tool-fields">
        <h2>${action === 'fold' ? 'Fold' : 'Check'} with ${hand.name.toLowerCase()}?</h2>
        <p>You already hold ${hand.name.toLowerCase()}. ${action === 'fold' ? 'Folding gives up the ante and the blind.' : 'Checking means a smaller raise later.'}</p>
        <div class="tool-row dialog-foot">
          <button type="button" data-warning-cancel data-close>Think again</button>
          <button type="button" class="primary" data-warning-confirm>Yes, ${action}</button>
        </div>
      </div>
    `);
    dialog.querySelector('[data-warning-confirm]').addEventListener('click', () => {
      dialog.close();
      onConfirm();
    });
  }

  /** Open the hand-protection settings panel. */
  #openSettingsModal() {
    const settings = state.get();
    const options = (entries, selected, suffix = '') => entries.map(([value, label]) => `<option value="${value}" ${selected === value ? 'selected' : ''}>${label}${suffix}</option>`).join('');
    const toggle = (name, label, on) => `<label class="tool-switch"><span>${label}</span><input type="checkbox" name="${name}" ${on ? 'checked' : ''}></label>`;
    const modal = this.#openDialog('settings-modal', `
      <form class="tool-fields" id="hand-warning-settings-form">
        <h2>Settings</h2>
        <h3>Dealer</h3>
        ${toggle('dealerQualificationEnabled', 'The dealer needs a minimum hand', settings.dealerQualificationEnabled !== false)}
        <div class="tool-grid">
          <label class="tool-field"><span>Minimum hand</span><select name="dealerQualificationMinimum">${options(DEALER_QUALIFICATION_OPTIONS, settings.dealerQualificationMinimum)}</select></label>
          <label class="tool-field"><span>If the dealer misses it</span><select name="dealerDisqualifiedAnteMode">${options([['PUSH', 'Return bets'], ['PAY_ON_PLAYER_WIN', 'Pay the ante']], settings.dealerDisqualifiedAnteMode === 'PAY_ON_PLAYER_WIN' ? 'PAY_ON_PLAYER_WIN' : 'PUSH')}</select></label>
        </div>
        <p class="tool-hint">Paying a winning ante means 1 to 1 when you beat the dealer; blind and play still come back. Trips always pays by your own hand.</p>
        <h3>Raise before the flop</h3>
        <label class="tool-field"><span>Size</span><select name="preflopRaiseMode">${options([['THREE_ONLY', '3 times the ante'], ['THREE_OR_FOUR', '3 or 4 times the ante']], settings.preflopRaiseMode === 'THREE_ONLY' ? 'THREE_ONLY' : 'THREE_OR_FOUR')}</select></label>
        <h3>Warnings</h3>
        ${toggle('enabled', 'Ask before I give up a good hand', settings.handWarningEnabled)}
        <label class="tool-field"><span>A good hand is</span><select name="threshold">${options(HAND_WARNING_OPTIONS, settings.handWarningThreshold, ' or better')}</select></label>
        ${toggle('warnOnCheck', 'Ask before checking', settings.warnOnCheck)}
        ${toggle('warnOnFold', 'Ask before folding', settings.warnOnFold)}
        <p class="tool-hint">Only finished hands count, not a chance of a straight or flush.</p>
        <h3>Testing</h3>
        ${toggle('debugRevealDealerCards', "Show the dealer's cards", settings.debugRevealDealerCards)}
        <div class="tool-row dialog-foot">
          <button type="button" data-settings-cancel data-close>Cancel</button>
          <button type="submit" class="primary">Save settings</button>
        </div>
      </form>
    `);

    modal.querySelector('form').addEventListener('submit', (event) => {
      event.preventDefault();
      const formData = new FormData(event.currentTarget);
      state.set({
        handWarningEnabled: formData.has('enabled'),
        handWarningThreshold: formData.get('threshold'),
        warnOnCheck: formData.has('warnOnCheck'),
        warnOnFold: formData.has('warnOnFold'),
        debugRevealDealerCards: formData.has('debugRevealDealerCards'),
        dealerQualificationEnabled: formData.has('dealerQualificationEnabled'),
        dealerQualificationMinimum: formData.get('dealerQualificationMinimum'),
        dealerDisqualifiedAnteMode: formData.get('dealerDisqualifiedAnteMode'),
        preflopRaiseMode: formData.get('preflopRaiseMode'),
        selectedPlayMultiplier: formData.get('preflopRaiseMode') === 'THREE_ONLY'
          ? 3
          : state.get('selectedPlayMultiplier'),
      });
      modal.close();
    });
  }

  /**
   * Create HTML wrapper for a card.
   */
  #createCardWrapperHTML(card, faceDown = false, dimmed = false) {
    const suitSymbol = { hearts: '&hearts;', diamonds: '&diams;', clubs: '&clubs;', spades: '&spades;' };
    const rankSymbol = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
    const suitClass = card.suit ? `card__suit--${card.suit}` : '';
    const rank = rankSymbol[card.rank] ?? card.rank;
    const suit = suitSymbol[card.suit] || '';

    return `
      <div class="card ${this.#isNewCard(card, !faceDown) ? 'card--new' : ''} ${faceDown ? 'card--face-down' : 'card--face-up'} card--${card.suit} ${dimmed ? 'card--dimmed' : ''}" data-card-id="${card.id}">
        <div class="card__front">
          <div class="card__corner">
            <span class="card__rank">${rank}</span>
            <span class="card__suit ${suitClass}">${suit}</span>
          </div>
          <div class="card__pip ${suitClass}">${suit}</div>
          <div class="card__corner card__corner--bottom">
            <span class="card__rank">${rank}</span>
            <span class="card__suit ${suitClass}">${suit}</span>
          </div>
        </div>
        <div class="card__back"></div>
      </div>
    `;
  }

  #setActionButtonContent(button, icon, label, subtitle = '') {
    button.innerHTML = `<i class="bi bi-${icon}" aria-hidden="true"></i>${label}${subtitle ? `<span class="action-btn__amount">${subtitle}</span>` : ''}`;
  }

  /**
   * Handle individual card dealt event.
   */
  #handleCardDealt(data) {
    const { card, index } = data;
    if (!card || index === undefined) return;

    console.log(`[UIController] Card dealt: ${card.getShortNotation()} (index: ${index})`);
  }

  /**
   * Reset UI for next round.
   */
  resetForNextRound() {
    const communityEl = this.#getElement('community-cards');
    if (communityEl) {
      const slots = communityEl.querySelectorAll('.card-slot');
      slots.forEach(slot => slot.innerHTML = '');
    }

    // Clear player cards
    const playerCardsEl = this.#getElement('player-cards');
    if (playerCardsEl) playerCardsEl.innerHTML = '';
    this.#latestPlayerCards = [];
    this.#latestCommunityCards = [];
    this.#updateCurrentHandIndicator();

    // Reset dealer hand
    const dealerArea = this.#getElement('dealer-area');
    if (dealerArea) {
      dealerArea.innerHTML = `
        <div class="dealer-cards" id="dealer-cards">
          <div class="card card--face-down"></div>
          <div class="card card--face-down"></div>
        </div>
      `;
    }

    this.#shownCards.clear();
    // Reset community card counter for incremental rendering
    this.#_prevCommunityCount = 0;
    this.#playerBestCardIds.clear();
    this.#dealerBestCardIds.clear();

    console.log('[UIController] Reset for next round.');
  }

  /**
   * Re-render visible cards once best-five data becomes available.
   */
  #refreshShowdownHighlights() {
    if (this.#latestPlayerCards.length > 0) {
      this.renderCards(this.#latestPlayerCards, this.#latestCommunityCards);
    } else if (this.#latestCommunityCards.length > 0) {
      this.renderCommunityCards(this.#latestCommunityCards);
    }

    if (this.#latestDealerCards.length > 0) {
      this.renderDealerHand(this.#latestDealerCards, { revealAll: state.get('round') === 'showdown' });
    }
  }

  /**
   * Whether a player hole card is outside the best five.
   */
  #shouldDimPlayerCard(card) {
    return state.get('round') === 'showdown'
      && this.#playerBestCardIds.size > 0
      && !this.#playerBestCardIds.has(card.id);
  }

  /**
   * Whether a dealer hole card is outside the best five.
   */
  #shouldDimDealerCard(card) {
    return state.get('round') === 'showdown'
      && this.#dealerBestCardIds.size > 0
      && !this.#dealerBestCardIds.has(card.id);
  }

  /**
   * Dim board cards only when neither evaluated hand uses them.
   */
  #shouldDimCommunityCard(card) {
    return state.get('round') === 'showdown'
      && (this.#playerBestCardIds.size > 0 || this.#dealerBestCardIds.size > 0)
      && !this.#playerBestCardIds.has(card.id)
      && !this.#dealerBestCardIds.has(card.id);
  }
}
