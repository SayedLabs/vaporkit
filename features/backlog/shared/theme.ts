// One visual identity for every window of the plugin.
//
// Same visual identity as the other Vaporkit features (copied from Steam Price History).
// Every window root has class "sph-ui" and data-sph-win="backlog".
// All colours come from CSS variables (--sph-*), set by lookCss() with low specificity (0,1,0) in a
// stylesheet placed first in <head>, so a Steam theme can override them with a plain rule, for example:
//     .sph-ui[data-sph-win="backlog"] { --sph-accent: #ff7a00; --sph-bg: #101010; --sph-radius: 0px; }

export type WindowId = 'backlog';
export const WINDOWS: [WindowId, string][] = [['backlog', 'Backlog tracker']];

export type PresetId = 'stock' | 'steam' | 'midnight' | 'carbon' | 'forest' | 'ember' | 'light' | 'custom';
export type Fill = 'gradient' | 'flat' | 'clear';

export interface Look {
	preset: PresetId;
	/** highlight colour: links, buttons, chart line */
	accent: string;
	/** main background colour */
	bg: string;
	/** second background colour (used by the gradient) */
	bg2: string;
	text: string;
	/** corner roundness in px */
	radius: number;
	fill: Fill;
	border: boolean;
}

type Colors = Pick<Look, 'accent' | 'bg' | 'bg2' | 'text'>;
export const PRESETS: { id: PresetId; label: string; c: Colors }[] = [
	{ id: 'stock', label: 'Steam (matches Steam, default)', c: { accent: '#1a9fff', bg: '#23262e', bg2: '#3d4450', text: '#dcdedf' } },
	{ id: 'steam', label: 'Steam blue', c: { accent: '#67c1f5', bg: '#0e1620', bg2: '#213145', text: '#c6d4df' } },
	{ id: 'midnight', label: 'Midnight purple', c: { accent: '#b79cff', bg: '#12101f', bg2: '#2a2140', text: '#dcd8ee' } },
	{ id: 'carbon', label: 'Carbon (neutral dark)', c: { accent: '#e8e8e8', bg: '#0f0f10', bg2: '#232326', text: '#cfcfd2' } },
	{ id: 'forest', label: 'Forest green', c: { accent: '#7ddc8a', bg: '#0c1712', bg2: '#1c3327', text: '#cfe2d5' } },
	{ id: 'ember', label: 'Ember orange', c: { accent: '#ff9d4d', bg: '#17100c', bg2: '#3a2318', text: '#e6d6cb' } },
	{ id: 'light', label: 'Light', c: { accent: '#1560a8', bg: '#f1f3f5', bg2: '#dfe4ea', text: '#2a3138' } },
	{ id: 'custom', label: 'Custom colours', c: { accent: '#67c1f5', bg: '#0e1620', bg2: '#213145', text: '#c6d4df' } },
];
// "Steam (matches Steam)": Steam's own colours. Library windows get the Library's greys and blue,
// store and community pages get the store's navy, so the boxes look like part of Steam wherever they are.
const STOCK_LIB: Colors = { accent: '#1a9fff', bg: '#23262e', bg2: '#3d4450', text: '#dcdedf' };
const STOCK_STORE: Colors = { accent: '#66c0f4', bg: '#1b2838', bg2: '#2a475e', text: '#c7d5e0' };
const onWebPage = () => {
	try {
		return /(^|\.)(steampowered|steamcommunity)\.com$/.test(location.hostname);
	} catch {
		return false;
	}
};
/** The look with "Steam" resolved to the colours of the page it is shown on. */
export const resolveLook = (l: Look): Look => (l.preset === 'stock' ? { ...l, ...(onWebPage() ? STOCK_STORE : STOCK_LIB) } : l);
export const FILLS: [Fill, string][] = [
	['gradient', 'Gradient'],
	['flat', 'Flat colour'],
	['clear', 'See-through (blends with Steam)'],
];
export const RADII: [number, string][] = [
	[0, 'Square'],
	[3, 'Slightly rounded (Steam)'],
	[8, 'Rounded'],
	[14, 'Very rounded'],
];

export interface Theme {
	/** true = every window uses "all"; false = each window has its own look */
	same: boolean;
	all: Look;
	win: Record<WindowId, Look>;
}

export const DEFAULT_LOOK: Look = { preset: 'stock', ...PRESETS[0].c, radius: 3, fill: 'gradient', border: false };
export const DEFAULT_THEME: Theme = {
	same: true,
	all: { ...DEFAULT_LOOK },
	win: { backlog: { ...DEFAULT_LOOK } },
};

const HEX = /^#[0-9a-f]{6}$/i;
const hex = (v: unknown, d: string) => {
	let s = String(v ?? '').trim();
	if (/^[0-9a-f]{3}([0-9a-f]{3})?$/i.test(s)) s = `#${s}`;
	if (/^#[0-9a-f]{3}$/i.test(s)) s = `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
	return HEX.test(s) ? s.toLowerCase() : d;
};

export function normalizeLook(raw: any): Look {
	const r = raw && typeof raw === 'object' ? raw : {};
	const preset = PRESETS.find((p) => p.id === r.preset) ?? PRESETS[0];
	const base = preset.id === 'custom' ? DEFAULT_LOOK : preset.c;
	const custom = preset.id === 'custom';
	return {
		preset: preset.id,
		accent: custom ? hex(r.accent, base.accent) : base.accent,
		bg: custom ? hex(r.bg, base.bg) : base.bg,
		bg2: custom ? hex(r.bg2, base.bg2) : base.bg2,
		text: custom ? hex(r.text, base.text) : base.text,
		radius: Math.min(20, Math.max(0, Number.isFinite(Number(r.radius)) ? Math.round(Number(r.radius)) : 3)),
		fill: FILLS.some(([f]) => f === r.fill) ? r.fill : 'gradient',
		border: !!r.border,
	};
}

export function normalizeTheme(raw: any): Theme {
	const r = raw && typeof raw === 'object' ? raw : {};
	const all = normalizeLook(r.all);
	const win = {} as Theme['win'];
	for (const [id] of WINDOWS) win[id] = r.win?.[id] ? normalizeLook(r.win[id]) : { ...all };
	return { same: r.same !== false, all, win };
}

const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const a = (h: string, alpha: number) => `rgba(${rgb(h).join(',')},${alpha})`;
const lum = (h: string) => {
	const [r, g, b] = rgb(h).map((v) => v / 255);
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const mix = (h1: string, h2: string, t: number) => {
	const x = rgb(h1);
	const y = rgb(h2);
	return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
};

function vars(l: Look): string {
	l = resolveLook(l);
	const dark = lum(l.bg) < 0.5;
	const o = dark ? '#ffffff' : '#000000'; // overlay colour for lines and soft fills
	const panel = l.fill === 'gradient' ? `linear-gradient(135deg,${a(l.bg, 0.72)},${a(l.bg2, 0.72)})` : l.fill === 'flat' ? l.bg : a(dark ? '#000000' : '#ffffff', 0.2);
	const page = l.fill === 'flat' ? l.bg : `radial-gradient(120% 80% at 50% 0%,${l.bg2} 0%,${l.bg} 60%,${mix(l.bg, '#000000', 0.35)} 100%)`;
	const float = l.fill === 'flat' ? l.bg : `linear-gradient(135deg,${a(l.bg, 0.94)},${a(mix(l.bg, l.bg2, 0.6), 0.94)})`;
	const v: Record<string, string> = {
		accent: l.accent,
		'accent-ink': lum(l.accent) > 0.45 ? mix(l.bg, '#000000', dark ? 0 : 0.8) : '#ffffff',
		'accent-soft': a(l.accent, 0.14),
		text: l.text,
		strong: dark ? '#ffffff' : '#000000',
		muted: mix(l.text, l.bg, dark ? 0.15 : 0.1),
		faint: mix(l.text, l.bg, dark ? 0.22 : 0.15),
		bg: l.bg,
		bg2: l.bg2,
		panel,
		page,
		float,
		tile: dark ? 'rgba(0,0,0,.25)' : 'rgba(255,255,255,.55)',
		line: a(o, 0.09),
		fill: a(o, 0.06),
		hover: a(o, 0.12),
		border: l.border ? `1px solid ${a(l.accent, 0.35)}` : '0 solid transparent',
		good: dark ? '#6dd36d' : '#19692a',
		mid: dark ? '#f5c542' : '#775600',
		bad: dark ? '#ff9a9a' : '#a82424',
		neutral: mix(l.text, l.accent, 0.3),
		deal: dark ? '#beee11' : '#ffffff',
		'deal-bg': dark ? '#40591c' : '#4a7314',
		time1: l.accent,
		time2: mix(l.accent, '#c9a6ff', 0.75),
		time3: mix(l.accent, '#ff9ec7', 0.8),
		radius: `${l.radius}px`,
		'radius-sm': `${Math.min(l.radius, 4)}px`,
	};
	return Object.keys(v)
		.map((k) => `--sph-${k}:${v[k]}`)
		.join(';');
}

/** CSS variables for this plugin only. Zero specificity, so a Steam theme can still override them,
 *  and scoped to data-sph-win="backlog" so the other Vaporkit features keep their own look.
 *  custom = the status colours chosen in the settings (Colours & look), if any. */
export function lookCss(l: Look, custom?: StatusColorChoice): string {
	l = resolveLook(l);
	// (0,1,0): beats the zero-specificity :where(.sph-ui) rule other Vaporkit features put in the same window
	const edge = l.border ? `1px solid ${a(l.accent, 0.35)}` : `1px solid ${a(lum(l.bg) < 0.5 ? '#ffffff' : '#000000', 0.09)}`;
	return `:where(.sph-ui)[data-sph-win="backlog"]{${vars(l)};--slb-edge:${edge}}` + statusVars(l, custom);
}

/** The status ids, in the order they are shown (kept here too so this file needs nothing from backlog.ts). */
export const STATUS_KEYS = ['want', 'playing', 'endless', 'finished', 'dropped'] as const;
export type StatusKey = (typeof STATUS_KEYS)[number];
/** Colours chosen by the user, by status (only the changed ones). */
export type StatusColorChoice = Partial<Record<StatusKey, string>>;

/** The colours a status has when the user did not choose one: fixed hues so the five never look alike,
 *  a little darker on light looks. */
export function defaultStatusColors(l: Look): Record<StatusKey, string> {
	const dark = lum(l.bg) < 0.5;
	return {
		want: dark ? '#67c1f5' : '#1a73c8',
		playing: dark ? '#6dd36d' : '#19692a',
		endless: dark ? '#c58bff' : '#8a4fd8',
		finished: dark ? '#f5c542' : '#775600',
		dropped: dark ? '#ff6b6b' : '#d23c3c',
	};
}

/** Keep only valid colours of known statuses (old settings files have none: all default). */
export function normalizeStatusColors(raw: any): StatusColorChoice {
	const out: StatusColorChoice = {};
	if (!raw || typeof raw !== 'object') return out;
	for (const k of STATUS_KEYS) {
		const v = hex(raw[k], '');
		if (v) out[k] = v;
	}
	return out;
}

/** Status colours, one source for the buttons, the list and the cover marks. Zero specificity on :root,
 *  so a theme can change them with :root{--slb-want:...}. ink = the colour of icons and text on a filled
 *  status (dark on bright colours, white on dark ones). */
export function statusColors(l: Look, custom?: StatusColorChoice) {
	const dark = lum(l.bg) < 0.5;
	const ink = dark ? '#0b0d10' : '#ffffff';
	const base = defaultStatusColors(l);
	const c = {} as Record<StatusKey, string>;
	const inks = {} as Record<StatusKey, string>;
	for (const k of STATUS_KEYS) {
		const mine = custom?.[k];
		c[k] = mine || base[k];
		// the default colours keep the ink they always had; a chosen colour gets the ink that reads best on it
		inks[k] = mine ? (lum(mine) > 0.5 ? '#0b0d10' : '#ffffff') : ink;
	}
	return { ...c, ink, inks };
}
export function statusVars(l: Look, custom?: StatusColorChoice): string {
	const c = statusColors(l, custom);
	// only a colour the user picked gets an ink of its own. For the others --slb-<id>-ink is not set at all, so
	// var(--i, var(--slb-ink)) falls back to --slb-ink on the element itself: a theme that sets --slb-ink on a
	// window (not only on :root) still changes them
	const own = STATUS_KEYS.filter((k) => custom?.[k]).map((k) => `;--slb-${k}-ink:${c.inks[k]}`).join('');
	return `:where(:root){${STATUS_KEYS.map((k) => `--slb-${k}:${c[k]}`).join(';')}${own};--slb-ink:${c.ink}}`;
}
