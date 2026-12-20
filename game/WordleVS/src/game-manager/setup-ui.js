import { clampWordLength } from '../shared.js';

export function installGameManagerSetupMethods(GameManager) {
    class SetupUIMethods {
        getSetupStepKeys() {
            const steps = ['basics', 'engine'];
            if (this.getSelectedAIPlayerCount() > 0) {
                steps.push('ai');
            }
            steps.push('sources');
            return steps;
        }

        getSelectedModeLabel() {
            const input = document.getElementById('game-mode');
            if (!input) return 'Standard';
            return input.options[input.selectedIndex]?.text || 'Standard';
        }

        getSelectedAITacticLabel() {
            const input = document.getElementById('ai-tactic');
            if (!input) return 'Balanced';
            return input.options[input.selectedIndex]?.text || 'Balanced';
        }

        getSelectedTeamModeLabel() {
            return this.isTeamModeEnabled() ? 'two teams' : '';
        }

        getSetupSourceSummary() {
            const memory = this.isLLMMemoryEnabled() ? ', with memory' : '';
            if (this.isUploadedWordsEnabled()) return `Own word list${memory}`;
            if (this.ollamaReady === false) return 'Built-in words';
            return `${this.getSelectedModel('word-model', 'custom-word-model', 'Ollama')}${memory}`;
        }

        updateSetupSidebarSummary() {
            const humanCount = this.getSelectedHumanPlayerCount();
            const aiCount = this.getSelectedAIPlayerCount();
            const language = this.getSelectedLanguage() || 'English';
            const wordLength = clampWordLength(document.getElementById('word-length').value);
            const people = humanCount === 1 ? '1 person' : `${humanCount} people`;
            const ais = `${aiCount} AI${aiCount === 1 ? '' : 's'}`;
            const rosterText = [humanCount && people, aiCount && ais].filter(Boolean).join(', ') || 'Nobody yet';
            const modeText = [this.getSelectedModeLabel(), this.getSelectedTeamModeLabel()].filter(Boolean).join(', ');
            const formatText = `${language}, ${wordLength} letters`;
            const aiText = aiCount <= 0 ? 'None' : `${this.getSelectedAIBackend() === 'llm' ? 'Ollama' : 'Computer'}, ${this.getSelectedAITacticLabel().split(',')[0].toLowerCase()}`;
            const sourceText = this.getSetupSourceSummary();

            const setText = (id, value) => {
                const element = document.getElementById(id);
                if (element) {
                    element.textContent = value;
                }
            };

            setText('setup-summary-roster', rosterText);
            setText('setup-summary-mode', modeText);
            setText('setup-summary-format', formatText);
            setText('setup-summary-ai', aiText);
            setText('setup-summary-source', sourceText);
        }

        setSetupWizardStep(stepKey) {
            const visibleSteps = this.getSetupStepKeys();
            this.currentSetupStepKey = visibleSteps.includes(stepKey) ? stepKey : visibleSteps[0];
            this.updateSetupWizard();
        }

        stepSetupWizard(direction) {
            const visibleSteps = this.getSetupStepKeys();
            const currentIndex = Math.max(0, visibleSteps.indexOf(this.currentSetupStepKey));
            const nextIndex = Math.max(0, Math.min(visibleSteps.length - 1, currentIndex + direction));
            this.currentSetupStepKey = visibleSteps[nextIndex];
            this.updateSetupWizard();
        }

        setSetupSourcePanel(panelKey) {
            const nextPanel = ['upload', 'memory', 'builder'].includes(panelKey) ? panelKey : 'upload';
            this.currentSetupSourcePanel = nextPanel;
            document.querySelectorAll('.setup-source-tab').forEach(button => {
                button.setAttribute('aria-selected', String(button.dataset.sourcePanel === nextPanel));
            });
            document.querySelectorAll('.setup-source-panel').forEach(panel => {
                panel.hidden = panel.id !== `setup-source-${nextPanel}`;
            });
        }

        updateSetupWizard() {
            const visibleSteps = this.getSetupStepKeys();
            if (!visibleSteps.includes(this.currentSetupStepKey)) {
                this.currentSetupStepKey = visibleSteps[0];
            }

            const stepIndex = visibleSteps.indexOf(this.currentSetupStepKey);
            document.querySelectorAll('.setup-step').forEach(panel => {
                const isActive = panel.dataset.stepKey === this.currentSetupStepKey;
                panel.hidden = !isActive;
            });

            document.querySelectorAll('.setup-wizard-tab').forEach(button => {
                const stepKey = button.dataset.stepKey || '';
                const enabled = visibleSteps.includes(stepKey);
                const isActive = stepKey === this.currentSetupStepKey;
                button.hidden = !enabled;
                button.setAttribute('aria-selected', String(isActive));
            });

            const prevButton = document.getElementById('setup-prev');
            const nextButton = document.getElementById('setup-next');
            if (prevButton) {
                prevButton.disabled = stepIndex <= 0;
            }
            if (nextButton) {
                nextButton.disabled = stepIndex >= visibleSteps.length - 1;
            }

            this.setSetupSourcePanel(this.currentSetupSourcePanel);
            this.updateSetupSidebarSummary();
        }

        updateAIOptionsVisibility() {
            const aiCount = this.getSelectedAIPlayerCount();
            const usesModel = this.getSelectedAIBackend() === 'llm';
            ['ai-model-group', 'ai-decision-group', 'ai-knowledge-group', 'ai-pool-group'].forEach(id => {
                document.getElementById(id).hidden = !usesModel;
            });
            this.renderAIModelControls();
            this.updateSetupWizard();
        }
    }

    Object.getOwnPropertyNames(SetupUIMethods.prototype).forEach(name => {
        if (name === 'constructor') return;
        GameManager.prototype[name] = SetupUIMethods.prototype[name];
    });
}
