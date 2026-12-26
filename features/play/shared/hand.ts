// Playtime added by hand (another PC, offline, before tracking started). Pure helpers, no I/O.
// Steam's own numbers are never changed: these entries are kept in their own file (manual.json)
// and added on top wherever totals are shown.

export interface HandEntry {
	/** stable id, for edit / remove */
	id: string;
	appid: number;
	/** seconds; negative = take time away */
	sec: number;
	/** "YYYY-MM-DD" (the day it was played) or undefined: then it only counts in all-time totals */
	date?: string;
	note?: string;
	/** when it was added (ms) */
	at: number;
	/** fields this version doesn't know (from a newer version): written back as they were */
	x?: Record<string, unknown>;
}

export interface HandFile {
	v: 1;
	items: HandEntry[];
	/** entries this version can't read: kept and written back as they were */
	rest?: unknown[];
	/** other top-level fields: written back as they were */
	extra?: Record<string, unknown>;
	/** saved by a newer version (v > 1): read only, never written over */
	newer?: boolean;
}

const KNOWN = new Set(['id', 'appid', 'sec', 'date', 'note', 'at']);

/** most one entry may add or take away (100 000 hours) */
export const HAND_MAX = 100000 * 3600;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export const emptyHand = (): HandFile => ({ v: 1, items: [] });

/** A valid calendar day "YYYY-MM-DD" (not 2026-02-31). */
export function validDay(k: unknown): k is string {
	if (typeof k !== 'string' || !DAY_RE.test(k)) return false;
	const [y, m, d] = k.split('-').map(Number);
	const t = new Date(y, m - 1, d);
	return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d && y >= 1990;
}

/**
 * Old or damaged files load with defaults. Entries and fields this version can't use are kept
 * aside and written back unchanged (see serializeHand), never dropped.
 */
export function normalizeHand(raw: any): HandFile {
	const out = emptyHand();
	if (!raw || typeof raw !== 'object' || !Array.isArray(raw.items)) return out;
	if (typeof raw.v === 'number' && raw.v > 1) out.newer = true;
	const extra: Record<string, unknown> = {};
	for (const [k, v] of Object.entries(raw)) if (k !== 'v' && k !== 'items') extra[k] = v;
	if (Object.keys(extra).length) out.extra = extra;
	const rest: unknown[] = [];
	const seen = new Set<string>();
	for (const e of raw.items) {
		if (!e || typeof e !== 'object' || Array.isArray(e)) {
			rest.push(e);
			continue;
		}
		const appid = Number(e.appid);
		const sec = Number(e.sec);
		if (!Number.isInteger(appid) || appid <= 0 || !Number.isFinite(sec) || sec === 0 || Math.abs(sec) > HAND_MAX) {
			rest.push(e);
			continue;
		}
		let id = typeof e.id === 'string' && e.id ? e.id.slice(0, 40) : '';
		if (!id || seen.has(id)) id = newId(out.items.length);
		seen.add(id);
		const entry: HandEntry = { id, appid, sec: Math.round(sec), at: Number.isFinite(Number(e.at)) && Number(e.at) > 0 ? Number(e.at) : 0 };
		if (validDay(e.date)) entry.date = e.date;
		if (typeof e.note === 'string' && e.note.trim()) entry.note = e.note.trim().slice(0, 200);
		const x: Record<string, unknown> = {};
		for (const [k, v] of Object.entries(e)) if (!KNOWN.has(k)) x[k] = v;
		if (Object.keys(x).length) entry.x = x;
		out.items.push(entry);
	}
	if (rest.length) out.rest = rest;
	return out;
}

/** What is written to manual.json: known entries, plus everything kept aside, unchanged. */
export function serializeHand(f: HandFile): Record<string, unknown> {
	return {
		...(f.extra ?? {}),
		v: 1,
		items: [...f.items.map(({ x, ...e }) => ({ ...(x ?? {}), ...e })), ...(f.rest ?? [])],
	};
}

// ---- picking a game by name (any language) ----

/** Names compared Unicode-aware: case and extra spaces ignored, letters of every script kept. */
export const gameKey = (s: string) =>
	String(s ?? '')
		.replace(/[™®©]/g, '') // before NFKC, which would turn ™ into "TM"
		.normalize('NFKC')
		.toLowerCase()
		.replace(/\s+/g, ' ')
		.trim();

/** The text the form shows for a game: its name, plus "(#appid)" when another game has the same name. */
export interface Picker {
	/** label -> appid, keyed by gameKey(label) */
	map: Map<string, number>;
	/** label shown for each appid */
	label: Map<number, string>;
	/** labels for the suggestion list, sorted */
	list: string[];
}

export function buildPicker(apps: readonly { appid: number; name: string }[]): Picker {
	const count = new Map<string, number>();
	for (const a of apps) count.set(gameKey(a.name), (count.get(gameKey(a.name)) ?? 0) + 1);
	const map = new Map<string, number>();
	const label = new Map<number, string>();
	for (const a of apps) {
		if (!a.appid || label.has(a.appid) || !gameKey(a.name)) continue;
		const l = (count.get(gameKey(a.name)) ?? 0) > 1 ? `${a.name.trim()} (#${a.appid})` : a.name.trim();
		label.set(a.appid, l);
		map.set(gameKey(l), a.appid);
	}
	return { map, label, list: [...label.values()].sort((a, b) => a.localeCompare(b)) };
}

/**
 * The game the user means. "#123" (or "Name (#123)") is an app id; anything else must match a
 * name exactly (names shared by several games need their "(#appid)"). Digits alone are a name.
 */
export function resolveGame(text: string, p: Picker): number | undefined {
	const t = String(text ?? '').trim();
	const id = t.match(/^#\s*(\d{1,10})$/) ?? t.match(/\(#(\d{1,10})\)$/);
	if (id) return Number(id[1]) || undefined;
	return p.map.get(gameKey(t));
}

let idCount = 0;
export const newId = (salt = 0) => `h${Date.now().toString(36)}${(idCount++ + salt).toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

/**
 * "2h 30m", "2h", "90m", "1.5" or "1,5" (hours), "2:30" (h:mm), "-3h" (take away). undefined = not understood.
 */
export function parseAmount(text: string): number | undefined {
	let t = String(text ?? '')
		.trim()
		.toLowerCase()
		// Arabic-Indic and Persian digits, Arabic decimal point
		.replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x660))
		.replace(/[\u06f0-\u06f9]/g, (c) => String(c.charCodeAt(0) - 0x6f0))
		.replace(/\u066b/g, '.')
		.replace(/[−–]/g, '-');
	if (!t) return undefined;
	let sign = 1;
	if (t[0] === '-' || t[0] === '+') {
		if (t[0] === '-') sign = -1;
		t = t.slice(1).trim();
	}
	let sec: number | undefined;
	let m: RegExpMatchArray | null;
	if ((m = t.match(/^(\d+):([0-5]?\d)$/))) sec = Number(m[1]) * 3600 + Number(m[2]) * 60;
	else if ((m = t.match(/^(\d+(?:[.,]\d+)?)$/))) sec = Number(m[1].replace(',', '.')) * 3600;
	else if ((m = t.match(/^(?:(\d+(?:[.,]\d+)?)\s*(?:h|hr|hrs|hour|hours))?\s*(?:(\d+)\s*(?:m|min|mins|minute|minutes))?$/)) && (m[1] || m[2]))
		sec = (m[1] ? Number(m[1].replace(',', '.')) * 3600 : 0) + (m[2] ? Number(m[2]) * 60 : 0);
	if (sec === undefined || !Number.isFinite(sec)) return undefined;
	sec = Math.round(sec / 60) * 60; // whole minutes
	if (!sec || sec > HAND_MAX) return undefined;
	return sign * sec;
}

/** Seconds -> "2h 30m" / "45m", with a sign for negative values (for edit boxes). */
export function amountText(sec: number): string {
	const m = Math.round(Math.abs(sec) / 60);
	const h = Math.floor(m / 60);
	const r = m % 60;
	const txt = h && r ? `${h}h ${r}m` : h ? `${h}h` : `${r}m`;
	return sec < 0 ? `-${txt}` : txt;
}

/** All time added by hand for one game (can be negative). */
export function handTotal(items: readonly HandEntry[], appid: number): number {
	let s = 0;
	for (const e of items) if (e.appid === appid) s += e.sec;
	return s;
}

/** Time added by hand for one game on days in [fromKey, toKey) (dated entries only). */
export function handIn(items: readonly HandEntry[], appid: number, fromKey: string, toKey: string): number {
	let s = 0;
	for (const e of items) if (e.appid === appid && e.date && e.date >= fromKey && e.date < toKey) s += e.sec;
	return s;
}

/** The earliest dated entry ("YYYY-MM-DD"), so the charts can go back that far. */
export function earliestHandDay(items: readonly HandEntry[]): string | undefined {
	let k: string | undefined;
	for (const e of items) if (e.date && (!k || e.date < k)) k = e.date;
	return k;
}

/** Newest first: dated entries by day, then by when they were added. */
export function sortHand(items: readonly HandEntry[]): HandEntry[] {
	return [...items].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || b.at - a.at);
}
