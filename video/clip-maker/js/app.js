// The actions behind the buttons: import, build, edit, save. Knows the
// project and the files, but not what the page looks like.
import { uid } from './engine/constants.js';
import { MediaError, MediaLibrary } from './engine/media.js';
import { buildTemplate, canBuild, canCutToBeat, cutToBeat } from './engine/montage.js';
import {
    DEFAULT_NAME, clipAt, createCard, createClip, createMusic, createProject, createText, duplicateItem, findAsset, findItem, itemStart,
    layoutClips, liveAssets, moveClip, normalizeProject, projectDuration, removeItem, splitItem, trimEnd, trimStart,
} from './engine/project.js';
import { parseSubtitles } from './engine/srt.js';
import * as storage from './engine/storage.js';
import { Store } from './engine/store.js';

const SAVE_DELAY = 500;
const BRAND_KEY = 'urage-clip-maker-brand';
const SUBTITLE_NAME = /\.(srt|vtt)$/i;

const readBrand = () => { try { return JSON.parse(localStorage.getItem(BRAND_KEY)) || {}; } catch { return {}; } };

export class App extends EventTarget {
    constructor() {
        super();
        this.media = new MediaLibrary();
        this.store = new Store(this.freshProject());
        this.progress = new Map(); // asset id -> { label, done }
        this.missing = new Set();
        this.saveState = 'saved';
        this.jobs = 0;
        this.started = false; // false shows the start page
        this.store.addEventListener('change', () => this.scheduleSave());
    }

    get project() { return this.store.project; }

    freshProject() {
        const project = createProject();
        const { cta = '', link = '' } = readBrand();
        Object.assign(project.template, { cta, link });
        return project;
    }

    emit(type, detail) { this.dispatchEvent(Object.assign(new Event(type), detail)); }
    say(text, tone = '') { this.emit('say', { text, tone }); }

    // ---- Opening and saving ----------------------------------------------

    async restore() {
        const id = storage.lastProjectId();
        const saved = id ? await storage.loadProject(id).catch(() => null) : null;
        if (saved) await this.openProject(saved);
    }

    async openProject(saved) {
        await this.flush();
        this.media.closeAll();
        this.progress.clear();
        this.missing.clear();
        const project = normalizeProject(saved);
        // Files taken out of the project last time can go now: nothing can undo it any more.
        for (const asset of project.assets.filter((entry) => entry.removed)) storage.deleteFile(asset.id).catch(() => {});
        project.assets = project.assets.filter((asset) => !asset.removed);
        this.store.open(normalizeProject(project));
        this.started = Boolean(project.started);
        storage.rememberProject(project.id);
        this.emit('project');
        await Promise.all(project.assets.map(async (asset) => {
            const file = await storage.readFile(asset.id).catch(() => null);
            try {
                if (!file) throw new Error('missing');
                await this.media.open(asset.id, new File([file], asset.name, { type: asset.type }));
            } catch {
                this.missing.add(asset.id);
            }
        }));
        if (this.project.id !== project.id) return;
        if (this.missing.size) this.say(`${this.missing.size === 1 ? 'One file is' : `${this.missing.size} files are`} missing. Choose ${this.missing.size === 1 ? 'it' : 'them'} again in Media.`, 'error');
        this.store.changed();
        this.emit('media');
        await this.analyse(project.assets);
    }

    async newProject() {
        await this.flush();
        this.media.closeAll();
        this.progress.clear();
        this.missing.clear();
        this.store.open(this.freshProject());
        this.started = false;
        storage.rememberProject(this.project.id);
        this.emit('project');
    }

    async deleteProject(project) {
        if (project.id === this.project.id) {
            clearTimeout(this.saveTimer);
            this.saveTimer = null;
            this.media.closeAll();
            await storage.deleteProject({ ...project, assets: this.project.assets });
            this.store.open(this.freshProject());
            this.started = false;
            this.missing.clear();
            this.progress.clear();
            this.emit('project');
            return;
        }
        await storage.deleteProject(project);
    }

    setStarted(started) {
        this.started = started;
        this.project.started = started;
        this.store.changed();
        this.emit('project');
    }

    scheduleSave() {
        this.setSaveState('saving');
        clearTimeout(this.saveTimer);
        this.saveTimer = setTimeout(() => this.flush(), SAVE_DELAY);
    }

    async flush() {
        if (!this.saveTimer) return;
        clearTimeout(this.saveTimer);
        this.saveTimer = null;
        try {
            await storage.saveProject(this.project);
            storage.rememberProject(this.project.id);
            if (!this.saveTimer) this.setSaveState('saved');
        } catch (error) {
            console.error('Saving failed.', error);
            this.setSaveState('failed');
        }
    }

    setSaveState(state) {
        if (state === this.saveState) return;
        this.saveState = state;
        this.emit('save');
    }

    get busy() { return this.jobs > 0; }

    // ---- Files -----------------------------------------------------------

    // Adds files to the project. Returns the new assets.
    async importFiles(files, { place = null } = {}) {
        const list = [...files];
        const added = [];
        const problems = [];
        const hints = new Set();
        const project = this.project;
        this.jobs += 1;
        navigator.storage?.persist?.().catch(() => {});
        for (const [index, file] of list.entries()) {
            if (SUBTITLE_NAME.test(file.name)) {
                try { this.importSubtitles(await file.text(), file.name); } catch (error) { problems.push(error.message); }
                continue;
            }
            this.say(list.length > 1 ? `Opening ${file.name} (${index + 1} of ${list.length})` : `Opening ${file.name}`);
            const asset = { id: uid('file'), name: file.name, size: file.size, type: file.type, stored: false };
            try {
                Object.assign(asset, await this.media.open(asset.id, file));
            } catch (error) {
                if (!(error instanceof MediaError)) console.error(error);
                if (error.hint) hints.add(error.hint);
                problems.push(error instanceof MediaError ? error.message : `${file.name} can't be opened. The file may be damaged.`);
                continue;
            }
            if (this.project.id !== project.id) { this.media.close(asset.id); break; }
            if (asset.silentReason) problems.push(`${file.name} has a kind of sound this browser can't play. Its picture works.`);
            this.project.assets.push(asset);
            added.push(asset);
            this.store.changed();
            this.emit('media');
            this.keepCopy(asset, file);
        }
        this.jobs -= 1;
        if (problems.length) this.say([...problems, ...hints].join(' '), 'error');
        else if (added.length) this.say(added.length === 1 ? `Added ${added[0].name}.` : `Added ${added.length} files.`, 'success');
        if (place !== null && added.length) this.placeAssets(added, place);
        this.analyse(added);
        return added;
    }

    async keepCopy(asset, file) {
        this.jobs += 1;
        try {
            if (!(await storage.hasRoomFor(file.size))) throw new Error('full');
            await storage.saveFile(asset.id, file);
            this.store.patchAsset(asset.id, { stored: true });
        } catch (error) {
            console.warn('File not stored.', error);
            await storage.deleteFile(asset.id).catch(() => {});
            this.say(`There is no room to keep a copy of ${asset.name}. It works now, but you have to choose it again after a reload.`, 'error');
        } finally {
            this.jobs -= 1;
        }
    }

    // Measures loudness and beats, songs first.
    async analyse(assets) {
        const waiting = assets.filter((asset) => asset.hasAudio && this.media.get(asset.id)?.audio).sort((a, b) => (a.kind === 'audio' ? 0 : 1) - (b.kind === 'audio' ? 0 : 1));
        const jobs = waiting.map((asset) => { this.progress.set(asset.id, { done: 0 }); return asset; });
        if (jobs.length) this.emit('media');
        const work = (async () => {
            for (const asset of jobs) {
                try {
                    const result = await this.media.analyse(asset, (done) => { this.progress.set(asset.id, { done }); this.emit('progress'); });
                    if (result?.beats && !asset.beats) this.store.patchAsset(asset.id, { beats: result.beats });
                } catch (error) {
                    console.warn(`Could not measure ${asset.name}.`, error);
                } finally {
                    this.progress.delete(asset.id);
                    this.emit('media');
                }
            }
        })();
        this.analysis = Promise.all([this.analysis, work]);
        await work;
        this.store.emit('change');
    }

    // Resolves when every file has been measured, including ones added meanwhile.
    async measured() {
        let seen;
        do { seen = this.analysis; await seen; } while (seen !== this.analysis);
    }

    async relink(asset, file) {
        try {
            this.media.close(asset.id);
            const facts = await this.media.open(asset.id, file);
            if (facts.kind !== asset.kind) {
                this.media.close(asset.id);
                throw new MediaError(`${file.name} is not the same kind of file as ${asset.name}.`);
            }
            this.missing.delete(asset.id);
            this.store.patchAsset(asset.id, { ...facts, name: file.name, size: file.size, type: file.type });
            this.emit('media');
            this.say(`${file.name} is back.`, 'success');
            this.keepCopy(asset, file);
            this.analyse([asset]);
        } catch (error) {
            this.say(error instanceof MediaError ? error.message : `${file.name} can't be opened.`, 'error');
        }
    }

    removeAsset(asset) {
        this.store.update((project) => {
            project.clips = project.clips.filter((clip) => clip.kind === 'card' || clip.assetId !== asset.id);
            for (const clip of project.clips) if (clip.assetId === asset.id) clip.assetId = null;
            project.music = project.music.filter((item) => item.assetId !== asset.id);
            if (project.logo.assetId === asset.id) project.logo.assetId = null;
            findAsset(project, asset.id).removed = true;
        });
        this.emit('media');
        this.say(`Removed ${asset.name}. Undo brings its clips back.`);
    }

    // Undo and redo can bring back clips of a removed file, so show the file again too.
    reviveAssets() {
        const { project } = this;
        const used = new Set([...project.clips, ...project.music, project.logo].map((item) => item.assetId));
        for (const asset of project.assets) if (used.has(asset.id)) asset.removed = false;
        this.emit('media');
    }

    undo() { if (this.store.undo()) this.reviveAssets(); }
    redo() { if (this.store.redo()) this.reviveAssets(); }

    // ---- Building --------------------------------------------------------

    placeAssets(assets, index = null) {
        this.store.update((project) => {
            let at = index ?? this.endIndex(project);
            for (const asset of assets) {
                if (asset.kind === 'audio') project.music.push(createMusic(asset, { start: this.freeMusicTime(project) }));
                else { project.clips.splice(at, 0, createClip(asset)); at += 1; }
            }
        });
    }

    // New clips go before the end card.
    endIndex(project) {
        const last = project.clips.length - 1;
        return project.clips[last]?.kind === 'card' ? last : project.clips.length;
    }

    freeMusicTime(project) { return project.music.reduce((end, item) => Math.max(end, item.start + item.dur), 0); }

    addMusicAt(asset, start) {
        this.store.update((project) => { project.music.push(createMusic(asset, { start: Math.max(0, start) })); });
    }

    canBuild() { return canBuild(this.project); }

    async build() {
        if (!this.canBuild()) { this.say('Add a recording or an image first.', 'error'); return false; }
        const { project } = this;
        if (this.progress.size) this.say('Listening for beats and loud moments');
        this.emit('building', { active: true });
        await this.measured();
        this.emit('building', { active: false });
        if (this.project.id !== project.id) return false;
        const { cta, link } = this.project.template;
        try { localStorage.setItem(BRAND_KEY, JSON.stringify({ cta, link })); } catch { /* private mode */ }
        this.store.update((current) => {
            buildTemplate(current, this.media);
            current.started = true;
            // A project without a name of its own is named after its game or its first recording.
            if (current.name === DEFAULT_NAME) current.name = current.template.title.trim() || liveAssets(current, 'video')[0]?.name.replace(/\.\w+$/, '') || DEFAULT_NAME;
        });
        this.store.select(null);
        const wasStarted = this.started;
        this.started = true;
        if (!wasStarted) this.emit('project');
        this.emit('built');
        const beats = findAsset(this.project, this.project.music[0]?.assetId)?.beats;
        const tempo = beats?.manual?.bpm || beats?.bpm;
        this.say(tempo ? `Built a ${Math.round(projectDuration(this.project))}-second video, cut to ${Math.round(tempo)} BPM.` : this.project.music.length ? 'Built the video. No beats found in the song, so the cuts follow an even count. Set its tempo in Sound.' : 'Built the video. Add a song and it can be cut to the beat.', 'success');
        return true;
    }

    canCutToBeat() { return canCutToBeat(this.project); }

    async cutToBeat() {
        await this.measured();
        if (!this.project.clips.some((clip) => clip.kind !== 'card')) { this.say('Put a recording on the timeline first.', 'error'); return; }
        if (!this.project.music.length) { this.say('Put a song on the music track first. The cuts follow its beats.', 'error'); return; }
        if (!this.canCutToBeat()) { this.say('No beats found in this song. Set its tempo in Sound.', 'error'); return; }
        const count = this.store.update((project) => cutToBeat(project, this.media, project.montage));
        this.store.select(null);
        this.emit('built');
        this.say(`${count} clips now change on the beat.`, 'success');
    }

    // ---- Editing ---------------------------------------------------------

    selected() { return findItem(this.project, this.store.selectedId); }

    split(time) {
        let target = this.selected();
        const inside = (found) => { const start = itemStart(this.project, found.track, found.item); return time > start && time < start + found.item.dur; };
        if (!target || !inside(target)) {
            const entry = clipAt(this.project, time);
            target = entry && { track: 'clips', item: entry.clip };
        }
        if (!target) return;
        const rest = this.store.update((project) => splitItem(project, target.track, target.item, time) || false);
        if (rest) this.store.select(rest.id);
        else this.say('Move the playhead further into the clip to split it.');
    }

    remove() {
        const found = this.selected();
        if (!found) { this.say('Select a clip, text or song first.'); return; }
        const next = found.track === 'clips' ? this.project.clips[this.project.clips.indexOf(found.item) + 1] || this.project.clips[this.project.clips.indexOf(found.item) - 1] : null;
        this.store.update((project) => removeItem(project, found.track, found.item));
        this.store.select(next?.id || null);
    }

    duplicate() {
        const found = this.selected();
        if (!found) { this.say('Select a clip, text or song first.'); return; }
        const copy = this.store.update((project) => duplicateItem(project, found.track, found.item));
        this.store.select(copy.id);
    }

    // Moves the selected clip one place, or text and music by `seconds`.
    nudge(direction, seconds) {
        const found = this.selected();
        if (!found) return;
        this.store.update((project) => {
            if (found.track !== 'clips') { found.item.start = Math.max(0, found.item.start + direction * seconds); return true; }
            const index = project.clips.indexOf(found.item);
            const target = direction < 0 ? index - 1 : index + 2;
            return target >= 0 && target <= project.clips.length ? moveClip(project, found.item, target) : false;
        }, { key: found.track === 'clips' ? null : `nudge-${found.item.id}` });
    }

    trimTo(edge, time) {
        const found = this.selected();
        if (!found) { this.say('Select a clip, text or song first.'); return; }
        const start = itemStart(this.project, found.track, found.item);
        if (time <= start || time >= start + found.item.dur) { this.say('Move the playhead into the selected clip first.'); return; }
        this.store.update((project) => {
            if (edge === 'start') trimStart(project, found.track, found.item, time - start);
            else trimEnd(project, found.item, time - start);
        });
        if (edge === 'start' && found.track === 'clips') this.emit('seek', { time: start });
    }

    addText(style, time) {
        const text = createText({ text: style === 'caption' || style === 'clean' ? 'Your caption' : 'Your text', start: time, style, y: style === 'caption' || style === 'clean' ? 0.6 : 0.35 });
        this.store.update((project) => { project.texts.push(text); });
        this.store.select(text.id);
    }

    importSubtitles(source, name) {
        const captions = parseSubtitles(source);
        if (!captions.length) { throw new Error(`${name} has no subtitles in it. Use an SRT or VTT file.`); }
        this.store.update((project) => {
            for (const { start, end, text } of captions) project.texts.push(createText({ text, start, dur: end - start, style: 'caption', y: 0.6 }));
        });
        const hidden = captions.filter((caption) => caption.start >= projectDuration(this.project)).length;
        this.say(`Added ${captions.length} captions from ${name}.${hidden ? ` ${hidden} of them start after the end of the video.` : ''}`, hidden ? '' : 'success');
    }

    card() { return this.project.clips.findLast((clip) => clip.kind === 'card') || null; }

    addCard() {
        const { title, cta, link } = this.project.template;
        const card = createCard({ title, cta: cta || 'Play now', link, assetId: this.project.logo.assetId });
        this.store.update((project) => { project.clips.push(card); });
        this.store.select(card.id);
        this.emit('seek', { time: layoutClips(this.project).at(-1).start + 1 });
    }
}
