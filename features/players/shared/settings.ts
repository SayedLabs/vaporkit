// Player Count settings. Kept in Steam's own browser storage (no file, no backend work), like Size on Disk.

export interface Settings {
	/** ask Steam again after this many minutes while the game's page stays open */
	minutes: number;
	/** clicking the stat opens the game's player chart on SteamDB */
	chart: boolean;
}

export const MINUTES = [1, 2, 5, 10, 30];
export const DEFAULTS: Settings = { minutes: 5, chart: true };
const KEY = 'sayedlabs.playerCount.settings';

export function normalize(raw: any): Settings {
	const r = raw && typeof raw === 'object' ? raw : {};
	return { minutes: MINUTES.includes(r.minutes) ? r.minutes : DEFAULTS.minutes, chart: r.chart !== false };
}

let cur: Settings | undefined;
const subs = new Set<() => void>();

export function current(): Settings {
	if (!cur) {
		try {
			cur = normalize(JSON.parse(window.localStorage.getItem(KEY) || 'null'));
		} catch {
			cur = { ...DEFAULTS };
		}
	}
	return cur;
}

export function save(s: Settings) {
	cur = normalize(s);
	try {
		window.localStorage.setItem(KEY, JSON.stringify(cur));
	} catch {}
	subs.forEach((f) => f());
}

export function onSettings(f: () => void) {
	subs.add(f);
	return () => {
		subs.delete(f);
	};
}
