// User settings for Steam Price History. Saved as a small JSON file by the backend.

import { DEFAULT_THEME, normalizeTheme, Theme } from './theme';

export type SectionId =
	| 'current'
	| 'lowest'
	| 'biggestCut'
	| 'lastSale'
	| 'salesCount'
	| 'saleEvery'
	| 'chart'
	| 'regional'
	| 'stores'
	| 'playersNow'
	| 'peakAll'
	| 'waitlist';

export const SECTIONS: { id: SectionId; label: string; needsKey?: boolean }[] = [
	{ id: 'current', label: 'Current price' },
	{ id: 'lowest', label: 'Lowest price ever' },
	{ id: 'biggestCut', label: 'Biggest discount', needsKey: true },
	{ id: 'lastSale', label: 'Last discount', needsKey: true },
	{ id: 'salesCount', label: 'Number of sales', needsKey: true },
	{ id: 'saleEvery', label: 'How often it goes on sale', needsKey: true },
	{ id: 'chart', label: 'Price history chart', needsKey: true },
	{ id: 'regional', label: 'Region price compare' },
	{ id: 'stores', label: 'Other stores & bundles' },
	{ id: 'playersNow', label: 'Players now / 24h peak' },
	{ id: 'peakAll', label: 'All-time player peak' },
	{ id: 'waitlist', label: 'IsThereAnyDeal waitlist', needsKey: true },
];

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

/** Most countries the region compare shows (besides your own). */
export const MAX_REGIONS = 15;

export interface Settings {
	/** 'auto' = the country of the Steam account (read from the store page) */
	country: string;
	sections: { id: SectionId; on: boolean }[];
	chartRange: 90 | 365 | 1095 | 0;
	position: 'below' | 'above';
	collapsed: boolean;
	/** percent above the lowest price that still counts as "near historical low" */
	nearLowPercent: number;
	cacheHours: number;
	regionalCountries: string[];
	/** currency the region compare converts to: 'store' = the currency of my store country */
	regionCurrency: 'store' | 'USD' | 'EUR';
	/** 'cheap' = cheapest first, 'list' = the order I picked the countries in */
	regionSort: 'cheap' | 'list';
	/** bars that grow left (cheaper than mine) or right (pricier) from the middle */
	regionBars: boolean;
	/** three tiles on top: cheapest / mine / most expensive */
	regionTiles: boolean;
	/** settings version for one-time upgrades of old saved settings */
	regionV: number;
	/** optional parts of the plugin; a part that is off does no work at all */
	modules: { prices: boolean; ratings: boolean; stats: boolean; wishlist: boolean };
	/** hours between wishlist checks (0 = only when I press "Check now") */
	wishlistEvery: number;
	/** which wishlist deals to alert about */
	wishlistAlert: 'sale' | 'nearLow' | 'low';
	/** smallest discount (percent) worth an alert */
	wishlistMinCut: number;
	/** pop up a small notice in the Steam window when new deals are found */
	wishlistToast: boolean;
	/** colours and look of every window of the plugin */
	theme: Theme;
}

export const MODULES: { id: keyof Settings['modules']; label: string; desc: string }[] = [
	{ id: 'prices', label: 'Price history box', desc: 'Prices, lowest price, chart and sale stats on store game pages.' },
	{ id: 'ratings', label: 'Ratings & HowLongToBeat', desc: 'Metacritic, OpenCritic, Steam reviews and HLTB times in the store page sidebar.' },
	{ id: 'stats', label: 'Account stats', desc: 'Total spent, playtime and never-played games. Only works when you open it.' },
	{ id: 'wishlist', label: 'Wishlist sale alerts', desc: 'Tells you when a game on your wishlist is on sale or at its lowest price.' },
];

export const DEFAULT_SETTINGS: Settings = {
	country: 'auto',
	sections: SECTIONS.map((s) => ({ id: s.id, on: s.id !== 'waitlist' })),
	chartRange: 365,
	position: 'below',
	collapsed: false,
	nearLowPercent: 10,
	cacheHours: 6,
	regionalCountries: ['US', 'GB', 'DE', 'BR', 'IN', 'TR', 'UA', 'KZ', 'CN', 'JP'],
	regionCurrency: 'store',
	regionSort: 'cheap',
	regionBars: true,
	regionTiles: true,
	regionV: 1,
	modules: { prices: true, ratings: true, stats: true, wishlist: true },
	wishlistEvery: 12,
	wishlistAlert: 'nearLow',
	wishlistMinCut: 20,
	wishlistToast: true,
	theme: DEFAULT_THEME,
};

/** Fill in anything missing / invalid, keep the user's order, append new sections. */
export function normalizeSettings(raw: any): Settings {
	const s: Settings = { ...DEFAULT_SETTINGS, ...(raw && typeof raw === 'object' ? raw : {}) };
	const known = new Set(SECTIONS.map((x) => x.id));
	const seen = new Set<string>();
	const list: Settings['sections'] = [];
	for (const it of Array.isArray(s.sections) ? s.sections : []) {
		if (it && known.has(it.id) && !seen.has(it.id)) {
			seen.add(it.id);
			list.push({ id: it.id, on: !!it.on });
		}
	}
	for (const d of DEFAULT_SETTINGS.sections) if (!seen.has(d.id)) list.push({ ...d });
	s.sections = list;
	// 0.7.0: the region compare became a full feature. Turn it on once and replace the old default list.
	if (raw && typeof raw === 'object' && !(Number(raw.regionV) >= 1)) {
		s.sections = s.sections.map((x) => (x.id === 'regional' ? { ...x, on: true } : x));
		if (!Array.isArray(s.regionalCountries) || s.regionalCountries.join() === 'SA,US,TR,AR,GB,IN') s.regionalCountries = [...DEFAULT_SETTINGS.regionalCountries];
	}
	s.regionV = 1;
	if (typeof s.country !== 'string' || !(s.country === 'auto' || /^[A-Z]{2}$/.test(s.country))) s.country = 'auto';
	if (![90, 365, 1095, 0].includes(Number(s.chartRange))) s.chartRange = 365;
	s.chartRange = Number(s.chartRange) as Settings['chartRange'];
	if (s.position !== 'above') s.position = 'below';
	s.collapsed = !!s.collapsed;
	s.nearLowPercent = Math.min(50, Math.max(0, Number(s.nearLowPercent) || 0));
	s.cacheHours = Math.min(168, Math.max(1, Number(s.cacheHours) || 6));
	s.regionalCountries = (Array.isArray(s.regionalCountries) ? s.regionalCountries : [])
		.map((c) => String(c).trim().toUpperCase())
		.filter((c, i, a) => /^[A-Z]{2}$/.test(c) && a.indexOf(c) === i)
		.slice(0, MAX_REGIONS);
	if (!['store', 'USD', 'EUR'].includes(s.regionCurrency)) s.regionCurrency = 'store';
	if (s.regionSort !== 'list') s.regionSort = 'cheap';
	s.regionBars = s.regionBars !== false;
	s.regionTiles = s.regionTiles !== false;
	const m: any = s.modules && typeof s.modules === 'object' ? s.modules : {};
	s.modules = {
		prices: m.prices !== false,
		ratings: m.ratings !== false,
		stats: m.stats !== false,
		wishlist: m.wishlist !== false,
	};
	if (![0, 3, 6, 12, 24].includes(Number(s.wishlistEvery))) s.wishlistEvery = 12;
	s.wishlistEvery = Number(s.wishlistEvery);
	if (!['sale', 'nearLow', 'low'].includes(s.wishlistAlert)) s.wishlistAlert = 'nearLow';
	s.wishlistMinCut = Math.min(90, Math.max(0, Number(s.wishlistMinCut) || 0));
	s.wishlistToast = s.wishlistToast !== false;
	s.theme = normalizeTheme(s.theme);
	return s;
}

let regionNames: Intl.DisplayNames | undefined;
export function countryName(cc: string) {
	const known = COUNTRIES.find(([c]) => c === cc)?.[1];
	if (known) return known;
	try {
		regionNames ??= new Intl.DisplayNames(['en'], { type: 'region' });
		return regionNames.of(cc) ?? cc;
	} catch {
		return cc;
	}
}
