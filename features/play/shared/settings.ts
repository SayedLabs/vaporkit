import { DEFAULT_THEME, normalizeTheme, Theme } from './theme';
import { readJson, writeJson } from './store';

export type Placement = 'side' | 'sideBottom' | 'playbar' | 'off';
export type CardItem = 'week' | 'month' | 'year' | 'total' | 'cph' | 'avg';
export type Basis = 'regular' | 'current' | 'off';
export type Range = 'week' | 'month' | 'year' | 'all';

export const CARD_ITEMS: { id: CardItem; label: string; short: string }[] = [
	{ id: 'week', label: 'Played this week', short: 'This week' },
	{ id: 'month', label: 'Played this month', short: 'This month' },
	{ id: 'year', label: 'Played this year', short: 'This year' },
	{ id: 'total', label: 'Total playtime', short: 'Total' },
	{ id: 'cph', label: 'Cost per hour', short: 'Per hour' },
	{ id: 'avg', label: 'Average session', short: 'Avg session' },
];

export const PLACEMENTS: [Placement, string][] = [
	['side', 'Right column, top'],
	['sideBottom', 'Right column, bottom'],
	['playbar', 'In the play bar (next to Play time)'],
	['off', 'Off'],
];

export const RANGES: [Range, string][] = [
	['week', 'Week'],
	['month', 'Month'],
	['year', 'Year'],
	['all', 'All time'],
];

export interface Settings {
	/** record sessions while games run */
	tracking: boolean;
	/** count non-Steam games added to the library */
	nonSteam: boolean;
	/** count software and tools (Wallpaper Engine, editors...) */
	software: boolean;
	/** first day of the week: -1 = from the computer's language, 0 = Sunday ... 6 = Saturday */
	weekStart: number;
	/** 24h or 12h clock in the "When you play" chart */
	clock24: boolean;
	basis: Basis;
	/** 'auto' or a two-letter country code */
	country: string;
	/** a game needs at least this many hours before its cost per hour is shown */
	minHours: number;
	/** how many days store prices are kept */
	priceDays: number;
	card: { placement: Placement; items: { id: CardItem; on: boolean }[]; link: boolean };
	/** "Library value" in the Insights window (also loads store prices of games you haven't played) */
	libValue: boolean;
	/** "Year in review" in the Insights window's Year view */
	recap: boolean;
	/** range the Insights window opens with */
	range: Range;
	theme: Theme;
}

/** 24-hour clock unless this PC's language uses a 12-hour one (en-US, en-IN...). */
function clock24Default(): boolean {
	try {
		return !new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12;
	} catch {
		return true;
	}
}

export const DEFAULT_SETTINGS: Settings = {
	tracking: true,
	nonSteam: true,
	software: false,
	weekStart: -1,
	clock24: clock24Default(),
	basis: 'regular',
	country: 'auto',
	minHours: 1,
	priceDays: 7,
	card: {
		placement: 'side',
		items: CARD_ITEMS.map((i) => ({ id: i.id, on: i.id === 'week' || i.id === 'month' || i.id === 'total' || i.id === 'cph' })),
		link: true,
	},
	libValue: true,
	recap: true,
	range: 'week',
	theme: DEFAULT_THEME,
};

const oneOf = <T>(v: unknown, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d);
const num = (v: unknown, min: number, max: number, d: number) => {
	const n = Number(v);
	return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : d;
};

/** The card items that are really shown (cost per hour off, or Total in the play bar, are left out). */
export function shownItems(s: Settings, placement = s.card.placement) {
	return s.card.items.filter((i) => i.on && !(placement === 'playbar' && i.id === 'total') && !(s.basis === 'off' && i.id === 'cph'));
}

export function normalizeSettings(raw: any): Settings {
	const r = raw && typeof raw === 'object' ? raw : {};
	const d = DEFAULT_SETTINGS;
	const c = r.card && typeof r.card === 'object' ? r.card : {};
	// keep the saved order, drop unknown ids, add new ids at the end
	const items: Settings['card']['items'] = [];
	if (Array.isArray(c.items))
		for (const it of c.items) if (CARD_ITEMS.some((x) => x.id === it?.id) && !items.some((x) => x.id === it.id)) items.push({ id: it.id, on: !!it.on });
	for (const it of d.card.items) if (!items.some((x) => x.id === it.id)) items.push({ ...it });
	return {
		tracking: r.tracking !== false,
		nonSteam: r.nonSteam !== false,
		software: !!r.software,
		weekStart: num(r.weekStart, -1, 6, -1),
		clock24: typeof r.clock24 === 'boolean' ? r.clock24 : clock24Default(),
		basis: oneOf(r.basis, ['regular', 'current', 'off'] as const, d.basis),
		country: typeof r.country === 'string' && /^([A-Z]{2}|auto)$/.test(r.country) ? r.country : 'auto',
		minHours: num(r.minHours, 0, 50, d.minHours),
		priceDays: num(r.priceDays, 1, 30, d.priceDays),
		card: {
			placement: oneOf(c.placement, PLACEMENTS.map((p) => p[0]), d.card.placement),
			items,
			link: c.link !== false,
		},
		libValue: r.libValue !== false,
		recap: r.recap !== false,
		range: oneOf(r.range, RANGES.map((x) => x[0]), d.range),
		theme: normalizeTheme(r.theme),
	};
}

// ---- one copy of the settings for the whole frontend (settings page, card, window share it) ----

let current: Settings | undefined;
let loading: Promise<Settings> | undefined;
let canSave = true;
/** what the settings were when read (to tell which fields the user changed while saving was off) */
let base: Settings | undefined;
const listeners = new Set<(s: Settings) => void>();

export function getSettings(): Promise<Settings> {
	if (current) return Promise.resolve(current);
	if (!loading)
		loading = readJson<any>('settings')
			.then((r) => {
				canSave = r.canSave;
				current = normalizeSettings(r.data);
				base = current;
				return current;
			})
			.catch(() => {
				canSave = false;
				current = normalizeSettings(undefined);
				base = current;
				return current;
			});
	return loading;
}

/** What differs from `base`, put on top of `onto` (one level deep for nested parts like card and theme). */
function mergeChanges(onto: any, n: any): any {
	const out: any = { ...onto };
	for (const k of Object.keys(n)) {
		const was = base ? (base as any)[k] : undefined;
		if (JSON.stringify(n[k]) === JSON.stringify(was)) continue;
		const nv = n[k];
		if (nv && typeof nv === 'object' && !Array.isArray(nv) && was && typeof was === 'object' && onto?.[k] && typeof onto[k] === 'object') {
			out[k] = { ...onto[k] };
			for (const sk of Object.keys(nv)) if (JSON.stringify(nv[sk]) !== JSON.stringify(was[sk])) out[k][sk] = nv[sk];
		} else out[k] = nv;
	}
	return out;
}
let gen = 0;

let saveTimer: any;
export function setSettings(n: Settings) {
	const myGen = ++gen;
	current = normalizeSettings(n);
	listeners.forEach((fn) => {
		try {
			fn(current!);
		} catch {}
	});
	clearTimeout(saveTimer);
	saveTimer = setTimeout(async () => {
		// the file couldn't be opened at start: check again before writing over it, and if it can be read
		// now, start from what it holds (not from defaults) so nothing saved before is lost
		if (!canSave) {
			const r = await readJson<any>('settings').catch(() => undefined);
			// a newer change came in meanwhile: its own save handles it
			if (myGen !== gen || !r?.canSave) return;
			canSave = true;
			const disk = normalizeSettings(r.data);
			current = normalizeSettings(mergeChanges(disk, current));
			base = disk;
			listeners.forEach((fn) => {
				try {
					fn(current!);
				} catch {}
			});
		}
		writeJson('settings', current);
	}, 400);
}

export function onSettings(fn: (s: Settings) => void) {
	listeners.add(fn);
	return () => listeners.delete(fn);
}
/** Store countries to pick from, A to Z ("Automatic" is added in front by the settings page). */
export const COUNTRIES: [string, string][] = (
	[
		['AR', 'Argentina'], ['AU', 'Australia'], ['BH', 'Bahrain'], ['BR', 'Brazil'], ['CA', 'Canada'], ['CL', 'Chile'], ['CN', 'China'],
		['CO', 'Colombia'], ['EG', 'Egypt'], ['FR', 'France (Euro)'], ['DE', 'Germany (Euro)'], ['HK', 'Hong Kong'], ['IN', 'India'],
		['ID', 'Indonesia'], ['IL', 'Israel'], ['IT', 'Italy (Euro)'], ['JP', 'Japan'], ['KZ', 'Kazakhstan'], ['KW', 'Kuwait'], ['MY', 'Malaysia'],
		['MX', 'Mexico'], ['NL', 'Netherlands (Euro)'], ['NZ', 'New Zealand'], ['NO', 'Norway'], ['OM', 'Oman'], ['PK', 'Pakistan'], ['PE', 'Peru'],
		['PH', 'Philippines'], ['PL', 'Poland'], ['QA', 'Qatar'], ['RU', 'Russia'], ['SA', 'Saudi Arabia'], ['SG', 'Singapore'], ['ZA', 'South Africa'],
		['KR', 'South Korea'], ['ES', 'Spain (Euro)'], ['SE', 'Sweden (Euro)'], ['CH', 'Switzerland'], ['TW', 'Taiwan'], ['TH', 'Thailand'],
		['TR', 'Turkey'], ['UA', 'Ukraine'], ['AE', 'United Arab Emirates'], ['GB', 'United Kingdom'], ['US', 'United States'], ['VN', 'Vietnam'],
	] as [string, string][]
).sort((a, b) => a[1].localeCompare(b[1], 'en'));
