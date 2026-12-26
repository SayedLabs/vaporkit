import { DEFAULT_THEME, normalizeTheme, Theme } from './theme';
import type { GroupSort } from './groups';

export type Placement = 'sideTop' | 'sideBottom' | 'off';
export type SectionId = 'summary' | 'groups' | 'easiest' | 'rarestLeft' | 'rarestOwned' | 'recent' | 'guides';
export type Hidden = 'hide' | 'hover' | 'show';
export type ClickAction = 'steamGuides' | 'youtube' | 'google' | 'none';
export type OpenIn = 'steam' | 'browser';
export type LinkId = 'steamGuides' | 'steamHunters' | 'youtube';

export const PLACEMENTS: [Placement, string][] = [
	['sideTop', 'Right column, top'],
	['sideBottom', 'Right column, bottom'],
	['off', 'Off'],
];

export const SECTIONS: { id: SectionId; label: string }[] = [
	{ id: 'summary', label: 'Progress' },
	{ id: 'groups', label: 'Base game and DLC' },
	{ id: 'easiest', label: 'Easiest left' },
	{ id: 'rarestLeft', label: 'Rarest left' },
	{ id: 'rarestOwned', label: 'Your rarest' },
	{ id: 'recent', label: 'Latest unlocks' },
	{ id: 'guides', label: 'Guide links' },
];

export const LINKS: { id: LinkId; label: string }[] = [
	{ id: 'steamGuides', label: 'Steam guides' },
	{ id: 'steamHunters', label: 'SteamHunters' },
	{ id: 'youtube', label: 'YouTube' },
];

export interface Settings {
	placement: Placement;
	sections: { id: SectionId; on: boolean }[];
	/** achievements per list */
	rows: number;
	hidden: Hidden;
	click: ClickAction;
	links: Record<LinkId, boolean>;
	openIn: OpenIn;
	/** colour the global % by rarity */
	rarityColors: boolean;
	/** points from rarity (card and All games) */
	points: boolean;
	/** order of the achievements inside an opened base game / DLC group */
	groupSort: GroupSort;
	theme: Theme;
}

export const DEFAULT_SETTINGS: Settings = {
	// new installs: below Steam's own panels, so the game page isn't crowded (saved settings keep their place)
	placement: 'sideBottom',
	sections: [
		{ id: 'summary', on: true },
		{ id: 'groups', on: true },
		{ id: 'easiest', on: true },
		{ id: 'rarestLeft', on: false },
		{ id: 'rarestOwned', on: true },
		{ id: 'recent', on: false },
		{ id: 'guides', on: true },
	],
	rows: 3,
	hidden: 'hover',
	click: 'steamGuides',
	links: { steamGuides: true, steamHunters: true, youtube: true },
	openIn: 'steam',
	rarityColors: true,
	points: true,
	groupSort: 'points',
	theme: DEFAULT_THEME,
};

const pick = <T extends string>(v: unknown, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d);

export function normalizeSettings(raw: any): Settings {
	const r = raw && typeof raw === 'object' ? raw : {};
	const d = DEFAULT_SETTINGS;
	// keep the saved order, drop unknown ids, add new ids at the end
	const seen = new Set<string>();
	const sections: Settings['sections'] = [];
	if (Array.isArray(r.sections))
		for (const s of r.sections) {
			if (!s || seen.has(s.id) || !SECTIONS.some((x) => x.id === s.id)) continue;
			seen.add(s.id);
			sections.push({ id: s.id, on: !!s.on });
		}
	// a part added in a newer version goes where it sits in the defaults (after the part it follows there)
	d.sections.forEach((s, i) => {
		if (seen.has(s.id)) return;
		const prev = i > 0 ? sections.findIndex((x) => x.id === d.sections[i - 1].id) : -1;
		sections.splice(prev + 1, 0, { ...s });
		seen.add(s.id);
	});
	const links = { ...d.links };
	if (r.links && typeof r.links === 'object') for (const l of LINKS) if (typeof r.links[l.id] === 'boolean') links[l.id] = r.links[l.id];
	return {
		placement: pick(r.placement, ['sideTop', 'sideBottom', 'off'] as const, d.placement),
		sections,
		rows: [3, 5, 8].includes(Number(r.rows)) ? Number(r.rows) : d.rows,
		hidden: pick(r.hidden, ['hide', 'hover', 'show'] as const, d.hidden),
		click: pick(r.click, ['steamGuides', 'youtube', 'google', 'none'] as const, d.click),
		links,
		openIn: pick(r.openIn, ['steam', 'browser'] as const, d.openIn),
		rarityColors: r.rarityColors !== false,
		points: r.points !== false,
		groupSort: pick(r.groupSort, ['points', 'easy', 'steam'] as const, d.groupSort),
		theme: normalizeTheme(r.theme),
	};
}

const asObj = (v: unknown) => {
	if (typeof v !== 'string') return v;
	try {
		return v ? JSON.parse(v) : undefined;
	} catch {
		return undefined;
	}
};

// One copy of the settings for the whole plugin (the settings page and the card run in the same window).
let current: Settings | undefined;
const listeners = new Set<(s: Settings) => void>();

/** true while settings.json could not be read: then nothing is written over it */
let readFailed = false;
async function readSettings(): Promise<Settings | undefined> {
	try {
		const raw = await backend.achGetSettings();
		// (Millennium can hand JSON text back already parsed)
		if (typeof raw === 'string' ? raw.startsWith('\u0001') : !raw || typeof raw !== 'object') return undefined;
		return normalizeSettings(asObj(raw));
	} catch {
		return undefined;
	}
}

function notify() {
	listeners.forEach((f) => {
		try {
			f(current!);
		} catch {}
	});
}

/** Use the settings read from disk; after a failed read, everyone showing settings is told. */
function adopt(s: Settings) {
	const was = readFailed;
	current = s;
	readFailed = false;
	if (was) notify();
}

let retrying = false;
/** After a failed read, try again a few times (2 s, 10 s, 60 s). */
function retryRead() {
	if (retrying) return;
	retrying = true;
	const waits = [2000, 10000, 60000];
	const step = (): void => {
		const w = waits.shift();
		if (w === undefined || !readFailed) return void (retrying = false);
		setTimeout(async (): Promise<void> => {
			if (!readFailed) return void (retrying = false);
			const s = await readSettings();
			if (s) {
				retrying = false;
				adopt(s);
			} else step();
		}, w);
	};
	step();
}

export async function loadSettings(): Promise<Settings> {
	if (current && !readFailed) return current;
	const s = await readSettings();
	if (s) {
		adopt(s);
		return s;
	}
	readFailed = true;
	retryRead();
	return current ?? normalizeSettings(undefined); // not saved while the file can't be read
}

let timer: any;
export function saveSettings(s: Settings) {
	current = normalizeSettings(s);
	notify();
	clearTimeout(timer);
	timer = setTimeout(async () => {
		if (readFailed) {
			// the saved file could not be read before: never replace it with defaults
			const disk = await readSettings();
			if (disk) adopt(disk);
			else retryRead();
			return;
		}
		writeSettings(++saveSeq, [2000, 10000, 60000]);
	}, 400);
}

let saveSeq = 0;
/** Write the current settings; if the file is busy (antivirus, sync), try again a few times. A newer save takes over. */
async function writeSettings(seq: number, waits: number[]) {
	if (seq !== saveSeq || readFailed || !current) return;
	let ok = false;
	try {
		ok = (await backend.achSetSettings(JSON.stringify(current))) !== false;
	} catch {}
	const w = waits.shift();
	if (!ok && seq === saveSeq && w !== undefined) setTimeout(() => writeSettings(seq, waits), w);
}

/** true while settings.json could not be read yet */
export const settingsUnread = () => readFailed;

export function onSettings(f: (s: Settings) => void) {
	listeners.add(f);
	return () => listeners.delete(f);
}
