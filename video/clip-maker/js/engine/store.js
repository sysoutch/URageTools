// Holds the open project, its undo steps and the selection.
const MAX_STEPS = 200;
const MERGE_MS = 900; // a dragged slider is one undo step

// Files stay out of the undo steps: undoing a cut must not lose an import.
const snapshot = (project) => {
    const { assets, ...edit } = project;
    return JSON.stringify(edit);
};

export class Store extends EventTarget {
    constructor(project) {
        super();
        this.open(project);
    }

    open(project) {
        this.project = project;
        this.undoSteps = [];
        this.redoSteps = [];
        this.lastKey = null;
        this.selectedId = null;
        this.revision = (this.revision || 0) + 1;
    }

    emit(type, detail = {}) {
        this.dispatchEvent(Object.assign(new Event(type), detail));
    }

    // `key` merges a run of small changes, such as a drag, into one undo step.
    update(change, { key = null } = {}) {
        const now = performance.now();
        const merge = key && key === this.lastKey && now - this.lastTime < MERGE_MS;
        const before = merge ? null : snapshot(this.project);
        const result = change(this.project);
        if (result === false) return false;
        if (!merge) {
            this.undoSteps.push(before);
            if (this.undoSteps.length > MAX_STEPS) this.undoSteps.shift();
        }
        this.redoSteps = [];
        this.lastKey = key;
        this.lastTime = now;
        this.changed();
        return result;
    }

    // Ends a run of merged changes, so the next one gets its own undo step.
    settle() { this.lastKey = null; }

    // File facts such as beats and loudness arrive late and cannot be undone.
    patchAsset(id, patch) {
        const asset = this.project.assets.find((entry) => entry.id === id);
        if (!asset) return;
        Object.assign(asset, patch);
        this.changed();
    }

    changed() {
        this.revision += 1;
        this.project.updatedAt = Date.now();
        this.emit('change');
    }

    step(from, to) {
        if (!from.length) return false;
        to.push(snapshot(this.project));
        this.project = { ...JSON.parse(from.pop()), assets: this.project.assets };
        this.lastKey = null;
        this.changed();
        return true;
    }

    undo() { return this.step(this.undoSteps, this.redoSteps); }
    redo() { return this.step(this.redoSteps, this.undoSteps); }

    select(id) {
        if (id === this.selectedId) return;
        this.selectedId = id;
        this.emit('select');
    }
}
