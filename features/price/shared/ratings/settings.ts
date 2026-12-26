// User settings for Game Ratings & HLTB. Saved as a small JSON file by the backend.

export type ItemId = 'mine' | 'metacritic' | 'metauser' | 'opencritic' | 'steam' | 'hltbStory' | 'hltbExtras' | 'hltbComplete';

export const ITEMS: { id: ItemId; label: string; group: 'ratings' | 'hltb' }[] = [
	{ id: 'mine', label: 'Your own score (click to rate)', group: 'ratings' },
	{ id: 'metacritic', label: 'Metacritic critic score', group: 'ratings' },
	{ id: 'metauser', label: 'Metacritic user score', group: 'ratings' },
	{ id: 'opencritic', label: 'OpenCritic score', group: 'ratings' },
	{ id: 'steam', label: 'Steam reviews (all time)', group: 'ratings' },
	{ id: 'hltbStory', label: 'HowLongToBeat: Main story', group: 'hltb' },
	{ id: 'hltbExtras', label: 'HowLongToBeat: Main + extras', group: 'hltb' },
	{ id: 'hltbComplete', label: 'HowLongToBeat: Completionist', group: 'hltb' },
];

export type Placement = 'achievements' | 'sidebar' | 'header' | 'description' | 'joinBottom' | 'joinTop' | 'joinSide';
export type Look = 'steam' | 'rings' | 'compact';

export interface Settings {
	items: { id: ItemId; on: boolean }[];
	placement: Placement;
	look: Look;
	/** colour scores green / yellow / red */
	colors: boolean;
	/** show HLTB as hours + minutes ("12h 30m") instead of rounded hours */
	exactTimes: boolean;
	/** make each score open its source site */
	links: boolean;
	cacheHours: number;
	/** the Steam Library has its own, separate settings */
	lib: LibSettings;
}

export type LibPlacement = 'playbar' | 'sideTop' | 'sideBottom' | 'topRight' | 'topLeft' | 'bottomLeft' | 'bottomRight' | 'off';
export const LIB_PLACEMENTS: [LibPlacement, string][] = [
	['playbar', "In Steam's own info bar (next to Play time)"],
	['sideTop', 'Right column, top'],
	['sideBottom', 'Right column, at the bottom'],
	['topRight', 'On the header image: top right'],
	['topLeft', 'On the header image: top left'],
	['bottomRight', 'On the header image: bottom right'],
	['bottomLeft', 'On the header image: bottom left'],
	['off', "Don't show in the Library"],
];

export interface LibSettings {
	placement: LibPlacement;
	items: { id: ItemId; on: boolean }[];
	colors: boolean;
	exactTimes: boolean;
	links: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
	items: ITEMS.map((i) => ({ id: i.id, on: true })),
	placement: 'sidebar',
	look: 'steam',
	colors: true,
	exactTimes: false,
	links: true,
	cacheHours: 24,
	lib: { placement: 'sideTop', items: ITEMS.map((i) => ({ id: i.id, on: true })), colors: true, exactTimes: false, links: true },
};

function normItems(raw: any): Settings['items'] {
	const known = new Set(ITEMS.map((x) => x.id));
	const seen = new Set<string>();
	const list: Settings['items'] = [];
	for (const it of Array.isArray(raw) ? raw : []) {
		if (it && known.has(it.id) && !seen.has(it.id)) {
			seen.add(it.id);
			list.push({ id: it.id, on: !!it.on });
		}
	}
	for (const d of ITEMS) if (!seen.has(d.id)) list.push({ id: d.id, on: true });
	return list;
}

export function normalizeSettings(raw: any): Settings {
	const s: Settings = { ...DEFAULT_SETTINGS, ...(raw && typeof raw === 'object' ? raw : {}) };
	s.items = normItems(s.items);
	if (!['achievements', 'sidebar', 'header', 'description', 'joinBottom', 'joinTop', 'joinSide'].includes(s.placement)) s.placement = 'sidebar';
	if (!['steam', 'rings', 'compact'].includes(s.look)) s.look = 'steam';
	s.colors = s.colors !== false;
	s.exactTimes = !!s.exactTimes;
	s.links = s.links !== false;
	s.cacheHours = Math.min(168, Math.max(1, Number(s.cacheHours) || 24));
	const l: any = s.lib && typeof s.lib === 'object' ? s.lib : {};
	// older versions had a single "library" corner setting
	const old = (raw as any)?.library;
	let placement = l.placement ?? old ?? 'sideTop';
	if (!LIB_PLACEMENTS.some(([id]) => id === placement)) placement = 'sideTop';
	s.lib = { placement, items: normItems(l.items ?? s.items), colors: l.colors !== false, exactTimes: !!l.exactTimes, links: l.links !== false };
	delete (s as any).library;
	return s;
}
