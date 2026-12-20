import { SALOONS } from '../config/saloons.js';

function formatCash(amount) {
  return `$${amount.toLocaleString()}`;
}

export class SaloonMenu {
  #container;
  #onSelect;
  #onAddCash;
  #dialog = null;

  constructor({ container, onSelect, onAddCash }) {
    this.#container = container;
    this.#onSelect = onSelect;
    this.#onAddCash = onAddCash;
  }

  get isOpen() { return Boolean(this.#dialog); }

  open({ bankroll, selectedSaloonId, canLeave = false }) {
    if (!this.#container) return;

    this.close();
    const dialog = document.createElement('dialog');
    dialog.className = 'saloon-menu';
    dialog.setAttribute('aria-labelledby', 'saloon-menu-title');
    dialog.innerHTML = `
      <div class="saloon-menu__inner">
        <header class="saloon-menu__header">
          <div>
            <h1 id="saloon-menu-title">Choose your saloon</h1>
            <p>Pick an ante to sit down. Entering is free; richer tables need a bigger bankroll.</p>
          </div>
          <div class="tool-row">
            <strong>${formatCash(bankroll)}</strong>
            <button type="button" data-saloon-cash><i class="bi bi-cash-coin" aria-hidden="true"></i>Add cash</button>
            ${canLeave ? '<button type="button" data-saloon-leave>Back to the table</button>' : ''}
          </div>
        </header>
        <div class="saloon-map">
          ${SALOONS.map((saloon) => this.#renderSaloon(saloon, bankroll, selectedSaloonId)).join('')}
        </div>
      </div>
    `;
    // The first visit needs a table; later Escape leads back to it.
    dialog.addEventListener('cancel', (event) => { if (!canLeave) event.preventDefault(); });
    dialog.addEventListener('close', () => { dialog.remove(); if (this.#dialog === dialog) this.#dialog = null; });
    dialog.querySelector('[data-saloon-cash]').addEventListener('click', () => this.#onAddCash?.());
    dialog.querySelector('[data-saloon-leave]')?.addEventListener('click', () => dialog.close());
    this.#dialog = dialog;
    this.#container.appendChild(dialog);
    this.#bindActions();
    dialog.showModal();
  }

  close() {
    this.#dialog?.close();
    this.#dialog = null;
  }

  #renderSaloon(saloon, bankroll, selectedSaloonId) {
    const isLocked = bankroll < saloon.minimumBankroll;
    const isSelected = saloon.id === selectedSaloonId;
    return `
      <article class="saloon-stop saloon-stop--${saloon.accent} ${isLocked ? 'saloon-stop--locked' : ''} ${isSelected ? 'saloon-stop--selected' : ''}">
        <div class="saloon-stop__copy">
          <h2>${saloon.name}</h2>
          <span class="saloon-stop__room">${saloon.room}</span>
          <p>${saloon.description}</p>
        </div>
        ${isLocked
          ? `<p class="saloon-stop__locked"><i class="bi bi-lock-fill" aria-hidden="true"></i>Opens at ${formatCash(saloon.minimumBankroll)}</p>`
          : `<div class="saloon-stop__bets" role="group" aria-label="Ante at ${saloon.name}">
              ${saloon.quickBets.map(amount => `<button type="button" data-saloon-id="${saloon.id}" data-saloon-bet="${amount}" aria-label="Ante ${formatCash(amount)}">${formatCash(amount)}</button>`).join('')}
            </div>`}
      </article>
    `;
  }

  #bindActions() {
    this.#container.querySelectorAll('[data-saloon-id][data-saloon-bet]').forEach(button => {
      button.addEventListener('click', () => {
        const saloon = SALOONS.find(entry => entry.id === button.dataset.saloonId);
        const ante = Number.parseInt(button.dataset.saloonBet, 10);
        if (!saloon || !Number.isFinite(ante)) return;

        this.close();
        this.#onSelect?.({ saloon, ante });
      });
    });
  }
}
