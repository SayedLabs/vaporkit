// SteamGrid Artwork: settings, history, SteamGridDB calls and putting a picture on a game.
// Everything that talks to the backend or to Steam lives here; the windows only show it.
import { ALL_KINDS, Change, DEFAULTS, HISTORY_HARD_MAX, HISTORY_MAX, isKind, Kind, kindInfo, Motion, normalize, Settings, Tag } from '../shared/settings';
import { steamName } from '../../../frontend/suite/gamestat';
import { mainWindowDoc } from '../../../frontend/suite/pulse';
import { beforeRestart } from '../../../frontend/suite/flush';
import { isOffline } from '../../../frontend/suite/online';

const W = window as any;
const TAG = '[SteamGrid Artwork]';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const parse = (v: unknown): any => {
	if (typeof v !== 'string') return v && typeof v === 'object' ? v : undefined;
	try {
		return v ? JSON.parse(v) : undefined;
	} catch {
		return undefined;
	}
};

// ---------------------------------------------------------------- change listeners

const subs = new Set<() => void>();
export const onChange = (f: () => void) => {
	subs.add(f);
	return () => {
		subs.delete(f);
	};
};
const emit = () => subs.forEach((f) => f());

// ---------------------------------------------------------------- settings

let settings: Settings = { ...DEFAULTS };
let settingsOk = false;
let loadingSettings: Promise<Settings> | undefined;
/** settings were changed while the file couldn't be read: kept, and written once it can be */
let settingsDirty = false;
/** only the keys changed while the file couldn't be read (the rest comes from the file once it can be) */
let dirtyKeys: Partial<Settings> = {};
let settingsTries = 0;
export const getSettings = () => settings;
export const settingsLoaded = () => settingsOk;

export function loadSettings(): Promise<Settings> {
	return (loadingSettings ??= (async () => {
		// a few tries the first time; later only one (so opening a window never waits long)
		const tries = settingsTries++ ? 1 : 4;
		for (let i = 0; i < tries; i++) {
			const raw = await backend.sgRead('settings').catch(() => '\u0001ERR');
			if (raw !== '\u0001ERR') {
				settingsOk = true;
				if (settingsDirty) {
					// what you changed meanwhile wins over the file (only those keys; the rest is the file's)
					settingsDirty = false;
					const file = parse(raw);
					settings = normalize({ ...(file && typeof file === 'object' ? file : {}), ...dirtyKeys });
					dirtyKeys = {};
					void backend.sgWrite('settings', JSON.stringify(settings)).catch(() => false);
				} else settings = normalize(parse(raw));
				break;
			}
			if (i < tries - 1) await sleep(1200);
		}
		// still locked: try again next time it is needed (until then the defaults are used and nothing is saved)
		if (!settingsOk) loadingSettings = undefined;
		emit();
		return settings;
	})());
}

export async function saveSettings(n: Settings) {
	const before = settings;
	settings = normalize(n);
	emit();
	// never write over a file that could not be read (kept, and written once it can be read)
	if (!settingsOk) {
		for (const k of Object.keys(settings) as (keyof Settings)[])
			if (JSON.stringify(settings[k]) !== JSON.stringify(before[k])) (dirtyKeys as any)[k] = settings[k];
		settingsDirty = true;
		return false;
	}
	return (await backend.sgWrite('settings', JSON.stringify(settings)).catch(() => false)) === true;
}

// ---------------------------------------------------------------- matches (Steam app -> SteamGridDB game)

export interface Game {
	id: number;
	name: string;
	year?: number;
	verified?: boolean;
}
/** what you chose by hand; kept on disk */
let manual: Record<string, Game> = {};
let manualOk = false;
let loadingManual: Promise<void> | undefined;
/** found automatically this session (by Steam app id or by name) */
const auto = new Map<number, Game | null>();

function loadManual() {
	return (loadingManual ??= (async () => {
		const raw = await backend.sgRead('matches').catch(() => '\u0001ERR');
		if (raw === '\u0001ERR') {
			// locked: try again next time instead of never saving your matches
			loadingManual = undefined;
			return;
		}
		const o = parse(raw);
		// matches chosen while the file couldn't be read are kept on top of the ones on disk
		const disk = o && typeof o === 'object' && o.games && typeof o.games === 'object' ? o.games : {};
		const mine = manual;
		manual = { ...disk, ...mine };
		manualOk = true;
		if (Object.keys(mine).length) void saveManual();
	})());
}

async function saveManual() {
	if (!manualOk) return false;
	return (await backend.sgWrite('matches', JSON.stringify({ v: 1, games: manual })).catch(() => false)) === true;
}

export async function setMatch(appid: number, g: Game | null) {
	await loadManual();
	if (g) manual[String(appid)] = g;
	else delete manual[String(appid)];
	auto.delete(appid);
	await saveManual();
	emit();
}
export const isManualMatch = (appid: number) => !!manual[String(appid)];

// ---------------------------------------------------------------- SteamGridDB API

export type ApiError = 'nokey' | 'badkey' | 'notfound' | 'net' | 'limit' | 'other';
export class SgdbError extends Error {
	constructor(public code: ApiError, msg?: string) {
		super(msg ?? code);
	}
}

const cache = new Map<string, any>();
function remember(path: string, data: any) {
	cache.set(path, data);
	if (cache.size > 80) cache.delete(cache.keys().next().value as string);
}
export const forget = () => cache.clear();

let keyHint: string | undefined;
export const getKeyHint = () => keyHint;
export async function refreshKey() {
	keyHint = String((await backend.sgKeyHint().catch(() => '')) ?? '');
	emit();
	return keyHint;
}

/** Whether the saved key works: checked when the settings open, after saving, and on Test key. */
export interface KeyState {
	state: 'none' | 'checking' | 'ok' | 'bad' | 'net' | 'other';
	at?: number;
	text?: string;
}
let keyState: KeyState = { state: 'none' };
let keyHintChecked: string | undefined;
let keySeq = 0;
export const getKeyState = () => keyState;
export async function checkKey(): Promise<KeyState> {
	// only the newest check may show its answer (Save then Remove quickly, or a double click)
	const id = ++keySeq;
	if (keyHint) {
		keyState = { state: 'checking' };
		emit();
	}
	await refreshKey();
	if (id !== keySeq) return keyState;
	if (!keyHint) {
		keyState = { state: 'none' };
		keyHintChecked = undefined;
		emit();
		return keyState;
	}
	keyState = { state: 'checking' };
	keyHintChecked = keyHint;
	emit();
	// asked fresh, never from the cache
	cache.delete('games/steam/620');
	let next: KeyState;
	try {
		await api('games/steam/620');
		next = { state: 'ok', at: Date.now() };
	} catch (e) {
		const c = (e as SgdbError)?.code;
		next = { state: c === 'badkey' || c === 'nokey' ? 'bad' : c === 'net' ? 'net' : 'other', at: Date.now(), text: errorText(e) };
	}
	if (id !== keySeq) return keyState;
	keyState = next;
	emit();
	return keyState;
}
/** checked once per key; a check that couldn't reach SteamGridDB is tried again next time */
export const keyNeedsCheck = () => !!keyHint && (keyState.state === 'none' || keyState.state === 'net' || keyState.state === 'other' || keyHintChecked !== keyHint);

export async function api(path: string): Promise<any> {
	return (await apiBody(path)).data;
}

/** The whole answer ({data, total, page, limit} for picture lists). */
export async function apiBody(path: string): Promise<any> {
	if (cache.has(path)) return cache.get(path);
	if (isOffline()) throw new SgdbError('net');
	let res: any;
	for (let i = 0; i < 2; i++) {
		res = parse(await backend.sgApi(path).catch((e: any) => ({ status: 0, body: 'net:' + e })));
		if (res?.status === 429) {
			await sleep(2500);
			continue;
		}
		break;
	}
	const status = Number(res?.status) || 0;
	const body = parse(res?.body);
	if (status === 0) throw new SgdbError(res?.body === 'nokey' ? 'nokey' : 'net');
	if (status === 401 || status === 403) throw new SgdbError('badkey');
	if (status === 404) throw new SgdbError('notfound');
	if (status === 429) throw new SgdbError('limit');
	if (status !== 200 || !body?.success) throw new SgdbError('other', (body?.errors ?? []).join(', ') || `HTTP ${status}`);
	remember(path, body);
	return body;
}

export const errorText = (e: unknown): string => {
	const c = (e as SgdbError)?.code;
	if (c === 'nokey') return 'Add your free SteamGridDB API key first (in this feature\'s settings).';
	if (c === 'badkey') return 'SteamGridDB did not accept the API key. Check it in this feature\'s settings.';
	if (c === 'notfound') return 'SteamGridDB has nothing for this game yet.';
	if (c === 'limit') return 'SteamGridDB asked us to slow down. Try again in a minute.';
	if (c === 'net') return 'Could not reach SteamGridDB. Check your connection.';
	return `SteamGridDB error: ${(e as Error)?.message ?? e}`;
};

const toGame = (d: any): Game => ({
	id: Number(d.id),
	name: String(d.name ?? ''),
	year: d.release_date ? new Date(Number(d.release_date) * 1000).getUTCFullYear() : undefined,
	verified: !!d.verified,
});

/** Look a game up by name (what you type). Up to 20 results, best first. */
export async function searchGames(term: string): Promise<Game[]> {
	const t = term.trim();
	if (!t) return [];
	// twice-encoded so names with / ? # & survive the trip (the API decodes once more)
	const data = await api(`search/autocomplete/${encodeURIComponent(encodeURIComponent(t))}`);
	return (Array.isArray(data) ? data : []).slice(0, 20).map(toGame);
}

export const appName = (appid: number): string => {
	try {
		return W.appStore?.GetAppOverviewByAppID?.(appid)?.display_name || `App ${appid}`;
	} catch {
		return `App ${appid}`;
	}
};
/** Non-Steam games added to the library: SteamGridDB only knows them by name. */
export const isShortcut = (appid: number): boolean => {
	try {
		const o = W.appStore?.GetAppOverviewByAppID?.(appid);
		return !!o && (o.app_type === 1073741824 || (typeof o.BIsShortcut === 'function' && o.BIsShortcut()));
	} catch {
		return appid > 2 ** 31;
	}
};

/** The SteamGridDB game for a Steam app: your own choice, else by Steam app id, else by name. null = none found. */
export async function findGame(appid: number): Promise<Game | null> {
	await loadManual();
	const m = manual[String(appid)];
	if (m) return m;
	if (auto.has(appid)) return auto.get(appid)!;
	let g: Game | null = null;
	if (!isShortcut(appid)) {
		try {
			g = toGame(await api(`games/steam/${appid}`));
		} catch (e) {
			if ((e as SgdbError).code !== 'notfound') throw e;
		}
	}
	if (!g) {
		// only take a name result when it really is that name (no guessing a different game)
		const clean = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
		// a game you renamed (Game Renamer): by your name, then by Steam's
		for (const name of new Set([appName(appid), steamName(W.appStore?.GetAppOverviewByAppID?.(appid)) ?? ''])) {
			const want = clean(name);
			if (g || !want || name.startsWith('App ')) continue;
			g = (await searchGames(name)).find((x) => clean(x.name) === want) ?? null;
		}
	}
	auto.set(appid, g);
	return g;
}

// ---------------------------------------------------------------- pictures

export interface Asset {
	id: number;
	url: string;
	thumb: string;
	width: number;
	height: number;
	style: string;
	mime: string;
	animated: boolean;
	score: number;
	upvotes: number;
	downvotes: number;
	author: string;
	nsfw: boolean;
	humor: boolean;
	epilepsy: boolean;
	/** place in SteamGridDB's own order (its default order is its ranking) */
	rank: number;
}

const PAGE_SIZE = 50;
export { PAGE_SIZE };

export interface AssetQuery {
	motion: Motion;
	/** one style, or '' for every style */
	style?: string;
	/** one size from the kind's list, or '' for every size */
	size?: string;
	/** one file type, or '' for every type */
	mime?: string;
	/** tags chosen in the picker (else the settings decide) */
	nsfw?: Tag;
	humor?: Tag;
	epilepsy?: Tag;
	/** collection fill: no joke, flashing or adult art, and only true cover sizes */
	safe?: boolean;
}

export interface AssetPage {
	list: Asset[];
	/** how many SteamGridDB has with these filters (when it says) */
	total?: number;
}

const SAFE_DIMS: Partial<Record<Kind, string>> = { 0: '600x900,660x930,342x482', 3: '920x430,460x215' };

/** One page (50) of pictures of a kind for a SteamGridDB game. */
export async function assets(gameId: number, kind: Kind, page: number, q0: AssetQuery, s: Settings = settings): Promise<AssetPage> {
	const k = kindInfo(kind);
	const types = q0.motion === 'all' ? (s.animated ? 'static,animated' : 'static') : q0.motion;
	// hide = leave out, show = include, only = nothing else (SteamGridDB's false / any / true)
	const tag = (t: Tag | undefined, on: boolean) => (q0.safe ? 'false' : t === 'only' ? 'true' : (t ?? (on ? 'show' : 'hide')) === 'show' ? 'any' : 'false');
	const q = new URLSearchParams({
		types,
		nsfw: tag(q0.nsfw, s.nsfw),
		humor: tag(q0.humor, s.humor),
		epilepsy: tag(q0.epilepsy, s.epilepsy),
		page: String(page),
	});
	// icons: PNG only (Steam can't show SteamGridDB's .ico files)
	if (kind === 4) q.set('mimes', 'image/png');
	else if (q0.mime) q.set('mimes', q0.mime);
	const dims = q0.safe ? SAFE_DIMS[kind] ?? k.dims : q0.size && k.sizes.some(([v]) => v === q0.size) ? q0.size : k.dims;
	if (dims) q.set('dimensions', dims);
	if (q0.style) q.set('styles', q0.style);
	const body = await apiBody(`${k.api}/game/${gameId}?${q.toString()}`);
	const data = Array.isArray(body?.data) ? body.data : [];
	const total = Number(body?.total);
	return {
		total: Number.isFinite(total) && total >= 0 ? total : undefined,
		list: data.map((d: any, i: number) => ({
			rank: page * PAGE_SIZE + i,
			id: Number(d.id),
			url: String(d.url ?? ''),
			thumb: String(d.thumb ?? d.url ?? ''),
			width: Number(d.width) || 0,
			height: Number(d.height) || 0,
			style: String(d.style ?? ''),
			mime: String(d.mime ?? ''),
			// SteamGridDB marks moving pictures by their thumbnail (a video) or their tags
			animated: /\.webm(\?|$)/i.test(String(d.thumb ?? '')) || !!d.animated || /animated/i.test(String(d.tags ?? '')),
			score: Number(d.score) || 0,
			upvotes: Number(d.upvotes) || 0,
			downvotes: Number(d.downvotes) || 0,
			author: String(d.author?.name ?? ''),
			nsfw: !!d.nsfw,
			humor: !!d.humor,
			epilepsy: !!d.epilepsy,
		})),
	};
}

export const sortAssets = (list: Asset[], sort: 'score' | 'new') =>
	// SteamGridDB often sends no votes at all: then its own order (its ranking) is kept
	[...list].sort((a, b) => (sort === 'new' ? b.id - a.id : b.score - a.score || b.upvotes - a.upvotes || a.rank - b.rank));

// ---------------------------------------------------------------- putting a picture on a game

/** The signed-in Steam account's short id (the userdata folder name). */
export function accountId(): string {
	try {
		const sid = W.App?.m_CurrentUser?.strSteamID || W.App?.m_CurrentUser?.steamid;
		if (sid) return (BigInt(String(sid)) - BigInt('76561197960265728')).toString();
	} catch {}
	try {
		const a = W.App?.m_CurrentUser?.strAccountID ?? W.App?.m_CurrentUser?.unAccountID;
		if (a) return String(a);
	} catch {}
	return '';
}

async function takeParts(info: any): Promise<{ b64: string; ext: string } | undefined> {
	if (!info?.id) return undefined;
	const parts: string[] = [];
	for (let i = 0; i < Number(info.parts || 0); i++) {
		const p = await backend.sgPart(info.id, i).catch(() => '');
		if (!p) {
			backend.sgDrop(info.id).catch(() => false);
			return undefined;
		}
		parts.push(String(p));
	}
	return parts.length ? { b64: parts.join(''), ext: String(info.ext || 'png') } : undefined;
}

/** Download a picture as base64. The backend does it (SteamGridDB's server doesn't let pages read pictures). */
export async function download(url: string): Promise<{ b64: string; ext: string } | undefined> {
	if (isOffline()) return undefined;
	const info = parse(await backend.sgDownload(url).catch(() => '{"error":"call"}'));
	if (!info || info.error) {
		console.warn(TAG, 'download failed', url, info?.error);
		return undefined;
	}
	return takeParts(info);
}

// custom artwork per game, from Steam's grid folder (read once, kept up to date by our own changes)
let custom: Record<string, number[]> | undefined;
/** told when the list of games with custom artwork may have changed (the collection follows it) */
const customSubs = new Set<() => void>();
export const onCustomChange = (f: () => void) => {
	customSubs.add(f);
};
const customChanged = () => customSubs.forEach((f) => f());
/** the last read of the grid folder worked (a failed read must never empty the collection) */
let customOk = false;
export const customReadOk = () => customOk;
export async function customKinds(force = false): Promise<Record<string, number[]>> {
	if (!custom || force) {
		const a = accountId();
		const raw = a ? await backend.sgCustomList(a).catch(() => '') : '';
		const got = raw ? parse(raw) : undefined;
		customOk = !!got && typeof got === 'object' && !Array.isArray(got);
		// a failed read keeps what was known before
		custom = customOk ? got : custom ?? {};
		customChanged();
	}
	return custom!;
}
export const hasCustom = (appid: number, kind: Kind) => !!custom?.[String(appid)]?.includes(kind);
function markCustom(appid: number, kind: Kind, on: boolean) {
	if (!custom) return;
	const k = String(appid);
	const set = new Set(custom[k] ?? []);
	if (on) set.add(kind);
	else set.delete(kind);
	custom[k] = [...set];
	customChanged();
}

// ---------------------------------------------------------------- history (undo)

let history: Change[] = [];
/** history.json was read (or is new): only then may it be saved, and backups pruned */
let historyOk = false;
/** the last save worked (shown on the Recent changes tab when it didn't) */
let savedOk = true;
/** the history file was missing or empty at start */
let startedEmpty = false;
let loadingHistory: Promise<void> | undefined;
/** backups made this session whose change may not be saved yet: never pruned */
const pending = new Set<string>();
const acct = () => accountId();
/** bumped on every change to the history, so derived lists are worked out once per change */
let ver = 0;
const touch = (): void => {
	ver++;
};

let mineCache: { ver: number; acct: string; list: Change[] } | undefined;
/** this Steam account's changes only (history is shared by every account on the PC) */
export const getHistory = (): Change[] => {
	const a = acct();
	if (mineCache?.ver !== ver || mineCache.acct !== a) mineCache = { ver, acct: a, list: history.filter((c) => !c.account || c.account === a) };
	return mineCache.list;
};
export const historySaved = () => savedOk;

export function loadHistory() {
	return (loadingHistory ??= (async () => {
		for (let i = 0; i < 3; i++) {
			const raw = await backend.sgRead('history').catch(() => '\u0001ERR');
			if (raw === '\u0001ERR') {
				await sleep(1000);
				continue;
			}
			if (raw === '') {
				historyOk = true;
				// no history file: old backups are left alone this session, in case the file was lost
				startedEmpty = true;
				break;
			}
			// only entries the rest of the code can use (a kind outside 0-4 has no name to show)
			const usable = (o: any): Change[] | undefined =>
				Array.isArray(o?.changes) ? o.changes.filter((c: any) => c && Number.isInteger(c.appid) && isKind(c.kind) && typeof c.prev === 'string') : undefined;
			let list = usable(parse(raw));
			if (!list) {
				// The file reads but is not a usable history (damaged in the middle). It would never get better by
				// itself, so: the last good copy if there is one, else an empty history; the damaged file is kept
				// under another name. No backup picture is cleaned up this session.
				console.warn(TAG, 'history.json is damaged');
				list = usable(parse(await backend.sgReadBak('history').catch(() => '')));
				const aside = (await backend.sgSetAside('history').catch(() => false)) === true;
				// neither a good copy nor a way to move the damaged file: read-only this session (nothing is overwritten)
				if (!list && !aside) break;
				startedEmpty = true;
			}
			history = list ?? [];
			historyOk = true;
			break;
		}
		// could not be read at all (locked file): try again next time instead of refusing until Steam restarts
		if (!historyOk) loadingHistory = undefined;
		touch();
		emit();
	})());
}
export const historyReady = () => historyOk;

/**
 * Keeps the file small without ever breaking an undo chain. First to go: entries that can never be acted on again
 * (undone changes, and undos that were redone or overtaken by a newer change). Then the oldest entries, oldest first,
 * which only shortens how far back Undo can go. The newest collection run is kept whole.
 */
let trimPaused = false;
function trim() {
	if (trimPaused || history.length <= HISTORY_MAX) return;
	const newestRun = Math.max(0, ...history.map((c) => c.run ?? 0));
	const runSize = newestRun ? history.filter((c) => c.run === newestRun).length : 0;
	const max = Math.min(HISTORY_HARD_MAX, Math.max(HISTORY_MAX, runSize + 200));
	let extra = history.length - max;
	if (extra <= 0) return;
	history = history.filter((c) => {
		if (extra > 0 && c.undone && !(newestRun && c.run === newestRun)) {
			extra--;
			return false;
		}
		return true;
	});
	if (extra > 0) {
		const out: Change[] = [];
		for (const c of history) {
			if (extra > 0 && !(newestRun && c.run === newestRun)) extra--;
			else out.push(c);
		}
		history = out;
	}
	touch();
}

let saveTimer: any;
/** Write the history file. Not queued itself: call it from inside the queue, or through saveHistory. */
async function writeHistory(prune: boolean) {
	if (!historyOk) return;
	trim();
	savedOk = (await backend.sgWrite('history', JSON.stringify({ v: 1, changes: history })).catch(() => false)) === true;
	if (!savedOk) {
		console.warn(TAG, 'could not save the history file');
		emit();
		return;
	}
	if (!prune || startedEmpty) return;
	// backups no longer named by any change are deleted (the backend also keeps anything from the last 3 days)
	const keep = new Set([...history.map((c) => c.prev).filter(Boolean), ...pending]);
	await backend.sgPrune(JSON.stringify([...keep])).catch(() => 0);
}
/** now: save at once and clean up the backups. Otherwise (collection runs): at most every 10 s, the end flushes. */
function saveHistory(now = false): Promise<void> {
	const run = (prune: boolean) => queue(() => writeHistory(prune));
	if (now) {
		clearTimeout(saveTimer);
		saveTimer = undefined;
		return run(true);
	}
	saveTimer ??= setTimeout(() => {
		saveTimer = undefined;
		run(false);
	}, 10000);
	return Promise.resolve();
}
export const flushHistory = () => saveHistory(true);
beforeRestart(() => (saveTimer ? flushHistory() : undefined));

/** Copy aside what Steam shows now (custom art only), so the change can be undone. undefined = could not (then nothing is changed). */
async function backupNow(appid: number, kind: Kind): Promise<string | undefined> {
	const a = acct();
	if (!a || !historyOk) return undefined;
	const r = String(await backend.sgBackup(a, String(appid), kind).catch(() => '\u0001ERR'));
	if (r === '\u0001ERR') return undefined;
	if (r) pending.add(r);
	return r;
}

async function loadBackup(name: string) {
	const info = parse(await backend.sgLoadBackup(name).catch(() => '{"error":"call"}'));
	return info && !info.error ? takeParts(info) : undefined;
}

async function loadPreset(pid: string, file: string) {
	const info = parse(await backend.sgPresetLoad(pid, file).catch(() => '{"error":"call"}'));
	return info && !info.error ? takeParts(info) : undefined;
}

// ---------------------------------------------------------------- icons (kind 4)
// Steam has no call for a game's icon: the backend writes it into Steam's own files (keeping the originals),
// and a non-Steam game is pointed at our file. The page's pictures are then reloaded.

const overview = (appid: number): any => {
	try {
		return W.appStore?.GetAppOverviewByAppID?.(appid);
	} catch {
		return undefined;
	}
};
const iconHash = (appid: number) => String(overview(appid)?.icon_hash ?? '');
/** Steam shows no icon for this game (no icon of its own, and not a non-Steam game): a custom one may not show either */
export const iconMayNotShow = (appid: number) => !isShortcut(appid) && !iconHash(appid);

function refreshIcon(appid: number) {
	const doc = mainWindowDoc();
	if (!doc) return;
	const hash = iconHash(appid);
	const marks = [`/${appid}_icon`, ...(hash ? [`/${appid}/${hash}`] : [])];
	for (const img of Array.from(doc.images)) {
		const src = img.currentSrc || img.src;
		if (!src || !marks.some((m) => src.includes(m))) continue;
		try {
			const u = new URL(src);
			u.searchParams.set('sgi', String(Date.now()));
			img.src = u.toString();
		} catch {}
	}
}

/** why the last icon change failed (backend's word) */
let iconError = '';

type Src = { url: string } | { backup: string } | { preset: string; file: string } | { b64: string; ext: string };

async function iconPut(appid: number, src: Src) {
	const [source, ref] = 'url' in src ? ['url', src.url] : 'backup' in src ? ['backup', src.backup] : 'preset' in src ? ['preset', `${src.preset}/${src.file}`] : ['b64', src.b64];
	const r = parse(await backend.sgIconSet(acct(), String(appid), iconHash(appid), source, ref, isShortcut(appid)).catch(() => '{"error":"call"}'));
	if (!r?.ok) {
		iconError = String(r?.error ?? 'failed');
		throw new Error(`icon: ${iconError}`);
	}
	if (isShortcut(appid) && r.path) await W.SteamClient?.Apps?.SetShortcutIcon?.(appid, String(r.path));
	refreshIcon(appid);
}

async function iconClear(appid: number) {
	const r = parse(await backend.sgIconClear(acct(), String(appid), iconHash(appid)).catch(() => '{"error":"call"}'));
	if (!r?.ok) throw new Error(`icon: ${r?.error ?? 'failed'}`);
	if (isShortcut(appid)) await W.SteamClient?.Apps?.SetShortcutIcon?.(appid, '');
	refreshIcon(appid);
}

/** Steam resolves a clear before it has really cleared: wait a moment so the next look at the folder is right. */
/** Steam's artwork calls can stay unanswered (a game that is gone): give up after a while instead of blocking every later change */
function timed<T>(p: Promise<T>, ms = 20000): Promise<T> {
	return Promise.race([p, new Promise<T>((_, no) => setTimeout(() => no(new Error('Steam did not answer')), ms))]);
}

async function clearArt(appid: number, kind: Kind) {
	if (kind === 4) return iconClear(appid);
	await timed(W.SteamClient.Apps.ClearCustomArtworkForApp(appid, kind));
	await sleep(250);
}

async function setArt(appid: number, kind: Kind, b64: string, ext: string) {
	if (kind === 4) return iconPut(appid, { b64, ext });
	await clearArt(appid, kind);
	await timed(W.SteamClient.Apps.SetCustomArtworkForApp(appid, b64, ext === 'jpg' ? 'jpg' : 'png', kind));
}

/** Something went wrong after the old art was cleared: put the old art back. */
async function restore(appid: number, kind: Kind, prev: string) {
	try {
		if (!prev) {
			await clearArt(appid, kind);
			return true;
		}
		if (kind === 4) {
			await iconPut(appid, { backup: prev });
			return true;
		}
		const img = await loadBackup(prev);
		if (!img) return false;
		await setArt(appid, kind, img.b64, img.ext);
		return true;
	} catch {
		return false;
	}
}

let busy: Promise<unknown> = Promise.resolve();
/** Steam artwork changes and history saves run one at a time (Steam mixes overlapping changes up). */
function queue<T>(f: () => Promise<T>): Promise<T> {
	const run = busy.then(f, f);
	busy = run.catch((): undefined => undefined);
	return run;
}

/**
 * fresh = a new change you made (not an undo or redo): undos of that artwork can't be redone any more after it.
 * batch = part of a collection run or a run undo: saved every few seconds instead of every time.
 */
function record(c: Omit<Change, 'at' | 'account'>, o: { fresh?: boolean; batch?: boolean } = {}) {
	if (o.fresh) for (const u of chain(c.appid, c.kind)) if (u.to === 'undo' && !u.undone) u.undone = true;
	history.push({ ...c, at: Date.now(), account: acct() });
	touch();
	if (o.batch) saveHistory();
	else void saveHistory(true);
}

/** Why the last change didn't happen (for the picker's message). */
export type Failure = 'history' | 'download' | 'backup' | 'steam' | 'restore' | 'missing' | 'icon' | 'noicon' | '';
let failure: Failure = '';
export const lastFailure = () => failure;
const fail = (f: Failure) => ((failure = f), false);

/** Put a new picture on a game (from SteamGridDB, a preset or your PC). Keeps a copy of what it replaces. */
function change(appid: number, kind: Kind, src: Src, rec: { to: string; thumb?: string }, opts: { quiet?: boolean; run?: number } = {}): Promise<boolean> {
	return queue(async () => {
		failure = '';
		await loadHistory();
		if (!acct() || !historyOk) return fail('history');
		// a collection run stops changing games once the history can't be saved (else those changes couldn't be undone);
		// one failed save may just be a busy disk, so it is tried once more first
		if (opts.run && !savedOk) {
			// (we are inside the queue here, so the file is written directly, not queued behind ourselves)
			await writeHistory(false);
			if (!savedOk) return fail('history');
		}
		// the picture is fetched first, so nothing is touched when it can't be had (icons: the backend fetches it,
		// and writes nothing unless it got it)
		let img: { b64: string; ext: string } | undefined;
		iconError = '';
		if (kind !== 4) {
			img = 'url' in src ? await download(src.url) : 'preset' in src ? await loadPreset(src.preset, src.file) : 'b64' in src ? src : await loadBackup(src.backup);
			if (!img) return fail('download');
		}
		const prev = await backupNow(appid, kind);
		if (prev === undefined) {
			console.warn(TAG, 'could not keep a copy of the current artwork; not changing it');
			return fail('backup');
		}
		try {
			if (kind === 4) await iconPut(appid, src);
			else await setArt(appid, kind, img!.b64, img!.ext);
		} catch (e) {
			console.warn(TAG, 'Steam refused the artwork', e);
			const back = await restore(appid, kind, prev);
			// the old art couldn't be put back: keep its copy named in the history (so Undo can, and it isn't pruned)
			if (!back && prev) record({ appid, kind, to: 'failed', prev }, { fresh: true, batch: !!opts.run });
			return fail(back ? (kind === 4 ? (iconError === 'no steam icon' ? 'noicon' : iconError === 'net' ? 'download' : 'icon') : 'steam') : 'restore');
		}
		record({ appid, kind, to: rec.to, ...(rec.thumb ? { thumb: rec.thumb } : {}), prev, ...(opts.run ? { run: opts.run } : {}) }, { fresh: true, batch: !!opts.run });
		markCustom(appid, kind, true);
		if (!opts.quiet) emit();
		return true;
	});
}

/** Put a SteamGridDB picture on a game. */
export const applyAsset = (appid: number, kind: Kind, a: Pick<Asset, 'url' | 'thumb'>, opts: { quiet?: boolean; run?: number } = {}) =>
	change(appid, kind, { url: a.url }, { to: a.url, thumb: a.thumb }, opts);

/** Put a picture from your PC on a game (PNG or JPEG, as base64). */
export const applyFile = (appid: number, kind: Kind, b64: string, ext: 'png' | 'jpg') => change(appid, kind, { b64, ext }, { to: 'file' });

/** Go back to Steam's own artwork for a kind (the custom one is kept, so this can be undone too). */
/** the last resetToSteam found nothing to change */
let resetNoop = false;
export function resetToSteam(appid: number, kind: Kind, run?: number): Promise<boolean> {
	return queue(async () => {
		failure = '';
		await loadHistory();
		if (!acct() || !historyOk) return fail('history');
		const prev = await backupNow(appid, kind);
		if (prev === undefined) return fail('backup');
		if (!prev) {
			// already Steam's own (also clears a stale "custom" mark)
			markCustom(appid, kind, false);
			resetNoop = true;
			return true;
		}
		resetNoop = false;
		try {
			await clearArt(appid, kind);
		} catch {
			return fail('steam');
		}
		record({ appid, kind, to: 'steam', prev, ...(run ? { run } : {}) }, { fresh: true, batch: !!run });
		markCustom(appid, kind, false);
		if (!run) emit();
		return true;
	});
}

/** Put back the artwork from before a change. What is there now is kept too, so the undo can be redone. */
export function undo(c: Change, batch = false): Promise<boolean> {
	return queue(async () => {
		failure = '';
		// checked again here: something else may have changed this artwork while this waited its turn
		if (c.undone || c.to === 'undo' || !canUndo(c)) return false;
		const now = await backupNow(c.appid, c.kind);
		if (now === undefined) return fail('backup');
		if (!(await put(c.appid, c.kind, c.prev, now, true))) return false;
		c.undone = true;
		// undoing a failed attempt leaves nothing to redo (else Redo would bring the broken state back first)
		record({ appid: c.appid, kind: c.kind, to: 'undo', prev: now, ...(c.thumb ? { thumb: c.thumb } : {}), redo: c.to === 'failed' ? undefined : c.to, ...(c.run ? { run: c.run } : {}), ...(c.to === 'failed' ? { undone: true } : {}) }, { batch });
		if (!batch) emit();
		return true;
	});
}

/** Bring back what an undo took away. Several undos in a row can be redone one by one. */
export function redo(u: Change): Promise<boolean> {
	return queue(async () => {
		failure = '';
		if (u.undone || u.to !== 'undo' || !canRedo(u)) return false;
		const now = await backupNow(u.appid, u.kind);
		if (now === undefined) return fail('backup');
		if (!(await put(u.appid, u.kind, u.prev, now, false))) return false;
		u.undone = true;
		// a normal change again, so it can be undone like any other (but not fresh: older undos stay redoable)
		record({ appid: u.appid, kind: u.kind, to: u.redo || 'redo', prev: now, ...(u.thumb ? { thumb: u.thumb } : {}) });
		emit();
		return true;
	});
}

/** Show a saved copy ("" = Steam's own art). If that fails, what was there is put back. */
async function put(appid: number, kind: Kind, from: string, now: string, undoing: boolean): Promise<boolean> {
	try {
		if (from && kind === 4) await iconPut(appid, { backup: from });
		else if (from) {
			const img = await loadBackup(from);
			if (!img) return fail('missing');
			await setArt(appid, kind, img.b64, img.ext);
		} else await clearArt(appid, kind);
		markCustom(appid, kind, !!from);
		return true;
	} catch (e) {
		console.warn(TAG, 'could not put the artwork back', e);
		if (await restore(appid, kind, now)) return fail('steam');
		// what was there is gone from Steam: keep its copy named in the history so Undo can bring it back
		// (on a redo the undo stays redoable, so it can be tried again after this is undone)
		if (now) record({ appid, kind, to: 'failed', prev: now }, { fresh: undoing });
		return fail('restore');
	}
}

// One pass over the history per change: the newest live change and the newest live undo of every game and kind.
let idx: { ver: number; acct: string; chains: Map<string, Change[]>; change: Map<string, Change>; undo: Map<string, Change> } | undefined;
const key = (appid: number, kind: Kind) => `${appid}:${kind}`;
function index() {
	const a = acct();
	if (idx?.ver === ver && idx.acct === a) return idx;
	const chains = new Map<string, Change[]>();
	const change = new Map<string, Change>();
	const undoM = new Map<string, Change>();
	for (const c of getHistory()) {
		const k = key(c.appid, c.kind);
		const l = chains.get(k);
		if (l) l.push(c);
		else chains.set(k, [c]);
		if (c.undone) continue;
		if (c.to === 'undo') undoM.set(k, c);
		else change.set(k, c);
	}
	idx = { ver, acct: a, chains, change, undo: undoM };
	return idx;
}
const chain = (appid: number, kind: Kind) => index().chains.get(key(appid, kind)) ?? [];
/** What "Undo" acts on: the newest change of a game and kind that is not undone (undos themselves are redone, not undone). */
export const lastChange = (appid: number, kind: Kind) => index().change.get(key(appid, kind));
/** What "Redo" acts on: the newest undo that hasn't been redone, until you make a new change to that artwork. */
export const lastUndo = (appid: number, kind: Kind) => index().undo.get(key(appid, kind));
export const canUndo = (c: Change) => lastChange(c.appid, c.kind) === c;
export const canRedo = (c: Change) => lastUndo(c.appid, c.kind) === c;

// One long job at a time (collection run, Auto artwork, All to Steam, run undo, backup restore): they would mix
// their changes up. Single changes wait their turn in queue() as before.
let job = '';
export const currentJob = () => job;
export function takeJob(name: string) {
	if (job) return false;
	job = name;
	emit();
	return true;
}
export function dropJob(name: string) {
	if (job === name) job = '';
	emit();
}

let undoing = false;
export const undoingRun = () => undoing;
/** Undo every change of one collection run (newest first). */
export async function undoRun(run: number): Promise<number> {
	if (undoing || !takeJob('undo')) return 0;
	let n = 0;
	undoing = true;
	trimPaused = true;
	emit();
	try {
		const todo = getHistory().filter((c) => c.run === run && c.to !== 'undo' && canUndo(c)).reverse();
		for (const c of todo) if (canUndo(c) && (await undo(c, true))) n++;
	} finally {
		trimPaused = false;
		undoing = false;
		dropJob('undo');
	}
	await flushHistory();
	emit();
	return n;
}
let runsCache: { ver: number; acct: string; list: { run: number; count: number }[] } | undefined;
/** Collection runs that still have changes to undo, newest first. */
export const runs = () => {
	const a = acct();
	if (runsCache?.ver === ver && runsCache.acct === a) return runsCache.list;
	const m = new Map<number, number>();
	for (const c of index().change.values()) if (c.run) m.set(c.run, (m.get(c.run) ?? 0) + 1);
	const list = [...m.entries()].sort((x, y) => y[0] - x[0]).map(([run, count]) => ({ run, count }));
	runsCache = { ver, acct: a, list };
	return list;
};

// ---------------------------------------------------------------- Easy SteamGrid: take over its API key once

/** Easy SteamGrid keeps its key in Steam's own storage on this PC: reuse it so you don't have to paste it again. */
export async function importEasyGridKey(): Promise<boolean> {
	try {
		const cfg = parse(W.localStorage?.getItem('luthor112.steam-easygrid.config'));
		const k = typeof cfg?.api_key === 'string' ? cfg.api_key.trim() : '';
		if (k && !(await refreshKey()) && (await backend.sgSetKey(k).catch(() => false)) === true) {
			await refreshKey();
			return true;
		}
	} catch (e) {
		console.warn(TAG, 'could not read Easy SteamGrid\'s key', e);
	}
	return false;
}

/** Is there an Easy SteamGrid key on this PC to take over? */
export const easyGridHasKey = () => {
	try {
		return !!parse(W.localStorage?.getItem('luthor112.steam-easygrid.config'))?.api_key;
	} catch {
		return false;
	}
};

export const sgdbGameUrl = (g: Game) => `https://www.steamgriddb.com/game/${g.id}`;
export const openExternal = (url: string) => W.SteamClient?.URL?.ExecuteSteamURL?.(`steam://openurl_external/${url}`);

// ---------------------------------------------------------------- every kind at once, skipped games, presets

/** Every custom picture of a game back to Steam's own, as one run (one "Undo all" brings them back). */
export async function resetAll(appid: number): Promise<{ run: number; changed: number; failed: number; busy?: boolean }> {
	if (!takeJob('reset')) return { run: 0, changed: 0, failed: 0, busy: true };
	const run = Date.now();
	let changed = 0;
	let failed = 0;
	try {
		await customKinds(true);
		for (const k of ALL_KINDS) {
			if (!hasCustom(appid, k)) continue;
			if (await resetToSteam(appid, k, run)) {
				if (!resetNoop) changed++;
			} else failed++;
		}
	} finally {
		dropJob('reset');
	}
	await flushHistory();
	emit();
	return { run, changed, failed };
}

export const isExcluded = (appid: number) => settings.excluded.includes(appid);
export function setExcluded(appid: number, on: boolean) {
	const set = new Set(settings.excluded);
	if (on) set.add(appid);
	else set.delete(appid);
	return saveSettings({ ...settings, excluded: [...set] });
}

export interface PresetFile {
	appid: number;
	kind: Kind;
	file: string;
}
export interface Preset {
	id: string;
	name: string;
	at: number;
	account: string;
	/** made by itself (before a restore): only the newest few are kept */
	auto: boolean;
	size: number;
	files: PresetFile[];
}
const AUTO_KEEP = 5;

export async function listPresets(): Promise<Preset[] | undefined> {
	const raw = await backend.sgPresetList().catch(() => undefined);
	const arr = parse(raw);
	if (!Array.isArray(arr)) return undefined;
	const out: Preset[] = [];
	for (const x of arr) {
		const m = x?.m;
		if (!m || typeof x.id !== 'string') continue;
		const files = (Array.isArray(m.files) ? m.files : []).filter((f: any) => f && Number.isInteger(f.appid) && [0, 1, 2, 3, 4].includes(f.kind) && typeof f.file === 'string');
		out.push({ id: x.id, name: String(m.name || 'Backup'), at: Number(m.at) * 1000 || 0, account: String(m.account || ''), auto: !!m.auto, size: Number(x.size) || 0, files });
	}
	return out.sort((a, b) => b.at - a.at);
}

/** Copy every custom picture of this account into a new preset. */
export async function savePreset(name: string, auto = false): Promise<{ ok: boolean; count?: number; error?: string; id?: string }> {
	const a = acct();
	if (!a) return { ok: false, error: 'account' };
	const r = parse(await backend.sgPresetSave(a, [...name.trim()].slice(0, 80).join('') || 'Backup', auto).catch(() => '{"error":"call"}'));
	if (!r || r.error) return { ok: false, error: String(r?.error ?? 'failed') };
	return { ok: true, count: Number(r.count) || 0, id: String(r.id) };
}

/** Only the newest few automatic backups of this account are kept (your own named ones are never deleted by themselves). */
async function pruneAuto(keep: string[]) {
	const a = acct();
	const autos = ((await listPresets()) ?? []).filter((p) => p.auto && p.account === a);
	for (const p of autos.slice(AUTO_KEEP)) if (!keep.includes(p.id)) await backend.sgPresetDelete(p.id).catch(() => false);
}

export const deletePreset = async (id: string) => (await backend.sgPresetDelete(id).catch(() => false)) === true;

let restoring = false;
export const restoringPreset = () => restoring;
let lastRestore: { run: number; name: string } | undefined;
/** the newest restore that can still be undone (kept while the settings window is closed) */
export const lastRestoreRun = () => (lastRestore && runs().some((r) => r.run === lastRestore!.run) ? lastRestore : undefined);

export interface RestoreResult {
	run: number;
	changed: number;
	same: number;
	skipped: number;
	failed: number;
	/** a copy of the artwork as it was could be kept (else nothing was changed) */
	saved: boolean;
	busy?: boolean;
}
/**
 * Make this account's artwork look like the preset: its pictures go on (ones already the same are skipped), and other
 * custom pictures go back to Steam's. A copy of the artwork as it is now is saved first (an automatic backup), and the
 * whole restore is one run (Undo restore). If any picture of the preset couldn't be put on, nothing is cleared.
 */
export async function restorePreset(p: Preset, onStep?: (done: number, total: number) => void): Promise<RestoreResult> {
	const res: RestoreResult = { run: 0, changed: 0, same: 0, skipped: 0, failed: 0, saved: false };
	if (!takeJob('restore')) return { ...res, busy: true };
	restoring = true;
	trimPaused = true;
	emit();
	const run = Date.now();
	let before: string | undefined;
	try {
		await loadHistory();
		const now = await customKinds(true);
		const b = await savePreset(`Before restoring "${p.name}"`, true);
		res.saved = b.ok || b.error === 'none';
		before = b.id;
		// no copy of what is there now: change nothing
		if (!res.saved) return res;
		res.run = run;
		const a = acct();
		const want = new Map(p.files.map((f) => [`${f.appid}:${f.kind}`, f]));
		const clear: [number, Kind][] = [];
		for (const [id, kinds] of Object.entries(now)) for (const k of kinds ?? []) if (!want.has(`${id}:${k}`)) clear.push([Number(id), k as Kind]);
		const total = p.files.length + clear.length;
		let done = 0;
		for (const f of p.files) {
			onStep?.(++done, total);
			// a game that is no longer in the library: Steam may never answer for it
			if (!overview(f.appid)) {
				res.skipped++;
				continue;
			}
			if (hasCustom(f.appid, f.kind) && (await backend.sgPresetSame(a, String(f.appid), f.kind, p.id, f.file).catch(() => false)) === true) {
				res.same++;
				continue;
			}
			if (await change(f.appid, f.kind, { preset: p.id, file: f.file }, { to: 'preset' }, { quiet: true, run })) res.changed++;
			else {
				res.failed++;
				if (lastFailure() === 'history') break;
			}
		}
		// only once every picture of the backup is on: else clearing would leave less than either state
		if (!res.failed) {
			for (const [appid, k] of clear) {
				onStep?.(++done, total);
				if (!overview(appid)) continue;
				if (await resetToSteam(appid, k, run)) {
					if (!resetNoop) res.changed++;
				} else res.failed++;
				if (lastFailure() === 'history') break;
			}
		}
		if (res.changed) lastRestore = { run, name: p.name };
	} finally {
		trimPaused = false;
		restoring = false;
		dropJob('restore');
		emit();
	}
	await flushHistory();
	// old automatic backups go only now, never the one just restored or just made
	await pruneAuto([p.id, ...(before ? [before] : [])]);
	emit();
	return res;
}
