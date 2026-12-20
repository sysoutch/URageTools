import {
    CAN_REACH_OLLAMA,
    CUSTOM_MODEL_VALUE,
    DEFAULT_AI_MODEL,
    DEFAULT_WORD_MODEL,
    OLLAMA_TAGS_PATH
} from '../shared.js';

export function installGameManagerModelUIMethods(GameManager) {
    class ModelUIMethods {
        getFallbackModelNames() {
            return [...new Set([
                DEFAULT_AI_MODEL,
                DEFAULT_WORD_MODEL,
                'llama3.2:3b',
                'mistral'
            ])];
        }

        getAvailableModelNames() {
            return Array.isArray(this.availableModelNames) && this.availableModelNames.length > 0
                ? this.availableModelNames
                : this.getFallbackModelNames();
        }

        toggleCustomModelInput(selectId, inputId) {
            const modelSelect = document.getElementById(selectId);
            const customModelInput = document.getElementById(inputId);
            this.toggleCustomModelElements(modelSelect, customModelInput);
        }

        toggleCustomModelElements(modelSelect, customModelInput) {
            if (!modelSelect || !customModelInput) return;
            customModelInput.hidden = modelSelect.value !== CUSTOM_MODEL_VALUE;
        }

        getSelectedModel(selectId, inputId, defaultModel) {
            const modelSelect = document.getElementById(selectId);
            const customModelInput = document.getElementById(inputId);
            return this.getSelectedModelFromElements(modelSelect, customModelInput, defaultModel);
        }

        getSelectedModelFromElements(modelSelect, customModelInput, defaultModel) {
            if (!modelSelect) {
                return defaultModel;
            }
            if (modelSelect.value === CUSTOM_MODEL_VALUE) {
                return customModelInput && customModelInput.value.trim() ? customModelInput.value.trim() : defaultModel;
            }
            return modelSelect.value || defaultModel;
        }

        configureModelSelect(selectElement, customInputElement, previousModel, defaultModel) {
            if (!selectElement) return;

            const availableModels = this.getAvailableModelNames();
            selectElement.innerHTML = '';
            availableModels.forEach(name => {
                const option = document.createElement('option');
                option.value = name;
                option.textContent = name;
                selectElement.appendChild(option);
            });

            const customOption = document.createElement('option');
            customOption.value = CUSTOM_MODEL_VALUE;
            customOption.textContent = 'Another model';
            selectElement.appendChild(customOption);

            if (availableModels.includes(previousModel)) {
                selectElement.value = previousModel;
            } else if (availableModels.includes(defaultModel)) {
                selectElement.value = defaultModel;
            } else {
                selectElement.value = availableModels[0];
            }

            if (!availableModels.includes(previousModel) && previousModel !== defaultModel) {
                selectElement.value = CUSTOM_MODEL_VALUE;
                if (customInputElement) {
                    customInputElement.value = previousModel;
                }
            }

            this.toggleCustomModelElements(selectElement, customInputElement);
        }

        getSelectedAIModels(aiCount = this.getSelectedAIPlayerCount()) {
            const selectedModels = [];
            for (let index = 0; index < aiCount; index++) {
                selectedModels.push(this.getSelectedModel(
                    `ai-model-${index}`,
                    `custom-ai-model-${index}`,
                    DEFAULT_AI_MODEL
                ));
            }
            return selectedModels;
        }

        buildAIPlayerNames(models) {
            const counts = new Map();
            return models.map(model => {
                const baseName = String(model || DEFAULT_AI_MODEL).trim() || DEFAULT_AI_MODEL;
                const seen = (counts.get(baseName) || 0) + 1;
                counts.set(baseName, seen);
                return seen === 1 ? baseName : `${baseName} ${seen}`;
            });
        }

        renderAIModelControls(previousModels = null) {
            const aiCount = this.getSelectedAIPlayerCount();
            const container = document.getElementById('ai-model-list');
            if (!container) return;

            const modelsToKeep = Array.isArray(previousModels) ? previousModels : this.getSelectedAIModels();
            container.innerHTML = '';

            for (let index = 0; index < aiCount; index++) {
                const entry = document.createElement('div');
                entry.className = 'tool-field';

                const heading = document.createElement('label');
                heading.htmlFor = `ai-model-${index}`;
                heading.textContent = `AI ${index + 1}`;

                const select = document.createElement('select');
                select.id = `ai-model-${index}`;

                const customInput = document.createElement('input');
                customInput.type = 'text';
                customInput.id = `custom-ai-model-${index}`;
                customInput.hidden = true;
                customInput.placeholder = 'Model name';
                customInput.setAttribute('aria-label', `Model name of AI ${index + 1}`);

                this.configureModelSelect(
                    select,
                    customInput,
                    modelsToKeep[index] || this.getAvailableModelNames()[0],
                    DEFAULT_AI_MODEL
                );

                select.onchange = () => this.toggleCustomModelInput(select.id, customInput.id);

                entry.append(heading, select, customInput);
                container.appendChild(entry);
            }
        }

        async loadAvailableModels() {
            const wordModelSelect = document.getElementById('word-model');
            const wordCustomInput = document.getElementById('custom-word-model');
            const previousWordModel = this.getSelectedModel('word-model', 'custom-word-model', DEFAULT_WORD_MODEL);
            const previousAIModels = this.getSelectedAIModels();

            this.setOllamaStatus('', 'Looking for Ollama...');
            try {
                if (!CAN_REACH_OLLAMA) throw new Error('Ollama can only be used in the local app.');
                const response = await fetch(OLLAMA_TAGS_PATH, { signal: AbortSignal.timeout(4000) });
                if (!response.ok) throw new Error(`Ollama answered ${response.status}.`);
                const models = ((await response.json()).models || []).map(model => model?.name).filter(Boolean);
                if (models.length === 0) throw new Error('Ollama has no models yet.');

                this.ollamaReady = true;
                this.availableModelNames = [...new Set(models)];
                this.setOllamaStatus('success', `Ollama is ready with ${models.length} ${models.length === 1 ? 'model' : 'models'}.`);
            } catch (error) {
                this.ollamaReady = false;
                const reason = /^Ollama/.test(error.message) ? error.message : 'Ollama is not running.';
                this.setOllamaStatus('', `${reason} Built-in words and computer players still work.`);
            }
            const pick = model => this.ollamaReady && !this.availableModelNames.includes(model) && this.getFallbackModelNames().includes(model)
                ? this.availableModelNames[0]
                : model;
            this.configureModelSelect(wordModelSelect, wordCustomInput, pick(previousWordModel), DEFAULT_WORD_MODEL);
            this.renderAIModelControls(previousAIModels.map(pick));
            const backend = document.getElementById('ai-backend');
            if (!this.backendChosen) backend.value = this.ollamaReady ? 'llm' : 'computer';
            this.updateAIOptionsVisibility();
        }

        setOllamaStatus(tone, text) {
            const element = document.getElementById('ollama-status');
            element.dataset.tone = tone;
            element.textContent = text;
        }
    }

    Object.getOwnPropertyNames(ModelUIMethods.prototype).forEach(name => {
        if (name === 'constructor') return;
        GameManager.prototype[name] = ModelUIMethods.prototype[name];
    });
}
