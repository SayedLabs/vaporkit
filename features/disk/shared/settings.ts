// Size on Disk settings. Kept in Steam's own browser storage (no file, no backend work), like Library Load More.

export interface Settings {
	/** count DLC, Workshop items and shader cache in the number (Steam's "Size on disk" does) */
	extras: boolean;
	/** measure the folders of non-Steam games (shortcuts) */
	shortcuts: boolean;
}

export const DEFAULTS: Settings = { extras: true, shortcuts: true };
const KEY = 'sayedlabs.sizeOnDisk.settings';

export function normalize(raw: any): Settings {
	const r = raw && typeof raw === 'object' ? raw : {};
	return { extras: r.extras !== false, shortcuts: r.shortcuts !== false };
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
