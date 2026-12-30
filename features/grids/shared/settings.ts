// SteamGrid Artwork: kinds of artwork, settings and their defaults.

/** Steam's own numbers for custom artwork (SteamClient.Apps.SetCustomArtworkForApp). */
export type Kind = 0 | 1 | 2 | 3 | 4;
/** the kinds Steam itself sets (SetCustomArtworkForApp); 4 (icon) is written to Steam's files by the backend */
export const STEAM_KINDS: Kind[] = [0, 1, 2, 3];
export const ALL_KINDS: Kind[] = [0, 1, 2, 3, 4];
export const isKind = (k: unknown): k is Kind => k === 0 || k === 1 || k === 2 || k === 3 || k === 4;

export interface KindInfo {
	kind: Kind;
	name: string;
	/** SteamGridDB API collection */
	api: 'grids' | 'heroes' | 'logos' | 'icons';
	/** sizes asked for (empty = every size) */
	dims: string;
	/** tile aspect ratio in the picker (width / height) */
	ratio: number;
	/** where Steam shows it, one line */
	where: string;
	styles: [string, string][];
	/** sizes you can pick in the picker's filters (SteamGridDB's own list); empty = no size filter */
	sizes: [string, string][];
	/** file types SteamGridDB has for this kind */
	mimes: [string, string][];
}

const IMG_MIMES: [string, string][] = [
	['image/png', 'PNG'],
	['image/jpeg', 'JPEG'],
	['image/webp', 'WebP'],
];
const COVER_SIZES: [string, string][] = [
	['600x900', '600 × 900 (Steam)'],
	['660x930', '660 × 930'],
	['342x482', '342 × 482'],
	['512x512', '512 × 512 (square)'],
	['1024x1024', '1024 × 1024 (square)'],
];

const GRID_STYLES: [string, string][] = [
	['alternate', 'Alternate'],
	['white_logo', 'White logo'],
	['no_logo', 'No logo'],
	['blurred', 'Blurred'],
	['material', 'Minimal'],
];

// Order in the picker: what people change most first.
export const KINDS: KindInfo[] = [
	{ kind: 0, name: 'Cover', api: 'grids', dims: '600x900,342x482,660x930,512x512,1024x1024', ratio: 2 / 3, where: 'The tall picture on shelves and in the game grid.', styles: GRID_STYLES, sizes: COVER_SIZES, mimes: IMG_MIMES },
	{ kind: 1, name: 'Background', api: 'heroes', dims: '', ratio: 96 / 31, where: "The wide picture at the top of the game's page.", styles: [
		['alternate', 'Alternate'],
		['blurred', 'Blurred'],
		['material', 'Minimal'],
	], sizes: [
		['1920x620', '1920 × 620 (Steam)'],
		['3840x1240', '3840 × 1240'],
		['1600x650', '1600 × 650'],
	], mimes: IMG_MIMES },
	{ kind: 2, name: 'Logo', api: 'logos', dims: '', ratio: 2, where: "The game's name drawn over the background.", styles: [
		['official', 'Official'],
		['white', 'White'],
		['black', 'Black'],
		['custom', 'Custom'],
	], sizes: [], mimes: [
		['image/png', 'PNG'],
		['image/webp', 'WebP'],
	] },
	{ kind: 3, name: 'Wide cover', api: 'grids', dims: '460x215,920x430', ratio: 92 / 43, where: 'The wide picture in Recent games and some shelves.', styles: GRID_STYLES, sizes: [
		['920x430', '920 × 430 (Steam)'],
		['460x215', '460 × 215'],
	], mimes: IMG_MIMES },
	// Steam only reads PNG/JPEG icons; SteamGridDB's .ico files are left out
	{ kind: 4, name: 'Icon', api: 'icons', dims: '', ratio: 1, where: "The small picture next to the game's name in the game list.", styles: [
		['official', 'Official'],
		['custom', 'Custom'],
	], sizes: [], mimes: [['image/png', 'PNG']] },
];

export const kindInfo = (k: Kind) => KINDS.find((x) => x.kind === k)!;

export type Sort = 'score' | 'new';
export type Motion = 'all' | 'static' | 'animated';
/** a SteamGridDB tag (adult, joke, flashing): leave out, include, or show only those */
export type Tag = 'hide' | 'show' | 'only';

export interface Settings {
	v: 1;
	/** the Artwork button on a game's header picture in the Library */
	heroButton: boolean;
	/** "SteamGrid Artwork…" in a game's right-click menu in the Library */
	menu: boolean;
	/** double-click the header picture to open the picker */
	dblclick: boolean;
	/** show animated pictures (they only move while you point at them) */
	animated: boolean;
	/** adult-only art */
	nsfw: boolean;
	/** joke art */
	humor: boolean;
	/** art with fast flashing */
	epilepsy: boolean;
	sort: Sort;
	/** collection fill: which kinds */
	bulkKinds: Kind[];
	/** collection fill: leave games that already have custom art of that kind alone */
	skipCustom: boolean;
	/** collection fill: take an animated picture when there is one */
	preferAnimated: boolean;
	/** collection fill: last collection chosen */
	bulkCollection: string;
	/** Easy SteamGrid's key and matches were looked at once */
	imported: boolean;
	/** keep a Steam collection of every game with custom artwork (shows in the shelf menu) */
	shelf: boolean;
	/** that collection's id, so a rename doesn't make a second one */
	shelfId: string;
	/** the games this PC had in that collection at its last sync: only these are ever taken out again
	 *  (the collection is shared by every PC of the account, custom artwork is not) */
	shelfMine: number[];
	/** the same two for each Steam account on this PC (by its short id); the two above are what an older version wrote */
	shelfBy: Record<string, { id: string; mine: number[] }>;
	/** tighter rows in the Library's shelf menu (Steam's own list, only its look) */
	compactShelf: boolean;
	/** games left alone by collection runs (Auto artwork on the game itself still works) */
	excluded: number[];
	/** the Library game page's header picture: 0 = Steam's own height, 1 = taller, 2 = tallest */
	heroHeight: 0 | 1 | 2;
	/** "Auto artwork" in a game's right-click menu (with SteamGrid Artwork…) */
	menuAuto: boolean;
	/** the "Auto artwork" button in the artwork window */
	pickerAuto: boolean;
	/** the picker's filters, kept until changed or reset (style, size and file type per kind) */
	filters: SavedFilters;
}

export interface KindFilters {
	style: string;
	size: string;
	mime: string;
}
export interface SavedFilters {
	motion: Motion;
	/** '' = follow the Adult/Joke/Flashing settings */
	nsfw: Tag | '';
	humor: Tag | '';
	epilepsy: Tag | '';
	kinds: Record<string, KindFilters>;
}
export const NO_FILTERS: SavedFilters = { motion: 'all', nsfw: '', humor: '', epilepsy: '', kinds: {} };
const tagOrNone = (v: unknown): Tag | '' => (v === 'hide' || v === 'show' || v === 'only' ? v : '');
const pick = (v: unknown, list: [string, string][]) => (typeof v === 'string' && list.some(([k]) => k === v) ? v : '');
export function normalizeFilters(raw: any): SavedFilters {
	const r = raw && typeof raw === 'object' ? raw : {};
	const kinds: Record<string, KindFilters> = {};
	for (const info of KINDS) {
		const k = r.kinds?.[String(info.kind)];
		if (!k || typeof k !== 'object') continue;
		const f = { style: pick(k.style, info.styles), size: pick(k.size, info.sizes), mime: pick(k.mime, info.mimes) };
		if (f.style || f.size || f.mime) kinds[String(info.kind)] = f;
	}
	return {
		motion: r.motion === 'static' || r.motion === 'animated' ? r.motion : 'all',
		nsfw: tagOrNone(r.nsfw),
		humor: tagOrNone(r.humor),
		epilepsy: tagOrNone(r.epilepsy),
		kinds,
	};
}

export const DEFAULTS: Settings = {
	v: 1,
	heroButton: true,
	menu: true,
	dblclick: true,
	animated: true,
	nsfw: false,
	humor: true,
	epilepsy: true,
	sort: 'score',
	bulkKinds: [0, 1, 2, 3],
	skipCustom: true,
	preferAnimated: false,
	bulkCollection: 'type-games',
	imported: false,
	shelf: false,
	shelfId: '',
	shelfMine: [],
	shelfBy: {},
	compactShelf: false,
	filters: NO_FILTERS,
	excluded: [],
	heroHeight: 0,
	menuAuto: true,
	pickerAuto: true,
};

const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);

const appIds = (v: unknown): number[] => (Array.isArray(v) ? [...new Set((v as unknown[]).filter((n): n is number => typeof n === 'number' && Number.isInteger(n) && n > 0))].slice(0, 50000) : []);
export function normalize(raw: any): Settings {
	const r = raw && typeof raw === 'object' ? raw : {};
	const kinds = Array.isArray(r.bulkKinds) ? (r.bulkKinds.filter(isKind) as Kind[]) : DEFAULTS.bulkKinds;
	return {
		v: 1,
		heroButton: bool(r.heroButton, DEFAULTS.heroButton),
		menu: bool(r.menu, DEFAULTS.menu),
		dblclick: bool(r.dblclick, DEFAULTS.dblclick),
		animated: bool(r.animated, DEFAULTS.animated),
		nsfw: bool(r.nsfw, DEFAULTS.nsfw),
		humor: bool(r.humor, DEFAULTS.humor),
		epilepsy: bool(r.epilepsy, DEFAULTS.epilepsy),
		sort: r.sort === 'new' ? 'new' : 'score',
		bulkKinds: [...new Set(kinds)],
		skipCustom: bool(r.skipCustom, DEFAULTS.skipCustom),
		preferAnimated: bool(r.preferAnimated, DEFAULTS.preferAnimated),
		bulkCollection: typeof r.bulkCollection === 'string' && r.bulkCollection.length < 200 ? r.bulkCollection : DEFAULTS.bulkCollection,
		imported: bool(r.imported, false),
		// off for new installs; an install from before that default changed keeps the collection it already made
		shelf: bool(r.shelf, typeof r.shelfId === 'string' && r.shelfId !== '' ? true : DEFAULTS.shelf),
		shelfId: typeof r.shelfId === 'string' && r.shelfId.length < 100 ? r.shelfId : '',
		shelfMine: appIds(r.shelfMine),
		shelfBy: Object.fromEntries(
			Object.entries<any>(r.shelfBy && typeof r.shelfBy === 'object' && !Array.isArray(r.shelfBy) ? r.shelfBy : {})
				.filter(([k, x]) => /^\d{1,20}$/.test(k) && typeof x?.id === 'string' && x.id.length < 100)
				.map(([k, x]) => [k, { id: x.id, mine: appIds(x.mine) }]),
		),
		compactShelf: bool(r.compactShelf, DEFAULTS.compactShelf),
		filters: normalizeFilters(r.filters),
		excluded: Array.isArray(r.excluded) ? [...new Set((r.excluded as unknown[]).filter((n): n is number => typeof n === 'number' && Number.isInteger(n) && n > 0))].slice(0, 20000) : [],
		heroHeight: r.heroHeight === 1 || r.heroHeight === 2 ? r.heroHeight : 0,
		menuAuto: bool(r.menuAuto, DEFAULTS.menuAuto),
		pickerAuto: bool(r.pickerAuto, DEFAULTS.pickerAuto),
	};
}

/** One change made to a game's artwork, so it can be undone. */
export interface Change {
	appid: number;
	kind: Kind;
	at: number;
	/** what it was changed to: a picture's address, "steam" (Steam's own), "undo" (an undo) or "failed" (Steam refused it, old art kept) */
	to: string;
	/** small preview of the new picture */
	thumb?: string;
	/** backup file of the custom picture it replaced; "" = it was Steam's own artwork */
	prev: string;
	/** set once it has been undone */
	undone?: boolean;
	/** Steam account (short id) it was made on */
	account?: string;
	/** collection run it belongs to (its start time) */
	run?: number;
	/** for an undo: what the undone change had put there (so a redo can say what it brings back) */
	redo?: string;
}

export const HISTORY_MAX = 1000;
export const HISTORY_HARD_MAX = 10000;
