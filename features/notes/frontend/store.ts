// One in-memory copy of all notes, shared by the Library panel and the settings menu.
// Saved to disk (a single small JSON file) a moment after the last change.
import { beforeRestart } from '../../../frontend/suite/flush';
import { mine } from '../../../frontend/suite/account';
import { asObject, DEFAULT_SETTINGS, normalizeSettings, Settings, TabId } from '../shared/settings';
import { normalizeLook, Theme } from '../shared/theme';

export interface GameNote {
	name: string;
	tabs: Partial<Record<TabId, string>>;
	/** last tab used on this game */
	tab?: TabId;
	updated: number;
}
interface NotesFile {
	v: 1;
	games: Record<string, GameNote>;
}

const W = window as any;
export const MAX_TEXT = 20000;
const MAX_FILE = 3900000; // the backend refuses files over 4 MB
let data: NotesFile = { v: 1, games: {} };
let loadOk = false;
/** notes.json couldn't be read at start, so the backup was loaded */
let restored = false;
let savedSinceLoad = false;
let fresh = false;
/** notes.json was damaged and no copy existed: started empty, old file kept aside */
export const startedFresh = () => fresh;
/** loaded from a backup and nothing saved since */
export const wasRestored = () => restored && !savedSinceLoad;
export const restoredThisSession = () => restored;
let loading: Promise<boolean> | undefined;
let saveTimer: any;
let firstPending = 0; // when the oldest unsaved change was made
let saving = Promise.resolve();
let dirty = false;
let failures = 0;
/** games that had notes in the last loaded or saved file (only those need a copy when cleared) */
let savedKeys = new Set<string>();
/** saved games whose last text was cleared: a copy is kept before the file without them is written */
const cleared = new Set<string>();
/** bumped on every change, so lists can skip work when nothing changed */
export let version = 0;
/** where the last change came from: the Library panel, or somewhere else (the menu) */
export type Source = 'panel' | 'menu' | 'load';
const listeners = new Set<(src: Source) => void>();

export type SaveState = 'loading' | 'saved' | 'pending' | 'error' | 'full' | 'notloaded';
let saveState: SaveState = 'loading';
export const getSaveState = () => saveState;
export const isLoaded = () => loadOk;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const readFile = (): Promise<unknown> => mine(() => backend.notesGet());

/** Load notes. Retries, and never lets a save happen until a load has worked (so a hiccup can't wipe the file). */
export function loadNotes(): Promise<boolean> {
	return (loading ??= (async () => {
		for (let i = 0; i < 5; i++) {
			try {
				const raw = await readFile();
				if (raw === '') {
					loadOk = true; // no notes yet
				} else if (apply(raw)) loadOk = true;
				if (loadOk) break;
			} catch {}
			await sleep(1000 * (i + 1));
		}
		if (!loadOk) {
			saveState = 'notloaded';
			loading = undefined; // try again next time someone asks
		} else if (saveState === 'notloaded' || saveState === 'loading') saveState = 'saved';
		version++;
		emit('load');
		return loadOk;
	})());
}

/** Take the notes from what the backend answered. False when it is not a notes file. */
function apply(raw: unknown): boolean {
	const f = asObject<NotesFile & { restored?: boolean }>(raw);
	if (!f || typeof f !== 'object' || !f.games || typeof f.games !== 'object') return false;
	// keep only real note objects (an empty Lua table can arrive as [])
	const games: Record<string, GameNote> = {};
	if (!Array.isArray(f.games))
		for (const [k, n] of Object.entries(f.games))
			if (/^\d+$/.test(k) && n && typeof n === 'object' && n.tabs && typeof n.tabs === 'object')
				games[k] = { ...n, name: String(n.name || `App ${k}`), updated: Number(n.updated) || 0 };
	data = { v: 1, games };
	savedKeys = new Set(Object.keys(games));
	restored = !!f.restored;
	fresh = !!(f as any).fresh;
	return true;
}

let reloading: Promise<boolean> | undefined;
/**
 * Read notes.json again, for the settings page while the Library panel is not running
 * (the file may have been changed since by the old separate plugin). Unsaved changes are never dropped.
 */
export function reloadNotes(): Promise<boolean> {
	if (!loadOk) return loadNotes();
	return (reloading ??= (async () => {
		try {
			await saving;
			if (dirty) return true;
			const raw = await readFile();
			// changed here while the file was being read: the copy in memory is the newer one
			if (dirty) return true;
			if (raw === '') {
				data = { v: 1, games: {} };
				savedKeys = new Set();
			} else if (!apply(raw)) return true; // "try again" or unreadable: keep what is shown
			version++;
			emit('load');
		} catch {}
		return true;
	})().finally(() => {
		reloading = undefined;
	}));
}

function emit(src: Source) {
	listeners.forEach((l) => {
		try {
			l(src);
		} catch {}
	});
}
export function onNotesChange(fn: (src: Source) => void) {
	listeners.add(fn);
	return () => listeners.delete(fn);
}

export function gameName(appid: number): string {
	try {
		return W.appStore?.GetAppOverviewByAppID?.(appid)?.display_name || '';
	} catch {
		return '';
	}
}

export const getNote = (appid: number): GameNote | undefined => data.games[String(appid)];
export const allNotes = () => Object.entries(data.games).map(([id, n]) => ({ appid: Number(id), ...n }));
export const hasText = (n?: GameNote) => !!n && Object.values(n.tabs).some((t) => !!t?.trim());

export function setText(appid: number, tab: TabId, text: string) {
	if (!loadOk) return;
	const key = String(appid);
	const n = data.games[key] ?? { name: '', tabs: {}, updated: 0 };
	text = Array.from(text).slice(0, MAX_TEXT).join(''); // never split an emoji
	if ((n.tabs[tab] ?? '') === text) return;
	if (text) n.tabs[tab] = text;
	else delete n.tabs[tab];
	n.name = gameName(appid) || n.name || `App ${appid}`;
	n.updated = Date.now();
	n.tab = tab;
	data.games[key] = n;
	if (!hasText(n)) {
		delete data.games[key];
		// a saved game's last text was cleared: the next save keeps a copy first (same as Delete in the menu)
		if (savedKeys.has(key)) cleared.add(key);
	}
	scheduleSave('panel');
}

export function setLastTab(appid: number, tab: TabId) {
	const n = data.games[String(appid)];
	if (loadOk && n && n.tab !== tab) {
		n.tab = tab;
		scheduleSave('panel');
	}
}

/** False when the copy that is kept of every deleted note could not be made: then nothing is deleted. */
export async function deleteNote(appid: number): Promise<boolean> {
	if (!loadOk) return false;
	await flush();
	if ((await mine(() => backend.notesBackup()).catch(() => false)) !== true) return false;
	delete data.games[String(appid)];
	cleared.delete(String(appid));
	scheduleSave('menu', 0);
	return true;
}

function scheduleSave(src: Source, ms = 700) {
	dirty = true;
	version++;
	if (saveState !== 'full') saveState = 'pending';
	emit(src);
	const now = Date.now();
	if (!firstPending) firstPending = now;
	// save after a short pause in typing, but never wait more than 5 s while typing non-stop
	const wait = Math.max(0, Math.min(ms, firstPending + 5000 - now));
	clearTimeout(saveTimer);
	saveTimer = setTimeout(flush, wait);
}

/** Save now if anything changed (also used when leaving a page). */
export function flush(): Promise<void> {
	clearTimeout(saveTimer);
	if (!dirty || !loadOk) return saving;
	dirty = false;
	firstPending = 0;
	let json = JSON.stringify(data);
	const gone = [...cleared];
	const keys = Object.keys(data.games);
	if (new TextEncoder().encode(json).length > MAX_FILE) {
		dirty = true;
		saveState = 'full';
		emit('load');
		return saving;
	}
	saving = saving
		.then(async () => {
			let copied = true;
			if (gone.length && (await mine(() => backend.notesBackup()).catch(() => false)) !== true) {
				// no copy: what was cleared stays in the file, everything else is saved, and it is tried again
				copied = false;
				const old = asObject<NotesFile>(await readFile())?.games;
				if (!old) throw new Error('unreadable');
				const all = JSON.parse(json) as NotesFile;
				for (const k of gone)
					if (!all.games[k] && old[k]) {
						all.games[k] = old[k];
						keys.push(k);
					}
				json = JSON.stringify(all);
			}
			if ((await mine(() => backend.notesSet(json))) === false) throw new Error('refused');
			savedKeys = new Set(keys);
			savedSinceLoad = true;
			if (!copied) throw new Error('no copy');
			gone.forEach((k) => cleared.delete(k));
			failures = 0;
			saveState = dirty ? 'pending' : 'saved';
		})
		.catch(() => {
			// keep the change and try again, waiting a bit longer each time
			dirty = true;
			failures++;
			saveState = 'error';
			clearTimeout(saveTimer);
			saveTimer = setTimeout(flush, Math.min(60000, 3000 * 2 ** Math.min(failures, 5)));
		})
		.then(() => emit('load'));
	return saving;
}

beforeRestart(flush);

/** Plain-text copy of every note, for the export file. */
export function exportText(s: Settings): string {
	const out: string[] = ['Quick Notes export', new Date().toLocaleString('en-GB'), ''];
	for (const n of allNotes().sort((a, b) => a.name.localeCompare(b.name))) {
		out.push(`==== ${n.name} (app ${n.appid}) ====`);
		for (const t of s.tabs) {
			const txt = n.tabs[t.id]?.trim();
			if (txt) out.push(`-- ${t.label} --`, txt, '');
		}
	}
	return out.join('\r\n');
}

// ---------- settings ----------
let settings: Settings = DEFAULT_SETTINGS;
let settingsLoaded: Promise<Settings> | undefined;
const settingsListeners = new Set<(quiet: boolean) => void>();
export const getSettings = () => settings;
let settingsOk = false;
let settingsTried = false;
export const settingsLoadedOk = () => settingsOk;
export function loadSettings(): Promise<Settings> {
	return (settingsLoaded ??= backend
		.settingsGet()
		.then((raw: unknown) => {
			if (raw === 'ERR') throw new Error('unreadable');
			const wasOk = settingsOk;
			settingsOk = true;
			settings = normalizeSettings(asObject(raw));
			if (!wasOk && settingsTried) settingsListeners.forEach((l) => l(false)); // a retry worked: rebuild the panel
			settingsTried = true;
			return settings;
		})
		.catch(() => {
			settingsTried = true;
			settingsLoaded = undefined; // try again next time; meanwhile changes stay in memory only
			return settings;
		}));
}
let setTimer: any;
/** quiet = save without rebuilding the panel (used for the fold arrow) */
export function saveSettings(n: Settings, quiet = false) {
	settings = normalizeSettings(n);
	settingsListeners.forEach((l) => l(quiet));
	clearTimeout(setTimer);
	// never write defaults over the user's own settings file when it couldn't be read
	setTimer = setTimeout(() => {
		if (settingsOk) backend.settingsSet(JSON.stringify(settings)).catch(() => {});
		else loadSettings();
	}, 400);
}
export function onSettingsChange(fn: (quiet: boolean) => void) {
	settingsListeners.add(fn);
	return () => settingsListeners.delete(fn);
}

// ---------- same colours as Steam Price History ----------
let sphTheme: Theme | undefined;
let sphLoaded: Promise<void> | undefined;
let sphDone = false;
export const hasSph = () => !!sphTheme;
/** true once Steam Price History's colours have been looked for at least once */
export const sphChecked = () => sphDone;
/** Read Steam Price History's colours (once; again when the settings page opens). */
export function loadSph(again = false): Promise<void> {
	if (again) sphLoaded = undefined;
	return (sphLoaded ??= Promise.resolve()
		.then(() => backend.sphSettings())
		.then((raw: unknown): void => {
			const t = asObject<any>(raw)?.theme;
			if (!t || typeof t !== 'object') {
				sphTheme = undefined;
				return;
			}
			// its look for the Library card when it has one per window, else its shared look
			const look = normalizeLook(t.same === false && t.win?.library ? t.win.library : t.all);
			if (JSON.stringify(look) !== JSON.stringify(sphTheme?.all)) sphTheme = { same: true, all: look, win: { notes: look } };
		})
		.catch(() => {})
		.finally(() => {
			sphDone = true;
		}));
}
export const effectiveTheme = (s: Settings): Theme => (s.matchSph && sphTheme ? sphTheme : s.theme);
