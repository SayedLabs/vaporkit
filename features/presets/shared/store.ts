// Reading and writing presets and settings. Works on the profile page (through the suite's client side)
// and in the settings window (straight to the backend): `be` picks the right way.
import { be } from '../../price/shared/net';
import { asObject, cleanName, cleanShowcases, countShowcases, DEFAULT_PP, newId, normalizePp, normalizePreset, normBadge, normTheme, PpSettings, Preset, Showcases } from './model';

export async function loadSettings(): Promise<{ s: PpSettings; ok: boolean }> {
	try {
		const raw = await be.ppSettingsGet();
		if (raw === 'ERR') return { s: { ...DEFAULT_PP }, ok: false };
		return { s: normalizePp(asObject(raw)), ok: true };
	} catch {
		return { s: { ...DEFAULT_PP }, ok: false };
	}
}

export const saveSettings = (s: PpSettings) => be.ppSettingsSet(JSON.stringify(s)).then((r: unknown) => r === true).catch(() => false);

/** Change some settings on top of what is saved now (so two places changing settings don't undo each other). */
export async function patchSettings(patch: Partial<PpSettings>): Promise<PpSettings | undefined> {
	const cur = await loadSettings();
	if (!cur.ok) return undefined;
	const n = normalizePp({ ...cur.s, ...patch });
	return (await saveSettings(n)) ? n : undefined;
}

/** Every preset of this account (undefined = could not be read). Small: no pictures, no showcase fields. */
export async function list(sid: string): Promise<Preset[] | undefined> {
	const raw = await be.ppList(sid).catch(() => 'ERR');
	if (raw === 'ERR') return undefined;
	const arr = asObject<any[]>(raw);
	if (!Array.isArray(arr)) return [];
	return arr
		.map(normalizePreset)
		.filter((p): p is Preset => !!p)
		.sort((a, b) => b.savedAt - a.savedAt);
}

/**
 * Save a preset. avatar: base64 picture, '' = keep the saved one, '-' = none.
 * showcases: the form fields, undefined = keep the saved ones, [] = none.
 */
export async function save(sid: string, p: Preset, avatar = '', showcases?: Showcases): Promise<boolean> {
	let sc = '';
	if (showcases) {
		const clean = cleanShowcases(showcases);
		sc = clean.length ? JSON.stringify(clean) : '-';
		p = { ...p, showcaseCount: countShowcases(clean), has: { ...p.has, showcases: clean.length > 0 } };
	}
	const r = await be.ppSave(sid, p.id, JSON.stringify(p), avatar, sc).catch(() => false);
	return r === true;
}

/** The saved picture ('' = none). Rejects when the backend can't be reached, so a caller never mistakes that for "none". */
export const avatarOf = (sid: string, id: string): Promise<string> => be.ppPart(sid, id, 'avatar').then((r: unknown) => (typeof r === 'string' ? r : ''));
/** The saved showcase fields ([] = none). Rejects when the backend can't be reached. */
export const showcasesOf = (sid: string, id: string): Promise<Showcases> => be.ppPart(sid, id, 'showcases').then((r: unknown) => cleanShowcases(asObject(r)));
/** trash=false: no copy in the trash (automatic backups being tidied up). */
export const remove = (sid: string, id: string, trash = true): Promise<boolean> => be.ppDelete(sid, id, trash).then((r: unknown) => r === true).catch(() => false);

/** Write a preset (with its picture and showcases) to a file. Your SteamID, profile name, real name and summary are
 *  left out. The showcases go in as they are, so anything typed inside a showcase (custom info box text, titles,
 *  notes, the items picked) is in the file: the export dialog says so. */
export async function exportFile(sid: string, p: Preset): Promise<string> {
	const [avatar, sc] = await Promise.all([avatarOf(sid, p.id), showcasesOf(sid, p.id)]).catch(() => [undefined, undefined]);
	if (avatar === undefined || !sc) return '';
	const has = { ...p.has };
	delete has.name;
	delete has.summary;
	const file = { ...p, steamId: '', persona: '', text: undefined as unknown, has, avatarData: avatar || undefined, showcases: sc.length ? sc : undefined };
	const ascii = p.name.replace(/[^\w-]/g, '');
	const r = await be.ppExport(ascii || `preset-${p.id}`, JSON.stringify(file)).catch(() => '');
	return typeof r === 'string' ? r : '';
}

/** Keep only the newest `keep` automatic backups (the older ones go without a trash copy). */
export async function prune(sid: string, all: Preset[], keep: number) {
	const autos = all.filter((p) => p.kind === 'auto').sort((a, b) => b.savedAt - a.savedAt);
	for (const p of autos.slice(keep)) await remove(sid, p.id, false);
}

/** A preset file someone exported (with its picture inside), made into a new preset of this account. */
export function fromExport(text: string, sid: string): { preset: Preset; avatar: string; showcases: Showcases } | undefined {
	const raw = asObject<any>(text);
	const p = normalizePreset(raw);
	if (!p) return undefined;
	const avatar = typeof raw?.avatarData === 'string' && /^[A-Za-z0-9+/=]+$/.test(raw.avatarData) && raw.avatarData.length < 3000000 ? raw.avatarData : '';
	const showcases = cleanShowcases(raw?.showcases);
	const preset: Preset = { ...p, id: newId(), kind: 'user', steamId: sid, savedAt: Date.now(), has: { ...p.has, showcases: showcases.length > 0 } };
	// the profile's name, real name and summary never travel in a shared file (text typed inside showcases does)
	delete preset.has.name;
	delete preset.has.summary;
	delete (preset as any).text;
	// a picture-less upload can't be applied: then the avatar part is left out
	if (preset.has.avatar && !preset.animAvatar && !avatar) delete preset.has.avatar;
	return { preset, avatar, showcases };
}

// ---------------------------------------------------------------- the older "Profile Presets" plugin

export interface OldPreset {
	key: string;
	preset: Preset;
	showcases: Showcases;
}

const digits = (v: unknown) => (/^\d+$/.test(String(v ?? '')) ? String(v) : '0');

/** Presets made by the older plugin, turned into ours (nothing is changed on disk). Pictures come later. */
export async function oldPresets(sid: string): Promise<OldPreset[]> {
	const arr = asObject<any[]>(await be.ppOldList(sid).catch(() => '[]'));
	if (!Array.isArray(arr)) return [];
	const out: OldPreset[] = [];
	for (const x of arr) {
		const o = x?.preset;
		if (!o || typeof o !== 'object') continue;
		const item = (id: unknown, appid?: unknown) => (digits(id) !== '0' ? { id: digits(id), ...(Number(appid) > 0 ? { appid: Number(appid) } : {}) } : null);
		const pairs: Showcases = [];
		const slots = Array.isArray(o.showcases) ? o.showcases : [];
		for (const s of slots) pairs.push(['profile_showcase[]', String(s?.type ?? '0')], ['profile_showcase_purchaseid[]', String(s?.purchaseid ?? '')]);
		const slot = (k: string) => Number(k.match(/\]\[(\d+)\]/)?.[1] ?? 0);
		const sortCfg = (e: [string, unknown][]) => e.sort((a, b) => slot(a[0]) - slot(b[0]) || a[0].localeCompare(b[0]));
		if (o.allShowcaseConfig && typeof o.allShowcaseConfig === 'object' && Object.keys(o.allShowcaseConfig).length) {
			for (const [k, v] of sortCfg(Object.entries(o.allShowcaseConfig))) pairs.push([k, String(v ?? '')]);
		} else {
			// older files kept only each slot's own fields
			for (const s of slots) if (s?.inputs && typeof s.inputs === 'object') for (const [k, v] of sortCfg(Object.entries(s.inputs))) pairs.push([k, String(v ?? '')]);
		}
		const showcases = cleanShowcases(pairs);
		const anim = o.avatarType === 'community_item' ? item(o.animatedAvatarId) : null;
		const fav = o.favoriteBadge ?? {};
		const p = normalizePreset({
			v: 2,
			id: newId(),
			name: cleanName(o.name) || x.key,
			kind: 'user',
			// the old plugin saved seconds; take milliseconds as they are
			savedAt: ((n) => (n > 0 ? (n < 1e11 ? n * 1000 : n) : Date.now()))(Number(o.savedAt) || 0),
			steamId: sid,
			persona: String(o.personaName ?? ''),
			// only what the old file really holds (a missing field must not take that part off your profile)
			has: {
				gameProfile: 'goldenProfileItemId' in o,
				theme: 'theme' in o,
				background: 'backgroundItemId' in o,
				miniProfile: 'miniProfileItemId' in o,
				frame: 'avatarFrameItemId' in o,
				avatar: 'avatarHash' in o || 'animatedAvatarId' in o,
				badge: 'favoriteBadge' in o,
				showcases: showcases.length > 0,
			},
			theme: normTheme(o.theme),
			gameProfile: item(o.goldenProfileItemId, o.goldenProfileAppId),
			background: item(o.backgroundItemId),
			miniProfile: item(o.miniProfileItemId),
			frame: item(o.avatarFrameItemId),
			animAvatar: anim,
			avatarHash: String(o.avatarHash ?? ''),
			badge: { badgeid: normBadge(fav.badgeid), communityitemid: normBadge(fav.communityitemid) },
			from: 'Profile Presets (old plugin)',
		});
		if (p) out.push({ key: String(x.key), preset: p, showcases });
	}
	return out;
}

export const oldAvatar = (sid: string, key: string): Promise<string> => be.ppOldAvatar(sid, key).then((r: unknown) => (typeof r === 'string' ? r : '')).catch(() => '');
