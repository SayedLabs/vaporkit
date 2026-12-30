// Backlog data + settings, kept in memory and saved to <Steam>/millennium-backlog-tracker/*.json.
// One store shared by the settings page and the Library code (same JS context), so both always agree.
import { beforeRestart } from '../../../frontend/suite/flush';
import { accountInUse, mine, whenAccount } from '../../../frontend/suite/account';
import { DEFAULT_LOOK, Look, normalizeLook, normalizeStatusColors, STATUS_KEYS, StatusColorChoice, StatusKey } from './theme';
import { SortMode, SORT_IDS } from './list';
import { LIMITS, Pool, POOL_IDS } from './next';

export type Status = 'want' | 'playing' | 'endless' | 'finished' | 'dropped';

export const STATUSES: { id: Status; label: string; past: string }[] = [
	{ id: 'want', label: 'Want to play', past: 'Added' },
	{ id: 'playing', label: 'Playing', past: 'Started' },
	// games you keep coming back to (live-service, no real ending): added in 1.2
	{ id: 'endless', label: 'Endless', past: 'Endless since' },
	{ id: 'finished', label: 'Finished', past: 'Finished' },
	{ id: 'dropped', label: 'Dropped', past: 'Dropped' },
];
export const STATUS_IDS = STATUSES.map((s) => s.id);
// the colour code (theme.ts) lists the same statuses: a status added on one side only does not compile
const _same: [Status[], StatusKey[]] = [[...STATUS_KEYS], STATUS_IDS];
void _same;
export const statusLabel = (s: Status) => STATUSES.find((x) => x.id === s)?.label ?? s;

/** Small line icons, same 16px grid, so the buttons look alike. */
export const ICONS: Record<Status | 'clear' | 'chev', string> = {
	want: '<path d="M4.5 2.5h7v11l-3.5-2.6-3.5 2.6z"/>',
	playing: '<path d="M5 3l8 5-8 5z"/>',
	endless: '<path d="M8 8C6.6 6.1 5.4 5 4 5a3 3 0 000 6c1.4 0 2.6-1.1 4-3zm0 0c1.4 1.9 2.6 3 4 3a3 3 0 000-6c-1.4 0-2.6 1.1-4 3z"/>',
	finished: '<path d="M3 8.5l3.2 3.2L13 5"/>',
	dropped: '<path d="M4 4l8 8M12 4l-8 8"/>',
	clear: '<path d="M3 8h10"/>',
	chev: '<path d="M4.5 6.5L8 10l3.5-3.5"/>',
};
export const svg = (k: keyof typeof ICONS, size = 14) =>
	`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[k]}</svg>`;

export interface Entry {
	/** status */
	s: Status;
	/** when the status was set (ms) */
	t: number;
	/** game name, saved so the list works without asking Steam */
	n?: string;
}
export type Backlog = Record<string, Entry>;

export type Place = 'underPlay' | 'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight' | 'off';
export const PLACES = ['underPlay', 'topLeft', 'topRight', 'bottomLeft', 'bottomRight', 'off'] as const;
export type Style = 'bar' | 'pill';
export type Covers = 'off' | 'badge' | 'frame' | 'both';
export type AutoPlay = 'off' | 'want' | 'any';

export interface Settings {
	/** where the status control sits: under Steam's play bar, or on a corner of the game's header image */
	place: Place;
	/** 2 = saved since 1.1.9, when the buttons moved under the play bar (older files get the new place once) */
	placeV: 2;
	style: Style;
	/** show words next to the icons in the bar */
	labels: boolean;
	/** marks on game covers in the Library grid */
	covers: Covers;
	/** which statuses get cover marks */
	coverStatuses: Record<Status, boolean>;
	/** keep a Steam collection for each status */
	collections: boolean;
	/** ids of the collections this plugin made, so renaming one never makes a duplicate */
	collectionIds: Partial<Record<Status, string>>;
	/** the games this PC put in each collection (by collection id): only those are ever taken out again */
	collectionApps: Record<string, number[]>;
	/** the same two for each Steam account (by SteamID), since 1.5.5; the two above are what an older version wrote */
	collectionsBy: Record<string, { ids: Partial<Record<Status, string>>; apps: Record<string, number[]> }>;
	/** when a game starts: mark it Playing */
	autoPlay: AutoPlay;
	/** 'shared' = same look as Steam Price History; 'own' = the look below */
	lookFrom: 'shared' | 'own';
	look: Look;
	/** status colours the user chose (Colours & look), only the changed ones; the rest use the defaults (added in 1.2) */
	colors: StatusColorChoice;
	/** order of the "My backlog" list in the settings page (added in 1.2) */
	sort: SortMode;
	/** "What next" tab: which games to offer, and the longest time left in hours (0 = any) (added in 1.4) */
	nextPool: Pool;
	nextMax: number;
}

export const DEFAULT_SETTINGS: Settings = {
	place: 'underPlay',
	placeV: 2,
	style: 'bar',
	labels: true,
	covers: 'badge',
	coverStatuses: { want: true, playing: true, endless: true, finished: true, dropped: true },
	collections: false,
	collectionIds: {},
	collectionApps: {},
	collectionsBy: {},
	autoPlay: 'want',
	lookFrom: 'shared',
	look: { ...DEFAULT_LOOK },
	colors: {},
	sort: 'recent',
	nextPool: 'both',
	nextMax: 0,
};

const pick = <T extends string>(v: unknown, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d);

const cleanIds = (v: any) => Object.fromEntries(STATUS_IDS.filter((k) => typeof v?.[k] === 'string' && v[k].length < 100).map((k) => [k, v[k]])) as Settings['collectionIds'];
const cleanApps = (v: any): Settings['collectionApps'] =>
	Object.fromEntries(
		Object.entries(v && typeof v === 'object' && !Array.isArray(v) ? v : {})
			.filter(([k, x]) => k.length < 100 && x && typeof x === 'object')
			.map(([k, x]) => [k, Object.values(x as object).map(Number).filter((n) => n > 0)]),
	);

export function normalizeSettings(raw: any): Settings {
	const r = raw && typeof raw === 'object' ? raw : {};
	const cs = r.coverStatuses && typeof r.coverStatuses === 'object' ? r.coverStatuses : {};
	return {
		// 1.1.9: the buttons moved from the header picture (Steam redraws it, and they broke now and then) to under
		// the play bar. Settings saved before get the new place once; a place chosen after that is kept
		// (buttons that were turned off stay off)
		place: r.placeV === 2 ? pick(r.place, PLACES, DEFAULT_SETTINGS.place) : r.place === 'off' ? 'off' : 'underPlay',
		placeV: 2,
		style: pick(r.style, ['bar', 'pill'] as const, DEFAULT_SETTINGS.style),
		labels: r.labels !== false,
		covers: pick(r.covers, ['off', 'badge', 'frame', 'both'] as const, DEFAULT_SETTINGS.covers),
		// a status missing from an older file (Endless, added in 1.2) is marked like the others
		coverStatuses: Object.fromEntries(STATUS_IDS.map((k) => [k, cs[k] !== false])) as Record<Status, boolean>,
		collections: !!r.collections,
		collectionIds: cleanIds(r.collectionIds),
		collectionApps: cleanApps(r.collectionApps),
		collectionsBy: Object.fromEntries(
			Object.entries((r.collectionsBy && typeof r.collectionsBy === 'object' ? r.collectionsBy : {}) as Record<string, any>)
				.filter(([k]) => /^7656119\d{10}$/.test(k))
				.map(([k, v]) => [k, { ids: cleanIds(v?.ids), apps: cleanApps(v?.apps) }]),
		),
		autoPlay: pick(r.autoPlay, ['off', 'want', 'any'] as const, DEFAULT_SETTINGS.autoPlay),
		lookFrom: pick(r.lookFrom, ['shared', 'own'] as const, DEFAULT_SETTINGS.lookFrom),
		look: r.look ? normalizeLook(r.look) : { ...DEFAULT_LOOK },
		colors: normalizeStatusColors(r.colors),
		sort: pick(r.sort, SORT_IDS, DEFAULT_SETTINGS.sort),
		nextPool: pick(r.nextPool, POOL_IDS, DEFAULT_SETTINGS.nextPool),
		nextMax: LIMITS.some((l) => l.h === r.nextMax) ? r.nextMax : DEFAULT_SETTINGS.nextMax,
	};
}

export function normalizeBacklog(raw: any): Backlog {
	const games = raw && typeof raw === 'object' ? (raw.games && typeof raw.games === 'object' ? raw.games : raw) : {};
	const out: Backlog = {};
	for (const k of Object.keys(games)) {
		const e = games[k];
		if (!/^\d{1,10}$/.test(k) || !e || !STATUS_IDS.includes(e.s)) continue;
		const t = Number(e.t);
		const okT = Number.isFinite(t) && t > 946684800000 && t < Date.now() + 86400000; // 2000 .. tomorrow
		out[k] = { s: e.s, t: okT ? t : Date.now(), ...(typeof e.n === 'string' && e.n ? { n: e.n.slice(0, 200) } : {}) };
	}
	return out;
}

/** Millennium hands back a Lua JSON string already parsed sometimes; accept both. */
export const asObject = (v: unknown): any => {
	if (typeof v === 'string') {
		try {
			return v ? JSON.parse(v) : undefined;
		} catch {
			return undefined;
		}
	}
	return v ?? undefined;
};

// ---------------------------------------------------------------- the store

type Listener = () => void;
const listeners = new Set<Listener>();
let backlog: Backlog = {};
let settings: Settings = { ...DEFAULT_SETTINGS };
let sharedLook: Look | undefined;
let loaded: Promise<void> | undefined;
let saveTimer: any;
let settingsTimer: any;
let version = 0;
/** one message per cause, so a good save of one file never hides a problem with another */
let loadErr = '';
const saveErr: Record<'backlog' | 'settings', string> = { backlog: '', settings: '' };
const SETTINGS_LOCKED = 'Your saved settings could not be opened, so settings changes only last until Steam restarts. Your backlog saves normally.';
let loadFailed = false;
let damaged = false;
let settingsLocked = false;
export const isDamaged = () => damaged;
/** true when settings changes can't be saved this session */
export const settingsSessionOnly = () => loadFailed || settingsLocked;
/** true while the settings file is still being tried again: once it opens, its values replace what was changed meanwhile */
export const settingsRetrying = () => retrying && settingsLocked;
/** true when saved files couldn't be read: nothing is changed or saved, to protect them. */
export const isLoadFailed = () => loadFailed;
export const getSaveError = () => loadErr || saveErr.backlog || saveErr.settings || (settingsLocked ? SETTINGS_LOCKED : '');
function saved(ok: unknown, what: 'backlog' | 'settings') {
	const err = ok === false ? `Could not save your ${what}. Is the Steam folder read-only or the disk full?` : '';
	if (err !== saveErr[what]) {
		saveErr[what] = err;
		emit();
	}
}

const emit = () => {
	version++;
	listeners.forEach((l) => {
		try {
			l();
		} catch {}
	});
};

export const subscribe = (l: Listener) => {
	listeners.add(l);
	return () => listeners.delete(l);
};
export const getVersion = () => version;
export const getBacklog = () => backlog;
export const getSettings = () => settings;
export const hasSharedLook = () => !!sharedLook;
/** The look in use right now (shared from Steam Price History when chosen and available). */
export const activeLook = (): Look => (settings.lookFrom === 'shared' && sharedLook ? sharedLook : settings.look);

/** true once the look comes from the suite's settings in memory: the file is not read again */
let sharedFromMemory = false;

/**
 * The suite's theme as it is in memory right now (Colours & look), so a change shows at once.
 * Same choice as readShared(): one look for all windows, or the "library" look when split.
 */
export function setSharedLookFromTheme(t: any) {
	if (!t || typeof t !== 'object') return;
	sharedFromMemory = true;
	const next = normalizeLook(t.same === false && t.win?.library ? t.win.library : t.all);
	if (JSON.stringify(next) === JSON.stringify(sharedLook)) return;
	sharedLook = next;
	emit();
}

async function readShared() {
	if (sharedFromMemory) return;
	try {
		const r0 = await backend.blSharedLook();
		if (r0 === '!unreadable') return; // mid-save or locked: keep the colours we already have
		const raw = asObject(r0);
		if (sharedFromMemory) return; // the newer copy in memory arrived meanwhile
		const t = raw?.theme;
		// Steam Price History: one look for all windows, or its own "library" look when split
		sharedLook = t && typeof t === 'object' ? normalizeLook(t.same === false && t.win?.library ? t.win.library : t.all) : undefined;
	} catch {
		// keep the last known colours on a failed call
	}
}

const DAMAGED_MSG =
	'Your saved backlog is damaged, so nothing will be saved. To fix it, open Vaporkit settings > Backlog Tracker > Library tab > Maintenance > "Back up the damaged file and start fresh".';
const UNOPENED_MSG = 'Your saved backlog could not be opened (another program may be using it), so nothing will be saved this session to protect it.';
const FAIL = '\u0000fail';
const badRead = (r: unknown) => r === FAIL || r === '!unreadable';
/** one saved file as text; FAIL when the call itself failed */
const readFile = (what: 'backlog' | 'settings'): Promise<unknown> => (what === 'backlog' ? mine(() => backend.blRead(what)) : backend.blRead(what)).catch(() => FAIL);

let retrying = false;
/** A file that could not be read at start (held by another program for a moment): look again after 2 s, 10 s and 60 s. */
function retryLoad() {
	if (retrying) return;
	retrying = true;
	const waits = [2000, 10000, 60000];
	const step = (): void => {
		const w = waits.shift();
		const need = () => (loadFailed && !damaged) || settingsLocked;
		if (w === undefined || !need()) {
			retrying = false;
			// nobody was signed in yet: that is no broken file, so read it as soon as somebody is
			if (loadFailed && !damaged && !accountInUse()) {
				whenAccount().then(() => loadFailed && !damaged && retryLoad());
				return;
			}
			if (loadFailed && !damaged) {
				loadErr = `${UNOPENED_MSG} Restart Steam to try again.`;
				emit();
			}
			return;
		}
		setTimeout(async (): Promise<void> => {
			let changed = false;
			if (settingsLocked) {
				const s = await readFile('settings');
				if (settingsLocked && !badRead(s)) {
					const raw = asObject(s);
					settings = normalizeSettings(raw);
					settingsLocked = false;
					changed = true;
					// settings from before 1.1.9: save the moved buttons once (as in load)
					if (!loadFailed && raw && typeof raw === 'object' && raw.placeV !== 2) updateSettings(settings);
				}
			}
			if (loadFailed && !damaged) {
				const b = await readFile('backlog');
				if (loadFailed && !damaged && !badRead(b)) {
					const parsed = asObject(b);
					changed = true;
					if (b && (!parsed || typeof parsed !== 'object')) {
						damaged = true;
						loadErr = DAMAGED_MSG;
					} else {
						backlog = normalizeBacklog(parsed);
						loadFailed = false;
						loadErr = '';
						// pin any repaired dates so they don't change on every start (as in load)
						if (parsed && JSON.stringify(backlog) !== JSON.stringify(parsed.games ?? parsed)) saveBacklogSoon();
						// save the settings changed while saving was blocked
						if (!settingsLocked) updateSettings(settings);
					}
				}
			}
			if (changed) emit();
			step();
		}, w);
	};
	step();
}

export function load(): Promise<void> {
	return (loaded ??= (async () => {
		const [b, s] = await Promise.all([readFile('backlog'), readFile('settings')]);
		const bad = badRead;
		const parsed = bad(b) ? undefined : asObject(b);
		// a saved file we can't read must never be replaced by defaults
		if (bad(s)) settingsLocked = true;
		if (bad(b)) {
			loadFailed = true;
			loadErr = `${UNOPENED_MSG} Trying again shortly.`;
		} else if (b && (!parsed || typeof parsed !== 'object')) {
			loadFailed = damaged = true;
			loadErr = DAMAGED_MSG;
		}
		backlog = normalizeBacklog(parsed);
		const rawSettings = bad(s) ? undefined : asObject(s);
		settings = normalizeSettings(rawSettings);
		// settings from before 1.1.9: save the moved buttons once, so a later choice of place sticks
		if (!loadFailed && !settingsLocked && rawSettings && typeof rawSettings === 'object' && rawSettings.placeV !== 2)
			backend.blWrite('settings', JSON.stringify(settings)).then((ok: unknown) => saved(ok, 'settings')).catch(() => saved(false, 'settings'));
		// pin any repaired dates so they don't change on every start
		if (!loadFailed && parsed && JSON.stringify(normalizeBacklog(parsed)) !== JSON.stringify(parsed.games ?? parsed)) saveBacklogSoon();
		await readShared();
		emit();
		if ((loadFailed && !damaged) || settingsLocked) retryLoad();
	})());
}

/** Look again at Steam Price History's colours (cheap: one small file). */
export async function refreshSharedLook() {
	const before = JSON.stringify(sharedLook);
	await readShared();
	if (JSON.stringify(sharedLook) !== before) emit();
}

function saveBacklogSoon() {
	clearTimeout(saveTimer);
	if (loadFailed) return;
	saveTries = 0;
	unsaved = true;
	saveTimer = setTimeout(saveBacklog, 300);
}

let saveTries = 0;
let unsaved = false;
beforeRestart(() => {
	clearTimeout(saveTimer);
	return unsaved && !loadFailed ? saveBacklog() : undefined;
});
/** Saves it; when that fails, again after 5 s, 10 s, 20 s... (at most every 5 minutes) until it works. */
function saveBacklog() {
	const what = backlog;
	const done = (ok: unknown) => {
		saved(ok, 'backlog');
		if (ok !== false && what === backlog) unsaved = false;
		if (ok !== false || what !== backlog || loadFailed) return; // (a newer change saves itself)
		clearTimeout(saveTimer);
		saveTimer = setTimeout(saveBacklog, Math.min(300000, 5000 * 2 ** saveTries++));
	};
	return mine(() => backend.blWrite('backlog', JSON.stringify({ v: 1, games: what }))).then(done, () => done(false));
}

export function setStatus(appid: number, s: Status | undefined, name?: string) {
	if (loadFailed) return;
	const k = String(appid);
	const next = { ...backlog };
	if (!s) delete next[k];
	else if (next[k]?.s !== s) next[k] = { s, t: Date.now(), ...(name || next[k]?.n ? { n: name || next[k]?.n } : {}) };
	else return;
	backlog = next;
	saveBacklogSoon();
	emit();
}

/** Damaged backlog.json: copy it to backups/, then start with an empty backlog. */
export async function recoverFromDamage(): Promise<string> {
	if (!damaged) return '';
	const p = await mine(() => backend.blBackupFile());
	if (!p) return '';
	damaged = loadFailed = false;
	loadErr = '';
	backlog = {};
	saveBacklogSoon();
	updateSettings(settings); // save what was changed while saving was blocked
	emit();
	return p;
}

export function replaceBacklog(b: Backlog) {
	if (loadFailed) return;
	backlog = b;
	saveBacklogSoon();
	emit();
}

export function updateSettings(n: Settings) {
	// switching to "own colours" starts from the colours shown a moment ago, not Steam blue
	if (n.lookFrom === 'own' && settings.lookFrom === 'shared' && sharedLook && JSON.stringify(n.look) === JSON.stringify(settings.look)) n = { ...n, look: { ...sharedLook } };
	settings = normalizeSettings(n);
	clearTimeout(settingsTimer);
	if (loadFailed || settingsLocked) return emit(); // keep changes for this session only
	settingsTimer = setTimeout(() => {
		backend
			.blWrite('settings', JSON.stringify(settings))
			.then((ok: unknown) => saved(ok, 'settings'))
			.catch(() => saved(false, 'settings'));
	}, 300);
	emit();
}

export const counts = () => {
	const c = Object.fromEntries(STATUS_IDS.map((k) => [k, 0])) as Record<Status, number>;
	for (const k in backlog) c[backlog[k].s]++;
	return c;
};

export const fmtDate = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

