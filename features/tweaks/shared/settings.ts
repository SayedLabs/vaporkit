// Library Tweaks settings. Kept in Steam's own browser storage (no file), like Size on Disk and Library Load More.
// Everything that hides or changes a part of Steam is off until you turn it on.

export type Start = 'off' | 'last' | 'game';
export type Shortcuts = 'off' | 'missing' | 'all';
export interface Link {
	name: string;
	url: string;
	on: boolean;
}

export interface Settings {
	/** hide the What's New shelf on the Library's home */
	hideNews: boolean;
	/** hide "Would you recommend this game to other players?" on game pages */
	hideReview: boolean;
	/** what the Library shows the first time it is opened after Steam starts */
	start: Start;
	startApp: number;
	startName: string;
	/** width of the game list on the left in px, 0 = Steam's own */
	listWidth: number;
	/** open the game details panel (the i button) by itself */
	openDetails: boolean;
	/** "Restart Steam" in the Steam menu */
	restartItem: boolean;
	/** links in a game's right-click menu */
	links: Link[];
	linkWhere: 'steam' | 'browser';
	/** right-click the download bar at the bottom for its own menu */
	downloadMenu: boolean;
	/** save button on Community Hub pictures */
	saveShots: boolean;
	/** non-Steam games shown as not installed */
	shortcuts: Shortcuts;
}

/** Ready-made links to pick from. */
export const READY: Omit<Link, 'on'>[] = [
	{ name: 'SteamDB', url: 'https://steamdb.info/app/<APPID>/' },
	{ name: 'PCGamingWiki', url: 'https://www.pcgamingwiki.com/api/appid.php?appid=<APPID>' },
	{ name: 'ProtonDB', url: 'https://www.protondb.com/app/<APPID>' },
	{ name: 'SteamGridDB', url: 'https://www.steamgriddb.com/steam/<APPID>' },
	{ name: 'Nexus Mods', url: 'https://www.nexusmods.com/search/?gsearch=<NAME>' },
	{ name: 'YouTube', url: 'https://www.youtube.com/results?search_query=<NAME>' },
	{ name: 'Reddit', url: 'https://www.reddit.com/search/?q=<NAME>' },
];

export const MAX_LINKS = 8;
export const WIDTHS = [0, 180, 220, 260, 300, 360, 420, 500];

export const DEFAULTS: Settings = {
	hideNews: false,
	hideReview: false,
	start: 'off',
	startApp: 0,
	startName: '',
	listWidth: 0,
	openDetails: false,
	restartItem: true,
	links: READY.slice(0, 2).map((l) => ({ ...l, on: true })),
	linkWhere: 'steam',
	downloadMenu: true,
	saveShots: true,
	shortcuts: 'off',
};

export const KEY = 'sayedlabs.libraryTweaks.settings';
/** where the Steam Librarian plugin keeps its settings (read once, never changed) */
export const OLD_KEY = 'luthor112.steam-librarian.config';

/** A link may only open a web page, or a page inside Steam (never steam://run, uninstall and the like). */
export const goodUrl = (u: string) => /^(https?:\/\/[^\s/]|steam:\/\/(openurl|openurl_external|store|nav|url|advertise)\/)\S*$/i.test(u.replace(/<(APPID|NAME|NAME_HYPHEN|NAME_UNDER)>/g, 'x'));

/** Puts the game into a link. */
export function fillUrl(url: string, appid: number, name: string): string {
	const v: Record<string, string> = {
		APPID: String(appid),
		NAME: encodeURIComponent(name),
		NAME_HYPHEN: encodeURIComponent(name.trim().replace(/\s+/g, '-')),
		NAME_UNDER: encodeURIComponent(name.trim().replace(/\s+/g, '_')),
	};
	return url.replace(/<(APPID|NAME_HYPHEN|NAME_UNDER|NAME)>/g, (_, k) => v[k]);
}

const oneOf = <T,>(v: unknown, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d);
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);

export function normalize(raw: any): Settings {
	const r = raw && typeof raw === 'object' ? raw : {};
	const app = Number(r.startApp);
	const width = Number(r.listWidth);
	return {
		hideNews: bool(r.hideNews, DEFAULTS.hideNews),
		hideReview: bool(r.hideReview, DEFAULTS.hideReview),
		start: oneOf(r.start, ['off', 'last', 'game'] as const, 'off'),
		startApp: Number.isInteger(app) && app > 0 ? app : 0,
		startName: text(r.startName, 200),
		listWidth: Number.isFinite(width) && width >= 60 ? Math.min(800, Math.round(width)) : 0,
		openDetails: bool(r.openDetails, DEFAULTS.openDetails),
		restartItem: bool(r.restartItem, DEFAULTS.restartItem),
		links: Array.isArray(r.links)
			? r.links
					.map((l: any) => ({ name: text(l?.name, 40), url: text(l?.url, 500), on: l?.on !== false }))
					.filter((l: Link) => l.name && goodUrl(l.url))
					.slice(0, MAX_LINKS)
			: DEFAULTS.links.map((l) => ({ ...l })),
		linkWhere: oneOf(r.linkWhere, ['steam', 'browser'] as const, 'steam'),
		downloadMenu: bool(r.downloadMenu, DEFAULTS.downloadMenu),
		saveShots: bool(r.saveShots, DEFAULTS.saveShots),
		shortcuts: oneOf(r.shortcuts, ['off', 'missing', 'all'] as const, 'off'),
	};
}

/** Steam Librarian's own settings, turned into ours. Commands (not web links) are left out: Vaporkit never runs programs. */
export function fromLibrarian(o: any, findApp: (name: string) => number): Settings {
	const links: Link[] = [];
	const parts = String(o?.extra_options_str ?? '').split(';');
	for (let i = 0; i + 1 < parts.length; i += 2) links.push({ name: parts[i], url: parts[i + 1].trim(), on: true });
	const width = /^\s*(\d+)\s*px\s*$/.exec(String(o?.library_size ?? ''));
	const name = text(o?.autoselect, 200);
	const app = name ? findApp(name) : 0;
	return normalize({
		hideNews: o?.remove_news === true,
		hideReview: o?.remove_review_ask === true,
		start: app ? 'game' : 'off',
		startApp: app,
		startName: app ? name : '',
		listWidth: width ? Number(width[1]) : 0,
		openDetails: o?.open_details === true,
		restartItem: o?.restart_menu === true,
		links,
		shortcuts: o?.mark_shortcuts_offline === true ? 'all' : o?.check_shortcuts_exist === true ? 'missing' : 'off',
	});
}

let cur: Settings | undefined;
const subs = new Set<() => void>();

function read(key: string): any {
	try {
		return JSON.parse(window.localStorage.getItem(key) || 'null') ?? undefined;
	} catch {
		return undefined;
	}
}

export const current = (): Settings => (cur ??= normalize(read(KEY)));
/** Were these settings ever saved here? */
export const saved = () => read(KEY) !== undefined;
export const librarian = () => read(OLD_KEY);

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
