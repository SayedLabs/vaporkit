// Settings for Library Load More. Saved in Steam's own browser storage (no files, no backend work).
// Colours use the same --sph-* variables and preset names as the rest of Vaporkit, so a
// Steam theme can restyle every feature in one place.

export type PresetId = 'stock' | 'steam' | 'midnight' | 'carbon' | 'forest' | 'ember' | 'light' | 'custom';

export interface Look {
	preset: PresetId;
	accent: string;
	bg: string;
	text: string;
	/** corner roundness in px */
	radius: number;
}

export interface Settings {
	/** false = Steam's own behaviour (the feed loads by itself while you scroll) */
	enabled: boolean;
	/** how many more days of activity one click shows */
	step: number;
	/** second button that shows every day Steam has already downloaded */
	showAll: boolean;
	/** "3 of 12 loaded days" line under the buttons */
	count: boolean;
	/** hide Steam's own "load more from the server" button while ours is shown, so there is only one */
	tidy: boolean;
	/** the bar's bottom is level with the end of the right column (loaded days fill the space beside it) */
	lineUp: boolean;
	/** give Steam's own "load more" buttons the same look as ours */
	restyle: boolean;
	/** true = the bar uses the colours and corners of Vaporkit › Colours & look; false = its own look below */
	matchSuite: boolean;
	look: Look;
}

type Colors = Pick<Look, 'accent' | 'bg' | 'text'>;
// Same presets (names + colours) as Steam Price History's "Colours & look" tab.
export const PRESETS: { id: PresetId; label: string; c: Colors }[] = [
	{ id: 'stock', label: 'Steam (matches Steam, default)', c: { accent: '#1a9fff', bg: '#23262e', text: '#dcdedf' } },
	{ id: 'steam', label: 'Steam blue', c: { accent: '#67c1f5', bg: '#0e1620', text: '#c6d4df' } },
	{ id: 'midnight', label: 'Midnight purple', c: { accent: '#b79cff', bg: '#12101f', text: '#dcd8ee' } },
	{ id: 'carbon', label: 'Carbon (neutral dark)', c: { accent: '#e8e8e8', bg: '#0f0f10', text: '#cfcfd2' } },
	{ id: 'forest', label: 'Forest green', c: { accent: '#7ddc8a', bg: '#0c1712', text: '#cfe2d5' } },
	{ id: 'ember', label: 'Ember orange', c: { accent: '#ff9d4d', bg: '#17100c', text: '#e6d6cb' } },
	{ id: 'light', label: 'Light', c: { accent: '#1a73c8', bg: '#f1f3f5', text: '#2a3138' } },
	{ id: 'custom', label: 'Custom colours', c: { accent: '#67c1f5', bg: '#0e1620', text: '#c6d4df' } },
];
export const RADII: [number, string][] = [
	[0, 'Square'],
	[3, 'Slightly rounded (Steam)'],
	[8, 'Rounded'],
	[14, 'Very rounded'],
];
export const STEPS: [number, string][] = [
	[1, '1 day'],
	[2, '2 days'],
	[3, '3 days'],
	[5, '5 days'],
	[10, '10 days'],
];

export const DEFAULT_LOOK: Look = { preset: 'stock', ...PRESETS[0].c, radius: 3 };
/** the default look before 1.3.0 (Steam blue), so settings saved then are still recognised as untouched */
const OLD_DEFAULT_LOOK: Look = { preset: 'steam', ...PRESETS[1].c, radius: 3 };
export const DEFAULTS: Settings = { enabled: true, step: 2, showAll: true, count: true, tidy: true, lineUp: true, restyle: true, matchSuite: true, look: { ...DEFAULT_LOOK } };

const HEX = /^#[0-9a-f]{6}$/i;
export function hex(v: unknown, d: string): string {
	let s = String(v ?? '').trim();
	if (/^[0-9a-f]{3}([0-9a-f]{3})?$/i.test(s)) s = `#${s}`;
	if (/^#[0-9a-f]{3}$/i.test(s)) s = `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
	return HEX.test(s) ? s.toLowerCase() : d;
}

export function normalizeLook(raw: any): Look {
	const r = raw && typeof raw === 'object' ? raw : {};
	const p = PRESETS.find((x) => x.id === r.preset) ?? PRESETS[0];
	const custom = p.id === 'custom';
	const radius = Number(r.radius);
	return {
		preset: p.id,
		accent: custom ? hex(r.accent, p.c.accent) : p.c.accent,
		bg: custom ? hex(r.bg, p.c.bg) : p.c.bg,
		text: custom ? hex(r.text, p.c.text) : p.c.text,
		radius: Number.isFinite(radius) ? Math.min(20, Math.max(0, Math.round(radius))) : DEFAULT_LOOK.radius,
	};
}

const sameLook = (a: Look, b: Look) => a.preset === b.preset && a.accent === b.accent && a.bg === b.bg && a.text === b.text && a.radius === b.radius;

export function normalize(raw: any): Settings {
	const r = raw && typeof raw === 'object' ? raw : {};
	const step = Number(r.step);
	return {
		enabled: r.enabled !== false,
		step: STEPS.some(([n]) => n === step) ? step : DEFAULTS.step,
		showAll: r.showAll !== false,
		count: r.count !== false,
		tidy: r.tidy !== false,
		lineUp: r.lineUp !== false,
		restyle: r.restyle !== false,
		// settings saved before this switch existed: a look that was chosen then stays as it is
		matchSuite: typeof r.matchSuite === 'boolean' ? r.matchSuite : sameLook(normalizeLook(r.look), DEFAULT_LOOK) || sameLook(normalizeLook(r.look), OLD_DEFAULT_LOOK),
		look: normalizeLook(r.look),
	};
}

const KEY = 'sayedlabs.libraryLoadMore.settings';

export function load(): Settings {
	try {
		return normalize(JSON.parse(window.localStorage.getItem(KEY) || 'null'));
	} catch {
		return normalize(undefined);
	}
}

export function save(s: Settings) {
	try {
		window.localStorage.setItem(KEY, JSON.stringify(normalize(s)));
	} catch {}
}

// ---- colours -> --sph-* variables (same names and maths as the rest of Vaporkit) ----

const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const alpha = (h: string, a: number) => `rgba(${rgb(h).join(',')},${a})`;
const lum = (h: string) => {
	const [r, g, b] = rgb(h).map((v) => v / 255);
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const mix = (h1: string, h2: string, t: number) => {
	const x = rgb(h1);
	const y = rgb(h2);
	return `#${x
		.map((v, i) =>
			Math.round(v + (y[i] - v) * t)
				.toString(16)
				.padStart(2, '0'),
		)
		.join('')}`;
};

export function lookVars(l: Look): string {
	const dark = lum(l.bg) < 0.5;
	const o = dark ? '#ffffff' : '#000000';
	const v: Record<string, string> = {
		accent: l.accent,
		'accent-ink': lum(l.accent) > 0.45 ? mix(l.bg, '#000000', dark ? 0 : 0.8) : '#ffffff',
		'accent-soft': alpha(l.accent, 0.14),
		text: l.text,
		strong: dark ? '#ffffff' : '#000000',
		muted: mix(l.text, l.bg, 0.25),
		bg: l.bg,
		float: alpha(l.bg, 0.82),
		line: alpha(o, 0.09),
		fill: alpha(o, 0.06),
		hover: alpha(o, 0.12),
		radius: `${l.radius}px`,
		'radius-sm': `${Math.min(l.radius, 4)}px`,
	};
	return Object.keys(v)
		.map((k) => `--sph-${k}:${v[k]}`)
		.join(';');
}
