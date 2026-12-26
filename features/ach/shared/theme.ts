// One visual identity for every window of the plugin.
//
// Same design kit as the other Vaporkit features (Steam Price History): every window root has
// class "sph-ui" and data-sph-win="<achcard|achall>".
// All colours come from CSS variables (--sph-*). Our style is the first one in <head> and uses class-level
// specificity, so a Steam theme can still override them with a plain rule, for example:
//     .sph-ui { --sph-accent: #ff7a00; --sph-bg: #101010; --sph-radius: 0px; }
//     .sph-ui[data-sph-win="achcard"] { --sph-panel: #000; }
// Our rules only match data-sph-win="ach…", so they never change Steam Price History's windows.

export type WindowId = 'achcard' | 'achall';
export const WINDOWS: [WindowId, string][] = [
	['achcard', 'Card on the game page'],
	['achall', 'All games window'],
];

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
	/** the colours and corners of Vaporkit → Colours & look. Saved before this existed: on, unless colours were picked by hand here */
	suite: boolean;
	/** true = every window uses "all"; false = each window has its own look */
	same: boolean;
	all: Look;
	win: Record<WindowId, Look>;
}

export const DEFAULT_LOOK: Look = { preset: 'stock', ...PRESETS[0].c, radius: 3, fill: 'gradient', border: false };
export const DEFAULT_THEME: Theme = {
	suite: true,
	same: true,
	all: { ...DEFAULT_LOOK },
	win: { achcard: { ...DEFAULT_LOOK }, achall: { ...DEFAULT_LOOK } },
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

/** Nobody chose this look: the one it came with (Steam blue before 1.3.0). A chosen one stays as it is. */
const untouched = (l: Look) => (l.preset === 'stock' || l.preset === 'steam') && l.radius === 3 && l.fill === 'gradient' && !l.border;

export function normalizeTheme(raw: any): Theme {
	const r = raw && typeof raw === 'object' ? raw : {};
	const all = normalizeLook(r.all);
	const win = {} as Theme['win'];
	for (const [id] of WINDOWS) win[id] = r.win?.[id] ? normalizeLook(r.win[id]) : { ...all };
	return { suite: typeof r.suite === 'boolean' ? r.suite : r.same !== false && untouched(all), same: r.same !== false, all, win };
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

/** CSS that sets the variables for every window (see the note at the top about specificity). */
export function themeCss(t: Theme): string {
	// (0,1,0): beats Steam Price History's zero-specificity :where(.sph-ui) rule in the same window,
	// while a Steam theme's plain .sph-ui rule still wins (our style sits first in <head>).
	let css = `:where(.sph-ui)[data-sph-win^="ach"]{${vars(t.all)}}`;
	if (!t.same) for (const [id] of WINDOWS) css += `:where(.sph-ui)[data-sph-win="${id}"]{${vars(t.win[id])}}`;
	return css;
}

/** Put (or refresh) the theme variables in a document and mark an element as one of our windows. */
export function applyTheme(doc: Document, t: Theme, el?: HTMLElement | null, win?: WindowId) {
	// own style id, so we never fight with Steam Price History over its variables
	let st = doc.getElementById('sach-theme') as HTMLStyleElement | null;
	if (!st) {
		st = doc.createElement('style');
		st.id = 'sach-theme';
		// first in <head>, so any theme stylesheet that comes later wins on equal specificity too
		doc.head.insertBefore(st, doc.head.firstChild);
	}
	const css = themeCss(t);
	if (st.textContent !== css) st.textContent = css;
	if (el && win) {
		el.classList.add('sph-ui');
		el.dataset.sphWin = win;
	}
}
