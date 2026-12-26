// Quick Notes settings (saved in <Steam>/millennium-quick-notes/settings.json).
import { DEFAULT_THEME, normalizeTheme, Theme } from './theme';

export type Placement = 'sideTop' | 'sideBottom' | 'hero' | 'off';
export const PLACEMENTS: [Placement, string][] = [
	['sideTop', 'Right column, at the top'],
	['sideBottom', 'Right column, at the bottom'],
	['hero', 'Button on the header image (opens a pop-up)'],
	['off', 'Off (hide the panel; your notes stay saved)'],
];

export type TabId = 'progress' | 'codes' | 'settings' | 'other';
export interface TabConf {
	id: TabId;
	label: string;
	on: boolean;
}
export const TAB_DEFAULTS: { id: TabId; label: string; hint: string }[] = [
	{ id: 'progress', label: 'Progress', hint: 'Where you stopped, what to do next…' },
	{ id: 'codes', label: 'Codes', hint: 'Cheat codes, passwords, safe combinations…' },
	{ id: 'settings', label: 'Settings', hint: 'Graphics, controls, launch options that work…' },
	{ id: 'other', label: 'Other', hint: 'Anything else…' },
];

export interface Settings {
	placement: Placement;
	collapsed: boolean;
	/** remember the last tab per game */
	rememberTab: boolean;
	/** text box height in lines */
	lines: number;
	tabs: TabConf[];
	theme: Theme;
	/** use the colours chosen in Steam Price History when it is installed */
	matchSph: boolean;
	/** show **bold**, lists, checkboxes and links formatted; click the note to edit the text */
	formatted: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
	placement: 'sideTop',
	// new installs start folded (one click on the title opens it), so the game page isn't crowded
	collapsed: true,
	rememberTab: true,
	lines: 5,
	tabs: TAB_DEFAULTS.map((t) => ({ id: t.id, label: t.label, on: true })),
	theme: DEFAULT_THEME,
	matchSph: true,
	formatted: true,
};

export const LABEL_MAX = 12;
const cleanLabel = (v: unknown, d: string) => {
	const s = String(v ?? '')
		.replace(/[\u0000-\u001f<>]/g, '')
		.trim()
		.slice(0, LABEL_MAX);
	return s || d;
};

export function normalizeSettings(raw: any): Settings {
	const r = raw && typeof raw === 'object' ? raw : {};
	const tabs: TabConf[] = TAB_DEFAULTS.map((d) => {
		const t = Array.isArray(r.tabs) ? r.tabs.find((x: any) => x?.id === d.id) : undefined;
		return { id: d.id, label: cleanLabel(t?.label, d.label), on: t ? t.on !== false : true };
	});
	if (!tabs.some((t) => t.on)) tabs[0].on = true;
	const lines = Number(r.lines);
	return {
		placement: PLACEMENTS.some(([p]) => p === r.placement) ? r.placement : DEFAULT_SETTINGS.placement,
		collapsed: typeof r.collapsed === 'boolean' ? r.collapsed : DEFAULT_SETTINGS.collapsed,
		rememberTab: r.rememberTab !== false,
		lines: [3, 5, 8, 12].includes(lines) ? lines : 5,
		tabs,
		theme: normalizeTheme(r.theme),
		matchSph: r.matchSph !== false,
		formatted: r.formatted !== false,
	};
}

/** Millennium hands back JSON strings already parsed, so accept both. */
export function asObject<T = any>(v: unknown): T | undefined {
	if (v == null || v === '') return undefined;
	if (typeof v === 'string') {
		try {
			return JSON.parse(v) as T;
		} catch {
			return undefined;
		}
	}
	return v as T;
}
