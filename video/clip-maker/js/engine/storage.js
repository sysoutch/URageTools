// Keeps projects and copies of their files in this browser, so everything is
// still there after a reload. Files go to the private file system; browsers
// without a writable one keep them in IndexedDB.
const DB_NAME = 'urage-clip-maker';
const FOLDER = 'clip-maker';
const EXPORT_FOLDER = 'clip-maker-export';
const LAST_PROJECT = 'urage-clip-maker-project';
const SPARE_BYTES = 200 * 1024 * 1024;

let dbPromise = null;

function openDb() {
    dbPromise ||= new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, 1);
        request.onupgradeneeded = () => {
            request.result.createObjectStore('projects', { keyPath: 'id' });
            request.result.createObjectStore('analysis');
            request.result.createObjectStore('files');
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => { dbPromise = null; reject(request.error); };
    });
    return dbPromise;
}

async function run(store, mode, action) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(store, mode);
        const request = action(transaction.objectStore(store));
        transaction.oncomplete = () => resolve(request?.result);
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
    });
}

const folder = async (name) => (await navigator.storage.getDirectory()).getDirectoryHandle(name, { create: true });

// ---- Projects ------------------------------------------------------------

export const saveProject = (project) => run('projects', 'readwrite', (store) => store.put(JSON.parse(JSON.stringify(project))));
export const loadProject = (id) => run('projects', 'readonly', (store) => store.get(id));
export const listProjects = async () => (await run('projects', 'readonly', (store) => store.getAll())).sort((a, b) => b.updatedAt - a.updatedAt);

export async function deleteProject(project) {
    await run('projects', 'readwrite', (store) => store.delete(project.id));
    for (const asset of project.assets) await deleteFile(asset.id);
}

export const rememberProject = (id) => { try { localStorage.setItem(LAST_PROJECT, id); } catch { /* private mode */ } };
export const lastProjectId = () => { try { return localStorage.getItem(LAST_PROJECT); } catch { return null; } };

// ---- Files ---------------------------------------------------------------

export async function hasRoomFor(bytes) {
    try {
        const { quota, usage } = await navigator.storage.estimate();
        return quota - usage > bytes + SPARE_BYTES;
    } catch {
        return true;
    }
}

export async function saveFile(id, file, onProgress = () => {}) {
    let handle = null;
    try {
        handle = await (await folder(FOLDER)).getFileHandle(id, { create: true });
        if (!handle.createWritable) handle = null;
    } catch { /* no private file system here */ }
    if (!handle) {
        await run('files', 'readwrite', (store) => store.put(file, id));
        return;
    }
    const writable = await handle.createWritable();
    const reader = file.stream().getReader();
    let written = 0;
    try {
        for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            await writable.write(value);
            written += value.byteLength;
            onProgress(written / file.size);
        }
        await writable.close();
    } catch (error) {
        await writable.abort().catch(() => {});
        throw error;
    }
}

export async function readFile(id) {
    try {
        const file = await (await (await folder(FOLDER)).getFileHandle(id)).getFile();
        if (file.size) return file;
    } catch { /* not there, look in the database */ }
    return (await run('files', 'readonly', (store) => store.get(id))) || null;
}

export async function deleteFile(id) {
    try { await (await folder(FOLDER)).removeEntry(id); } catch { /* already gone */ }
    await run('files', 'readwrite', (store) => store.delete(id));
    await run('analysis', 'readwrite', (store) => store.delete(id));
}

export const saveAnalysis = (id, analysis) => run('analysis', 'readwrite', (store) => store.put(analysis, id));
export const loadAnalysis = (id) => run('analysis', 'readonly', (store) => store.get(id));

// ---- Finished videos -----------------------------------------------------

// Writes the export to disk while it renders. Returns null where that is not possible.
export async function openExportFile(name) {
    try {
        const directory = await folder(EXPORT_FOLDER);
        for await (const old of directory.keys()) await directory.removeEntry(old).catch(() => {});
        const handle = await directory.getFileHandle(`${Date.now()}-${name}`, { create: true });
        if (!handle.createWritable) return null;
        return { writable: await handle.createWritable(), read: () => handle.getFile() };
    } catch {
        return null;
    }
}
