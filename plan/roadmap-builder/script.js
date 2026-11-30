const defaultMilestones = [
            { title: "Project Kickoff", desc: "Aligning stakeholders and defining high-level goals." },
            { title: "UX Research", desc: "User interviews and competitive analysis." },
            { title: "Visual Design", desc: "Design system and high-fidelity mockups." },
            { title: "Alpha Version", desc: "Internal testing of core features." },
            { title: "Beta Launch", desc: "Rolling out to the first 500 early adopters." },
            { title: "Global Scale", desc: "Expanding server infrastructure globally." }
        ];

        function readMilestones() {
            try {
                const saved = JSON.parse(localStorage.getItem('myRoadmap'));
                if (Array.isArray(saved) && saved.every(m => typeof m?.title === 'string' && typeof m.desc === 'string')) {
                    return saved;
                }
            } catch {
                // Keep the editor usable when the stored roadmap cannot be read.
            }
            return defaultMilestones.slice();
        }

        let milestones = readMilestones();
        const container = document.getElementById('roadmap');

        function save() {
            localStorage.setItem('myRoadmap', JSON.stringify(milestones));
        }

        function editableText(tag, value, label, onEdit) {
            const field = document.createElement(tag);
            field.contentEditable = 'plaintext-only';
            field.setAttribute('aria-label', label);
            field.textContent = value;
            field.addEventListener('input', () => onEdit(field.innerText));
            return field;
        }

        function actionButton(text, label, action, disabled = false) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'btn-icon';
            button.title = label;
            button.setAttribute('aria-label', label);
            button.textContent = text;
            button.disabled = disabled;
            button.addEventListener('click', action);
            return button;
        }

        function render() {
            const items = milestones.map((m, i) => {
                const item = document.createElement('div');
                item.className = 'item';
                const dot = document.createElement('div');
                dot.className = 'dot';
                dot.setAttribute('aria-hidden', 'true');
                const card = document.createElement('div');
                card.className = 'card';
                const actions = document.createElement('div');
                actions.className = 'actions';
                actions.append(
                    actionButton('←', 'Move milestone earlier', () => move(i, -1), i === 0),
                    actionButton('→', 'Move milestone later', () => move(i, 1), i === milestones.length - 1),
                    actionButton('🗑', 'Delete milestone', () => remove(i))
                );
                card.append(
                    editableText('h3', m.title, 'Milestone title', value => update(i, 'title', value)),
                    editableText('p', m.desc, 'Milestone description', value => update(i, 'desc', value)),
                    actions
                );
                item.append(dot, card);
                return item;
            });
            container.replaceChildren(...items);
        }

        function update(i, field, val) {
            milestones[i][field] = val;
            save();
        }

        function addItem() {
            milestones.push({ title: "New Milestone", desc: "Briefly describe the objective." });
            save();
            render();
            container.lastElementChild.querySelector('h3').focus();
        }

        function remove(i) {
            milestones.splice(i, 1);
            save();
            render();
        }

        function move(i, dir) {
            let target = i + dir;
            if (target >= 0 && target < milestones.length) {
                [milestones[i], milestones[target]] = [milestones[target], milestones[i]];
                save();
                render();
                container.children[target].querySelector('h3').focus();
            }
        }

        function toggleLayout() {
            container.classList.toggle('vertical');
            const horizontal = container.classList.toggle('horizontal');
            document.getElementById('layoutButton').setAttribute('aria-pressed', String(horizontal));
        }

        function clearAll() {
            if(confirm("Are you sure? This will delete all milestones.")) {
                milestones = [];
                save();
                render();
            }
        }

        function applyDashboardTheme(nextTheme) {
            if (typeof window.applyDashboardThemeVars === 'function') {
                window.applyDashboardThemeVars(nextTheme || document.body.getAttribute('data-dashboard-theme') || 'fire');
                return;
            }
            document.body.setAttribute('data-dashboard-theme', String(nextTheme || 'fire').trim() || 'fire');
        }

        function describeCurrentAssets() {
            const text = JSON.stringify({ milestones }, null, 2);
            return [{
                kind: 'text',
                title: 'Roadmap JSON',
                fileName: 'roadmap.json',
                mimeType: 'application/json',
                textContent: text,
                previewKind: 'text',
                previewText: text,
                sourceDetail: 'Roadmap Builder milestone data.',
                metadata: { sourceTool: 'roadmap-builder', resourceFormat: 'roadmap-json' }
            }];
        }

        window.__urageToolDescribeCurrentAssets = describeCurrentAssets;
        window.__urageToolDescribeCurrentAsset = () => describeCurrentAssets()[0] || null;

        window.addEventListener('message', (event) => {
            const message = event && event.data;
            if (message && message.type === 'tool:theme') applyDashboardTheme(message.payload?.theme);
        });

        applyDashboardTheme(document.body.getAttribute('data-dashboard-theme') || 'fire');
        render();
