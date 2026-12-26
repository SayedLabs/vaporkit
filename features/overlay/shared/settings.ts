// In-game Overlay settings. Kept in Steam's own browser storage (no file, no backend work), like Game Facts.

export type AchSort = 'easy' | 'rare' | 'steam';
export const ACH_SORTS: { id: AchSort; label: string }[] = [
	{ id: 'easy', label: 'Easiest first' },
	{ id: 'rare', label: 'Rarest first' },
	{ id: 'steam', label: "Steam's order" },
];
export type Side = 'right' | 'left';

export interface Settings {
	notes: boolean;
	ach: boolean;
	sort: AchSort;
	side: Side;
	/** open the panel by itself every time the overlay opens */
	open: boolean;
}

export const DEFAULTS: Settings = { notes: true, ach: true, sort: 'easy', side: 'right', open: false };
const KEY = 'sayedlabs.overlay.settings';

export function normalize(raw: any): Settings {
	const r = raw && typeof raw === 'object' ? raw : {};
	return {
		notes: r.notes !== false,
		ach: r.ach !== false,
		sort: ACH_SORTS.some((s) => s.id === r.sort) ? r.sort : DEFAULTS.sort,
		side: r.side === 'left' ? 'left' : 'right',
		open: r.open === true,
	};
}

let cur: Settings | undefined;
const subs = new Set<() => void>();

export function current(): Settings {
	if (!cur) {
		try {
			cur = normalize(JSON.parse(window.localStorage.getItem(KEY) || 'null'));
		} catch {
			cur = normalize(undefined);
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
