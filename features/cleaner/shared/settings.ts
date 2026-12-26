import { DEFAULT_THEME, normalizeTheme, Theme } from './theme';

export type SortId = 'size' | 'idle' | 'score' | 'name';

export interface Settings {
	/** only games not played for at least this many days (0 = any, -1 = never played only) */
	minDays: number;
	/** only games bigger than this many GB (0 = any) */
	minGB: number;
	sort: SortId;
	/** 'all' or an install folder index */
	drive: string;
	/** count DLC, Workshop and staged files in a game's size */
	extras: boolean;
	/** hide tools, runtimes and redistributables (Proton, Steamworks Common, SteamVR…) */
	hideTools: boolean;
	/** games you marked "Keep": never listed */
	keep: number[];
	/** warn when a Steam drive has less than this many GB free (0 = off) */
	lowSpaceGB: number;
	/** use the suite's colours (Vaporkit → Colours & look) instead of this panel's own */
	lookShared: boolean;
	theme: Theme;
}

export const DEFAULT_SETTINGS: Settings = {
	minDays: 180,
	minGB: 5,
	sort: 'score',
	drive: 'all',
	extras: true,
	hideTools: true,
	keep: [],
	lowSpaceGB: 0,
	lookShared: true,
	theme: DEFAULT_THEME,
};

export const DAYS: [number, string][] = [
	[0, 'Any time'],
	[30, '1 month or more'],
	[90, '3 months or more'],
	[180, '6 months or more'],
	[365, '1 year or more'],
	[730, '2 years or more'],
	[-1, 'Never played'],
];
export const SIZES: [number, string][] = [
	[0, 'Any size'],
	[1, '1 GB or more'],
	[5, '5 GB or more'],
	[10, '10 GB or more'],
	[20, '20 GB or more'],
	[50, '50 GB or more'],
	[100, '100 GB or more'],
];
export const SORTS: [SortId, string][] = [
	['score', 'Best to remove first'],
	['size', 'Biggest first'],
	['idle', 'Longest not played'],
	['name', 'Name (A to Z)'],
];
export const LOW_SPACE: [number, string][] = [
	[0, 'Off'],
	[10, 'Less than 10 GB free'],
	[25, 'Less than 25 GB free'],
	[50, 'Less than 50 GB free'],
	[100, 'Less than 100 GB free'],
];

const pick = <T>(list: [T, string][], v: unknown, d: T): T => (list.some(([x]) => x === v) ? (v as T) : d);

export function normalizeSettings(raw: any): Settings {
	const r = raw && typeof raw === 'object' ? raw : {};
	const keep = Array.isArray(r.keep) ? [...new Set(r.keep.map(Number).filter((n: number) => Number.isInteger(n) && n > 0))].slice(0, 2000) : [];
	return {
		minDays: pick(DAYS, r.minDays, DEFAULT_SETTINGS.minDays),
		minGB: pick(SIZES, r.minGB, DEFAULT_SETTINGS.minGB),
		sort: pick(SORTS, r.sort, DEFAULT_SETTINGS.sort),
		drive: typeof r.drive === 'string' && /^(all|\d{1,3})$/.test(r.drive) ? r.drive : 'all',
		extras: r.extras !== false,
		hideTools: r.hideTools !== false,
		keep: keep as number[],
		lowSpaceGB: pick(LOW_SPACE, r.lowSpaceGB, 0),
		lookShared: r.lookShared !== false,
		theme: normalizeTheme(r.theme),
	};
}

export function asObj(v: unknown): any {
	if (typeof v === 'string') {
		try {
			return v ? JSON.parse(v) : undefined;
		} catch {
			return undefined;
		}
	}
	return v;
}
