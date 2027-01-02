// Profile Presets: what a saved look is, and its settings. Shared by the profile page and the settings window.

/** The parts of a profile a preset can hold, in the order they are applied. */
export type PartId = 'gameProfile' | 'theme' | 'background' | 'miniProfile' | 'frame' | 'avatar' | 'badge' | 'showcases' | 'name' | 'summary';

export const PARTS: { id: PartId; label: string; hint: string }[] = [
	{ id: 'gameProfile', label: 'Game profile', hint: 'A full game theme from the Points Shop' },
	{ id: 'theme', label: 'Colour theme', hint: 'Summer, Midnight, Steel…' },
	{ id: 'background', label: 'Background', hint: 'Profile background' },
	{ id: 'miniProfile', label: 'Mini profile', hint: 'The card friends see when they hover over you' },
	{ id: 'frame', label: 'Avatar frame', hint: 'The frame around your avatar' },
	{ id: 'avatar', label: 'Avatar', hint: 'Your picture, or an animated avatar' },
	{ id: 'badge', label: 'Featured badge', hint: 'The badge shown next to your level' },
	{ id: 'showcases', label: 'Showcases', hint: 'Which showcases you show and what is in them' },
	{ id: 'name', label: 'Profile name', hint: 'Profile name and real name' },
	{ id: 'summary', label: 'Summary', hint: 'The text about you on your profile' },
];

/** One Points Shop item as it was equipped when the preset was saved (only what is needed to show and apply it). */
export interface Item {
	/** communityitemid, as text (64-bit) */
	id: string;
	appid?: number;
	title?: string;
	/** picture path on Steam's community CDN, like "items/570/abc.jpg" */
	img?: string;
}

export interface Preset {
	v: 2;
	id: string;
	name: string;
	/** 'user' = saved by you; 'auto' = kept automatically before a preset was applied */
	kind: 'user' | 'auto';
	savedAt: number;
	/** SteamID64 of the account it belongs to */
	steamId: string;
	/** the name on the profile when it was saved (for the card) */
	persona: string;
	/** which parts were captured (a part missing here is never applied) */
	has: Partial<Record<PartId, boolean>>;
	/** colour theme id ('' = Steam's default) */
	theme?: string;
	gameProfile?: Item | null;
	background?: Item | null;
	miniProfile?: Item | null;
	frame?: Item | null;
	/** animated avatar item; null = an uploaded picture */
	animAvatar?: Item | null;
	/** hash of the uploaded avatar (the picture itself is kept beside the preset) */
	avatarHash?: string;
	/** featured badge ('' = none) */
	badge?: { badgeid: string; communityitemid: string };
	/** how many showcases (the form fields themselves are kept beside the preset) */
	showcaseCount?: number;
	/** persona and real belong to the part 'name', summary to 'summary'; a part that isn't held is '' here */
	text?: { persona: string; real: string; summary: string };
	/** set on presets brought in from the older Profile Presets plugin */
	from?: string;
}

/** Showcase form fields as Steam's own form sends them: ordered [name, value] pairs. */
export type Showcases = [string, string][];

export const MAX_NAME = 60;
/** Clean a name: no control or direction-changing characters, at most 60 characters (never half an emoji). */
export const cleanName = (v: unknown) =>
	Array.from(
		String(v ?? '')
			.replace(/[\u0000-\u001f\u007f<>\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
			.replace(/\s+/g, ' ')
			.trim(),
	)
		.slice(0, MAX_NAME)
		.join('')
		.trim();

export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** Steam's default colour theme has several names; '' is ours. A game profile isn't a colour theme. */
export const normTheme = (v: unknown) => {
	const s = String(v ?? '').trim();
	return /^(default|defaulttheme|gameprofile)?$/i.test(s) ? '' : s.slice(0, 40);
};
/** '' for "no badge" in every spelling Steam uses. */
export const normBadge = (v: unknown) => {
	const s = String(v ?? '').replace(/\D/g, '');
	return s === '0' ? '' : s;
};

// only the fields of Steam's showcase form, so a shared preset file can never change anything else
const SC_NAME = /^(profile_showcase\[\]|profile_showcase_purchaseid\[\]|rgShowcaseConfig\[\d+_\d*\](\[\w+\])+|profile_showcase_style_\d+_\d*)$/;
export function cleanShowcases(raw: unknown): Showcases {
	if (!Array.isArray(raw)) return [];
	const out: Showcases = [];
	for (const x of raw.slice(0, 4000)) {
		if (!Array.isArray(x) || x.length !== 2) continue;
		const k = String(x[0] ?? '');
		let v = String(x[1] ?? '');
		if (!SC_NAME.test(k)) continue;
		if (k === 'profile_showcase[]' && !/^\d+$/.test(v)) continue;
		if (k === 'profile_showcase_purchaseid[]') v = v.replace(/\D/g, '');
		out.push([k, v.slice(0, 20000)]);
	}
	// the slot list must be whole: one showcase type per purchase id
	const types = out.filter(([k]) => k === 'profile_showcase[]').length;
	const pids = out.filter(([k]) => k === 'profile_showcase_purchaseid[]').length;
	return types && types === pids ? out : [];
}

export const countShowcases = (sc: Showcases) => sc.filter(([k, v]) => k === 'profile_showcase[]' && v && v !== '0').length;

export interface PpSettings {
	v: 1;
	/** a "Profile Presets" entry in the profile editor's menu */
	editMenu: boolean;
	/** a "Presets" button on your own profile page, for switching without opening the editor */
	profileButton: boolean;
	/** which parts are ticked when you apply a preset */
	applyParts: Record<PartId, boolean>;
	/** save the current look automatically before applying a preset */
	autoBackup: boolean;
	/** how many automatic backups to keep */
	keepBackups: number;
	/** ask which parts to apply first (off = apply the ticked parts at once) */
	askFirst: boolean;
	/** check afterwards that Steam really changed each part */
	verify: boolean;
	/** also save the profile name and real name in new presets */
	saveName: boolean;
	/** also save the summary in new presets */
	saveSummary: boolean;
	/** grid card size */
	cards: 'large' | 'compact';
	/** order of the list */
	sort: 'recent' | 'name' | 'oldest';
}

export const DEFAULT_PARTS: Record<PartId, boolean> = {
	gameProfile: true,
	theme: true,
	background: true,
	miniProfile: true,
	frame: true,
	avatar: true,
	badge: true,
	showcases: true,
	name: false,
	summary: false,
};

export const DEFAULT_PP: PpSettings = {
	v: 1,
	editMenu: true,
	profileButton: true,
	applyParts: { ...DEFAULT_PARTS },
	autoBackup: true,
	keepBackups: 5,
	askFirst: true,
	verify: true,
	saveName: false,
	saveSummary: false,
	cards: 'large',
	sort: 'recent',
};

export const KEEP_CHOICES = [1, 3, 5, 10, 20];

export function normalizePp(raw: any): PpSettings {
	const r = raw && typeof raw === 'object' ? raw : {};
	const parts = { ...DEFAULT_PARTS };
	// up to 1.6.0 name and summary were one part, 'text': its setting counts for both until each has its own
	if (typeof r.applyParts?.text === 'boolean') parts.name = parts.summary = r.applyParts.text;
	if (r.applyParts && typeof r.applyParts === 'object') for (const p of PARTS) if (typeof r.applyParts[p.id] === 'boolean') parts[p.id] = r.applyParts[p.id];
	const keep = Number(r.keepBackups);
	return {
		v: 1,
		editMenu: r.editMenu !== false,
		profileButton: r.profileButton !== false,
		applyParts: parts,
		autoBackup: r.autoBackup !== false,
		keepBackups: KEEP_CHOICES.includes(keep) ? keep : DEFAULT_PP.keepBackups,
		askFirst: r.askFirst !== false,
		verify: r.verify !== false,
		saveName: (r.saveName ?? r.saveText) === true,
		saveSummary: (r.saveSummary ?? r.saveText) === true,
		cards: r.cards === 'compact' ? 'compact' : 'large',
		sort: r.sort === 'name' || r.sort === 'oldest' ? r.sort : 'recent',
	};
}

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

const str = (v: unknown) => (v == null ? '' : String(v));
/** Only Steam picture paths ("items/570/abc.jpg") or pictures on Steam's own CDN. */
export const cleanImg = (v: unknown) => {
	const s = str(v).trim();
	if (s.includes('..')) return '';
	if (/^[\w./-]{1,300}$/.test(s)) return s;
	if (/^https:\/\/[\w.-]+\.steamstatic\.com\/[\w./%-]{1,300}$/.test(s)) return s;
	return '';
};
export const item = (v: any): Item | null => {
	if (!v || typeof v !== 'object') return null;
	const id = str(v.id).replace(/\D/g, '');
	if (!id || id === '0' || id.length > 20) return null;
	const out: Item = { id };
	if (Number(v.appid) > 0) out.appid = Math.floor(Number(v.appid));
	if (v.title) out.title = cleanName(v.title);
	const img = cleanImg(v.img);
	if (img) out.img = img;
	return out;
};

/** Check a preset read from disk or a file; undefined if it isn't one. */
export function normalizePreset(raw: any): Preset | undefined {
	if (!raw || typeof raw !== 'object' || raw.v !== 2) return undefined;
	const id = str(raw.id);
	if (!/^[\w-]{1,40}$/.test(id)) return undefined;
	const has: Preset['has'] = {};
	if (raw.has && typeof raw.has === 'object') for (const p of PARTS) if (raw.has[p.id] === true) has[p.id] = true;
	// saved up to 1.6.0, when name and summary were one part
	if (raw.has?.text === true) has.name = has.summary = true;
	const p: Preset = {
		v: 2,
		id,
		name: cleanName(raw.name) || 'Preset',
		kind: raw.kind === 'auto' ? 'auto' : 'user',
		savedAt: Number(raw.savedAt) || 0,
		steamId: /^\d{17}$/.test(str(raw.steamId)) ? str(raw.steamId) : '',
		persona: cleanName(raw.persona),
		has,
	};
	if (has.theme) p.theme = normTheme(raw.theme);
	if (has.gameProfile) p.gameProfile = item(raw.gameProfile);
	if (has.background) p.background = item(raw.background);
	if (has.miniProfile) p.miniProfile = item(raw.miniProfile);
	if (has.frame) p.frame = item(raw.frame);
	if (has.avatar) {
		p.animAvatar = item(raw.animAvatar);
		p.avatarHash = /^[0-9a-f]{40}$/.test(str(raw.avatarHash)) ? str(raw.avatarHash) : '';
	}
	if (has.badge) p.badge = { badgeid: normBadge(raw.badge?.badgeid), communityitemid: normBadge(raw.badge?.communityitemid) };
	if (has.showcases) p.showcaseCount = Math.max(0, Math.min(50, Math.floor(Number(raw.showcaseCount) || 0)));
	if (!raw.text || typeof raw.text !== 'object') {
		delete has.name;
		delete has.summary;
	} else if (has.name || has.summary)
		p.text = {
			persona: has.name ? str(raw.text.persona).slice(0, 64) : '',
			real: has.name ? str(raw.text.real).slice(0, 64) : '',
			summary: has.summary ? str(raw.text.summary).slice(0, 20000) : '',
		};
	if (raw.from) p.from = cleanName(raw.from);
	return p;
}

/** What a preset holds, in words, for its card ("Background · Frame · 4 showcases"). */
export function describe(p: Preset): string {
	const out: string[] = [];
	if (p.has.gameProfile && p.gameProfile) out.push('Game profile');
	else if (p.has.theme && p.theme) out.push(`${p.theme} theme`);
	if (p.has.background && p.background) out.push('Background');
	if (p.has.frame && p.frame) out.push('Frame');
	if (p.has.avatar && p.animAvatar) out.push('Animated avatar');
	if (p.has.miniProfile && p.miniProfile) out.push('Mini profile');
	const n = p.showcaseCount ?? 0;
	if (p.has.showcases && n) out.push(`${n} showcase${n > 1 ? 's' : ''}`);
	if (p.has.name) out.push('Profile name');
	if (p.has.summary) out.push('Summary');
	return out.join(' · ') || 'Default look';
}

export const CDN = 'https://shared.fastly.steamstatic.com/community_assets/images/';
/** Full URL of an item picture (Steam gives paths like "items/570/abc.jpg"). */
export const itemUrl = (path?: string) => {
	const s = cleanImg(path);
	if (!s) return '';
	if (/^https:\/\//.test(s)) return s;
	const rel = s.replace(/^\/+/, '');
	return CDN + (rel.startsWith('items/') ? rel : `items/${rel}`);
};
export const avatarUrl = (hash?: string) => (hash && /^[0-9a-f]{40}$/.test(hash) ? `https://avatars.fastly.steamstatic.com/${hash}_full.jpg` : '');
