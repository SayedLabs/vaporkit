// Everything Profile Presets asks Steam, from your own profile pages in the Steam client.
// It uses the page's own sign-in (the page's session, and the web API token Steam hands its own web chat).
// Nothing is patched on the page, and nothing is sent anywhere but Steam.
import { appConfig, mySid } from './who';
export { mySid };
import { cleanImg, cleanShowcases, Item, normBadge, normTheme, PartId, Preset, Showcases } from '../shared/model';

const W = window as any;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));


/** A finished answer: the whole body is already read, inside the time limit. */
interface Resp {
	ok: boolean;
	status: number;
	url: string;
	headers: Headers;
	text(): Promise<string>;
	json(): Promise<any>;
	blob(): Promise<Blob>;
}

/** fetch with a time limit that covers the body too, so a stalled Steam request can never lock the page */
async function tfetch(url: string, init: RequestInit = {}, ms = 20000): Promise<Resp> {
	const ctl = new AbortController();
	const t = setTimeout(() => ctl.abort(), ms);
	try {
		const r = await fetch(url, { ...init, signal: ctl.signal });
		const blob = await r.blob();
		return {
			ok: r.ok,
			status: r.status,
			url: r.url,
			headers: r.headers,
			text: () => blob.text(),
			json: async () => JSON.parse(await blob.text()),
			blob: async () => blob,
		};
	} catch (e) {
		throw ctl.signal.aborted ? new SteamError('Steam did not answer in time. Try again in a moment.') : e;
	} finally {
		clearTimeout(t);
	}
}

let pageTokenBad = false;
/**
 * The web API token of the signed-in account, when the page has one (only a fallback: changes go through
 * Steam's own community route, signed in by the page).
 * '' if Steam gives none (signed out).
 */
export async function token(fresh = false): Promise<string> {
	if (fresh) pageTokenBad = true;
	// the page's own token, unless Steam refused it once
	if (!pageTokenBad) {
		const t = appConfig('loyalty_webapi_token');
		if (typeof t === 'string' && t.length > 20) return t;
		if (typeof W.g_wapit === 'string' && W.g_wapit.length > 20) return W.g_wapit;
	}
	return '';
}


export function sessionId(): string {
	if (typeof W.g_sessionID === 'string' && W.g_sessionID) return W.g_sessionID;
	const m = document.cookie.match(/(?:^|;\s*)sessionid=([^;]+)/);
	return m ? decodeURIComponent(m[1]) : '';
}

export const profileUrl = (sid: string) => `https://steamcommunity.com/profiles/${sid}`;

// ---- tiny protobuf writer (Steam's web API takes its messages base64-encoded in a form field) ----
function varint(v: bigint): number[] {
	const out: number[] = [];
	let n = v;
	while (n > 127n) {
		out.push(Number((n & 0x7fn) | 0x80n));
		n >>= 7n;
	}
	out.push(Number(n));
	return out;
}
type Field = [num: number, value: string | bigint | number | boolean | { fixed64: bigint }];
function protoBytes(fields: Field[]): Uint8Array {
	const bytes: number[] = [];
	for (const [num, value] of fields) {
		if (typeof value === 'object') {
			bytes.push(...varint(BigInt((num << 3) | 1)));
			for (let k = 0n; k < 8n; k++) bytes.push(Number((value.fixed64 >> (8n * k)) & 0xffn));
		} else if (typeof value === 'string') {
			const s = Array.from(new TextEncoder().encode(value));
			bytes.push(...varint(BigInt((num << 3) | 2)), ...varint(BigInt(s.length)), ...s);
		} else {
			bytes.push(...varint(BigInt(num << 3)), ...varint(typeof value === 'boolean' ? (value ? 1n : 0n) : BigInt(value)));
		}
	}
	return new Uint8Array(bytes);
}
function proto(fields: Field[]): string {
	let bin = '';
	for (const b of protoBytes(fields)) bin += String.fromCharCode(b);
	return btoa(bin);
}

// ---- tiny protobuf reader: field number -> values (varints as bigint, the rest as bytes) ----
type PValue = bigint | Uint8Array;
function readProto(buf: Uint8Array): Map<number, PValue[]> {
	const out = new Map<number, PValue[]>();
	let i = 0;
	const vint = (): bigint => {
		let v = 0n;
		let shift = 0n;
		for (;;) {
			if (i >= buf.length) throw new SteamError('Steam sent a cut-off answer');
			const b = buf[i++];
			v |= BigInt(b & 0x7f) << shift;
			if (!(b & 0x80)) return v;
			shift += 7n;
		}
	};
	while (i < buf.length) {
		const key = Number(vint());
		const num = key >>> 3;
		if (num === 0) throw new SteamError('Steam sent an answer that could not be read');
		const type = key & 7;
		let val: PValue;
		if (type === 0) val = vint();
		else if (type === 2) {
			const len = Number(vint());
			if (i + len > buf.length) throw new SteamError('Steam sent a cut-off answer');
			val = buf.subarray(i, i + len);
			i += len;
		} else if (type === 1 || type === 5) {
			const len = type === 1 ? 8 : 4;
			if (i + len > buf.length) throw new SteamError('Steam sent a cut-off answer');
			val = buf.subarray(i, i + len);
			i += len;
		} else throw new SteamError('Steam sent an answer that could not be read');
		const l = out.get(num);
		if (l) l.push(val);
		else out.set(num, [val]);
	}
	return out;
}
const pStr = (m: Map<number, PValue[]>, n: number) => {
	const v = m.get(n)?.[0];
	return v instanceof Uint8Array ? new TextDecoder().decode(v) : '';
};
const pNum = (m: Map<number, PValue[]>, n: number) => {
	const v = m.get(n)?.[0];
	return typeof v === 'bigint' ? v.toString() : '';
};

/** Steam's own community route for its services (what the profile editor itself uses): the page's own sign-in. */
const umUrl = (iface: string, method: string) => `https://steamcommunity.com/um/${iface.replace(/^I/, '').replace(/Service$/, '')}/${method}/`;

export class SteamError extends Error {}
const SIGNED_OUT = 'Steam did not sign this page in. Reload the page (or open your profile from Steam again) and try once more.';

/** Fetch with the token; on 401/403 get a fresh token and try once more. */
async function withToken(make: (t: string) => Promise<Resp>, need: boolean): Promise<Resp> {
	// public methods go without a token (a token Steam refuses would only turn them into a 401)
	if (!need) return make('');
	let t = await token();
	if (need && !t) throw new SteamError(SIGNED_OUT);
	let r = await make(t);
	if ((r.status === 401 || r.status === 403) && t) {
		t = await token(true);
		if (need && !t) throw new SteamError(SIGNED_OUT);
		r = await make(t);
	}
	return r;
}

/** POST one web API method. Steam's answer code (x-eresult) is checked when the browser lets us read it. */
async function api(iface: string, method: string, fields: Field[]): Promise<void> {
	// first the way Steam's own editor does it, signed in by the page itself
	const u = await tfetch(umUrl(iface, method), {
		method: 'POST',
		body: protoBytes(fields),
		credentials: 'same-origin',
		headers: { 'Content-Type': 'application/octet-stream', Accept: 'application/octet-stream' },
	});
	if (u.status === 429) throw new SteamError('Steam says: too many changes at once. Wait a minute and try again.');
	// Steam's answer code decides, whatever the status
	const er = u.headers.get('x-eresult');
	if (er === '1') return;
	if (er) throw new SteamError(er === '15' ? 'Steam refused it (you may no longer own this item).' : er === '21' ? SIGNED_OUT : `Steam refused it (code ${er})`);
	if (/\/login\//.test(u.url)) throw new SteamError(SIGNED_OUT);
	// that route isn't there (any more): the public web API, if the page hands out a token
	if (!(await token())) throw new SteamError(`Steam did not take the change (answer ${u.status}). Reload the page and try again.`);
	const r = await withToken((t) => {
		const fd = new FormData();
		fd.append('input_protobuf_encoded', proto(fields));
		return tfetch(`https://api.steampowered.com/${iface}/${method}/v1?access_token=${encodeURIComponent(t)}`, { method: 'POST', body: fd, credentials: 'omit' });
	}, true);
	if (!r.ok) throw new SteamError(r.status === 429 ? 'Steam says: too many changes at once. Wait a minute and try again.' : r.status === 401 || r.status === 403 ? SIGNED_OUT : `Steam answered ${r.status}`);
	const er2 = r.headers.get('x-eresult');
	if (er2 && er2 !== '1') throw new SteamError(er2 === '15' ? 'Steam refused it (you may no longer own this item).' : `Steam refused it (code ${er2})`);
}

/** GET a web API method. With need=false the token is added when there is one (public methods). */
async function apiGet(iface: string, method: string, params: Record<string, string>, need = true): Promise<any> {
	const r = await withToken((t) => {
		const q = new URLSearchParams(need && t ? { ...params, access_token: t } : params);
		return tfetch(`https://api.steampowered.com/${iface}/${method}/v1?${q}`, { credentials: 'omit' });
	}, need);
	if (!r.ok) throw new SteamError(`Steam answered ${r.status}`);
	const j = await r.json();
	if (!j || typeof j !== 'object' || !j.response || typeof j.response !== 'object') throw new SteamError('Steam sent an empty answer');
	return j.response;
}

const toItem = (v: any, small = false): Item | null => {
	const id = String(v?.communityitemid ?? '0');
	if (!/^\d+$/.test(id) || id === '0') return null;
	const it: Item = { id };
	if (Number(v.appid) > 0) it.appid = Number(v.appid);
	const title = v.item_title || v.name;
	if (title) it.title = String(title).slice(0, 120);
	// frames and animated avatars: the small picture is plenty for a card (and much lighter)
	const img = cleanImg(small ? v.image_small || v.image_large : v.image_large || v.image_small);
	if (img) it.img = img;
	return it;
};

export interface Equipped {
	background: Item | null;
	miniProfile: Item | null;
	frame: Item | null;
	animAvatar: Item | null;
	gameProfile: Item | null;
}

export async function equipped(sid: string): Promise<Equipped> {
	// Steam always lists every slot ({} when empty): no slots at all means it didn't really answer
	const ok = (r: any) => !!r && ['profile_background', 'avatar_frame', 'animated_avatar'].some((k) => k in r);
	let r = await apiGet('IPlayerService', 'GetProfileItemsEquipped', { steamid: sid, language: 'english' }, false).catch(() => undefined);
	// the public answer can be empty (private profile): ask the signed-in way
	if (!ok(r)) r = await equippedUm(sid).catch(() => undefined);
	if (!ok(r)) throw new SteamError('Steam did not say what your profile has equipped. Try again in a moment.');
	return {
		background: toItem(r.profile_background),
		miniProfile: toItem(r.mini_profile_background ?? r.miniprofile_background),
		frame: toItem(r.avatar_frame, true),
		animAvatar: toItem(r.animated_avatar, true),
		gameProfile: toItem(r.profile_modifier),
	};
}

/** All Points Shop items you own, by communityitemid (to show pictures for presets that only kept ids). */
/** One ProfileItem message, in the JSON shape of the web API. */
function umItem(b: Uint8Array) {
	const m = readProto(b);
	return { communityitemid: pNum(m, 1), image_small: pStr(m, 2), image_large: pStr(m, 3), name: pStr(m, 4), item_title: pStr(m, 5), appid: Number(pNum(m, 7) || 0) };
}

/** GetProfileItemsEquipped through the community route (signed in: works for a private profile too). */
async function equippedUm(sid: string): Promise<any> {
	const q = new URLSearchParams({ input_protobuf_encoded: proto([[1, { fixed64: BigInt(sid) }], [2, 'english']]) });
	const r = await tfetch(`${umUrl('IPlayerService', 'GetProfileItemsEquipped')}?${q}`, { credentials: 'same-origin', headers: { Accept: 'application/octet-stream' } });
	const er = r.headers.get('x-eresult');
	if (!r.ok || er !== '1' || /text\/html/.test(r.headers.get('content-type') ?? '')) throw new SteamError(`Steam answered ${r.status}${er ? ` (code ${er})` : ''}`);
	const top = readProto(new Uint8Array(await (await r.blob()).arrayBuffer()));
	const one = (n: number) => {
		const v = top.get(n)?.[0];
		return v instanceof Uint8Array ? umItem(v) : {};
	};
	return { profile_background: one(1), mini_profile_background: one(2), avatar_frame: one(3), animated_avatar: one(4), profile_modifier: one(5) };
}

/** GetProfileItemsOwned through the community route (protobuf answer), as the JSON shape of the web API. */
async function ownedUm(): Promise<any> {
	const q = new URLSearchParams({ input_protobuf_encoded: proto([[1, 'english']]) });
	const r = await tfetch(`${umUrl('IPlayerService', 'GetProfileItemsOwned')}?${q}`, { credentials: 'same-origin', headers: { Accept: 'application/octet-stream' } });
	const er = r.headers.get('x-eresult');
	if (!r.ok || er !== '1' || /text\/html/.test(r.headers.get('content-type') ?? '')) throw new SteamError(`Steam answered ${r.status}${er ? ` (code ${er})` : ''}`);
	const top = readProto(new Uint8Array(await (await r.blob()).arrayBuffer()));
	const list = (n: number) => (top.get(n) ?? []).filter((v): v is Uint8Array => v instanceof Uint8Array).map(umItem);
	return { profile_backgrounds: list(1), mini_profile_backgrounds: list(2), avatar_frames: list(3), animated_avatars: list(4), profile_modifiers: list(5) };
}

export async function owned(): Promise<Map<string, Item>> {
	const r = await ownedUm().catch(() => apiGet('IPlayerService', 'GetProfileItemsOwned', { language: 'english' }));
	const map = new Map<string, Item>();
	for (const [k, small] of [
		['profile_backgrounds', false],
		['mini_profile_backgrounds', false],
		['avatar_frames', true],
		['animated_avatars', true],
		['profile_modifiers', false],
	] as const) {
		for (const v of Array.isArray(r[k]) ? r[k] : []) {
			const it = toItem(v, small);
			if (it) map.set(it.id, it);
		}
	}
	return map;
}

/** The profile editor's own data (from a fresh copy of the editor page, read as text: no frames, no scripts). */
export interface EditData {
	edit: any;
	badges: any;
	showcases: Showcases;
	/** what Steam calls each showcase, by scKey: type and purchase id (from the editor's own lists, in the page's language) */
	scNames: Map<string, string>;
}

async function fetchDoc(url: string): Promise<Document> {
	const r = await tfetch(url, { credentials: 'include' });
	if (!r.ok) throw new SteamError(`Steam answered ${r.status}`);
	if (/\/login\//.test(r.url)) throw new SteamError(SIGNED_OUT);
	return new DOMParser().parseFromString(await r.text(), 'text/html');
}

function readConfig(doc: Document) {
	const el = doc.getElementById('profile_edit_config');
	const parse = (name: string) => {
		try {
			const v = el?.getAttribute(name);
			return v ? JSON.parse(v) : undefined;
		} catch {
			return undefined;
		}
	};
	return { edit: parse('data-profile-edit'), badges: parse('data-profile-badges') };
}

/** The chosen option. Steam marks two in some lists (an empty one, then the real one): a browser takes the last. */
const chosenOf = (sel: HTMLSelectElement) => [...sel.querySelectorAll('option[selected]')].pop();

/** Showcase fields as the editor page holds them, the way a real form submit would send them. */
function readShowcases(doc: Document): Showcases {
	const pairs: Showcases = [];
	const sels = [...doc.querySelectorAll<HTMLSelectElement>('select[name="profile_showcase[]"]')];
	const pids = [...doc.querySelectorAll<HTMLInputElement>('input[name="profile_showcase_purchaseid[]"]')];
	sels.forEach((sel, i) => {
		const opt = chosenOf(sel);
		const type = opt?.getAttribute('value') ?? sel.value;
		// the purchase id is on the chosen option; the hidden field is empty until Steam's own script fills it from there
		const pid = opt?.getAttribute('data-purchaseid') ?? (doc.getElementById(`showcase_${i}_purchaseid`) as HTMLInputElement | null)?.value ?? pids[i]?.value;
		if (pid === undefined) throw new SteamError('Could not read your showcase slots');
		pairs.push(['profile_showcase[]', type], ['profile_showcase_purchaseid[]', pid]);
	});
	doc.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('[name^="rgShowcaseConfig"], [name^="profile_showcase_style"]').forEach((f) => {
		if ((f as HTMLInputElement).disabled) return;
		if (f instanceof HTMLInputElement && (f.type === 'checkbox' || f.type === 'radio') && !f.hasAttribute('checked')) return;
		const v = f instanceof HTMLSelectElement ? (chosenOf(f)?.getAttribute('value') ?? f.value) : f instanceof HTMLTextAreaElement ? f.textContent ?? '' : f.getAttribute('value') ?? '';
		pairs.push([f.name, v]);
	});
	return cleanShowcases(pairs);
}

export const scKey = (type: string, pid: string) => `${type}_${/^0*$/.test(pid) ? '' : pid}`;

export async function editData(sid: string): Promise<EditData> {
	const doc = await fetchDoc(`${profileUrl(sid)}/edit/showcases`);
	const { edit, badges } = readConfig(doc);
	if (!edit) throw new SteamError('Could not read your profile settings from Steam');
	const scNames = new Map<string, string>();
	doc.querySelectorAll('select[name="profile_showcase[]"] option').forEach((o) => {
		const k = o.getAttribute('value') ?? '';
		// without the notes Steam adds behind a name ("[Level 3]", "- No valid items to showcase")
		const n = (o.textContent ?? '')
			.replace(/\s+/g, ' ')
			.replace(/ - No valid items.*$/, '')
			.replace(/\s*\[[^\]]*\]\s*$/, '')
			.trim();
		// a type can be listed twice: the free one and the one bought in the Points Shop, with another name
		if (/^\d+$/.test(k) && k !== '0' && n) scNames.set(scKey(k, o.getAttribute('data-purchaseid') ?? ''), n);
	});
	return { edit, badges, showcases: readShowcases(doc), scNames };
}

/** Download the uploaded avatar picture as base64 (no data: prefix). */
export async function avatarB64(hash: string): Promise<string> {
	const r = await tfetch(`https://avatars.fastly.steamstatic.com/${hash}_full.jpg`, { credentials: 'omit' });
	if (!r.ok) throw new SteamError(`avatar ${r.status}`);
	const blob = await r.blob();
	return await new Promise<string>((res, rej) => {
		const fr = new FileReader();
		fr.onload = () => res(String(fr.result).split(',')[1] ?? '');
		fr.onerror = () => rej(fr.error);
		fr.readAsDataURL(blob);
	});
}

export interface Captured {
	preset: Omit<Preset, 'id' | 'name' | 'kind'>;
	/** the uploaded picture ('' for an animated avatar, or when it couldn't be downloaded) */
	avatar: string;
	/** the uploaded picture couldn't be downloaded */
	avatarMissing: boolean;
	/** the picture (also the one beneath an animated avatar) couldn't be downloaded */
	pictureMissing: boolean;
	showcases: Showcases;
}

/** The current look of your profile, as a preset (not saved yet). */
export async function capture(sid: string, opts: { name: boolean; summary: boolean }, l?: Live): Promise<Captured> {
	const [eq, ed] = l ? [l.eq, { edit: l.edit, badges: l.badges, showcases: l.showcases }] : await Promise.all([equipped(sid), editData(sid)]);
	const e = ed.edit ?? {};
	const hash = String(e.strAvatarHash ?? '').toLowerCase();
	const fav = ed.badges?.FavoriteBadge ?? {};
	const has: Preset['has'] = { gameProfile: true, theme: true, background: true, miniProfile: true, frame: true, avatar: true, badge: true, showcases: ed.showcases.length > 0 };
	// the editor page didn't give the badge or the theme: then this preset doesn't touch it (never "none" by mistake)
	if (!(ed.badges && typeof ed.badges === 'object' && 'FavoriteBadge' in ed.badges)) delete has.badge;
	if (!(e.ActiveTheme && typeof e.ActiveTheme === 'object')) delete has.theme;
	const preset: Captured['preset'] = {
		v: 2,
		savedAt: Date.now(),
		steamId: sid,
		persona: String(e.strPersonaName ?? ''),
		has,
		theme: normTheme(e.ActiveTheme?.theme_id),
		gameProfile: eq.gameProfile,
		background: eq.background,
		miniProfile: eq.miniProfile,
		frame: eq.frame,
		animAvatar: eq.animAvatar,
		avatarHash: /^[0-9a-f]{40}$/.test(hash) ? hash : '',
		badge: { badgeid: normBadge(fav.badgeid), communityitemid: normBadge(fav.communityitemid) },
	};
	if (opts.name) has.name = true;
	if (opts.summary) has.summary = true;
	if (opts.name || opts.summary)
		preset.text = {
			persona: opts.name ? String(e.strPersonaName ?? '') : '',
			real: opts.name ? String(e.strRealName ?? '') : '',
			summary: opts.summary ? String(e.strSummary ?? '') : '',
		};
	let avatar = '';
	// the picture is kept even under an animated avatar, so it can come back later
	if (preset.avatarHash) avatar = await avatarB64(preset.avatarHash).catch(() => '');
	const avatarMissing = !eq.animAvatar && !avatar;
	// no picture to restore: then this preset simply doesn't touch the avatar
	if (avatarMissing) delete has.avatar;
	return { preset, avatar, avatarMissing, pictureMissing: !!preset.avatarHash && !avatar, showcases: ed.showcases };
}

// ---------------------------------------------------------------- applying

async function uploadOnce(b64: string, sid: string): Promise<string> {
	const bin = atob(b64);
	const arr = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
	const fd = new FormData();
	fd.append('MAX_FILE_SIZE', '1048576');
	fd.append('type', 'player_avatar_image');
	fd.append('sId', sid);
	fd.append('sessionid', sessionId());
	fd.append('doSub', '1');
	fd.append('json', '1');
	fd.append('avatar', new Blob([arr], { type: 'image/jpeg' }), 'avatar.jpg');
	const r = await tfetch('https://steamcommunity.com/actions/FileUploader', { method: 'POST', body: fd, credentials: 'include' });
	const text = await r.text();
	let j: any;
	try {
		j = JSON.parse(text);
	} catch {
		throw new SteamError(`Steam refused the picture (${text.trim().replace(/^#/, '').slice(0, 80) || r.status}). Wait a minute and try again.`);
	}
	if (!j?.success) throw new SteamError(j?.message || 'Steam refused the picture');
	const h = String(j?.hash ?? '').toLowerCase();
	return /^[0-9a-f]{40}$/.test(h) ? h : '';
}

/** Upload a picture as your avatar (one retry: Steam often refuses the first of several quick uploads). */
async function uploadAvatar(b64: string, sid: string): Promise<string> {
	try {
		return await uploadOnce(b64, sid);
	} catch {
		await sleep(1500);
		return uploadOnce(b64, sid);
	}
}

async function postEdit(sid: string, body: URLSearchParams): Promise<void> {
	const r = await tfetch(`${profileUrl(sid)}/edit/`, { method: 'POST', body, credentials: 'include', headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' } });
	if (!r.ok) throw new SteamError(`Steam answered ${r.status}`);
	let j: any;
	try {
		j = JSON.parse(await r.text());
	} catch {
		// we asked for JSON (json=1): a web page instead means it wasn't taken (signed out, error page)
		throw new SteamError(/\/login\//.test(r.url) ? SIGNED_OUT : 'Steam did not take the change');
	}
	if (!j || (j.success !== 1 && j.success !== true)) throw new SteamError(j?.errmsg || j?.message || `Steam refused it (code ${j?.success})`);
}

/** What the live profile looks like right now (for "same as now" marks and the check afterwards). */
export interface Live {
	eq: Equipped;
	edit: any;
	badges: any;
	showcases: Showcases;
	scNames: Map<string, string>;
	at: number;
}

export async function live(sid: string): Promise<Live> {
	const [eq, ed] = await Promise.all([equipped(sid), editData(sid)]);
	return { eq, edit: ed.edit, badges: ed.badges, showcases: ed.showcases, scNames: ed.scNames, at: Date.now() };
}

const idOf = (i?: Item | null) => i?.id ?? '0';
export const liveTheme = (l: Live) => normTheme(l.edit?.ActiveTheme?.theme_id);
export const liveHash = (l: Live) => String(l.edit?.strAvatarHash ?? '').toLowerCase();
const liveBadge = (l: Live) => {
	const f = l.badges?.FavoriteBadge ?? {};
	return `${normBadge(f.badgeid)}/${normBadge(f.communityitemid)}`;
};
const isSlot = (k: string) => k === 'profile_showcase[]' || k === 'profile_showcase_purchaseid[]';
const scVals = (sc: Showcases, k: string) => sc.filter(([n]) => n === k).map(([, v]) => v);
// a showcase's own fields are named after its type and its slot's purchase id ("rgShowcaseConfig[4_0][0][appid]")
const scGroup = scKey;
const SC_FIELD = /^(rgShowcaseConfig\[\d+_|profile_showcase_style_\d+_)(\d*)/;
const noPid = (pid: string) => /^0*$/.test(pid);
/**
 * A preset from another account names the fields of a bought showcase slot after that account's purchase id. Where
 * the same slot is a bought one here too, those fields are sent under this account's id for that slot (a plain
 * rename, nothing is asked of Steam). Left alone whenever it isn't one clear id for one id: free slots (they share
 * the id 0), an id used by two slots, or an id the preset already uses elsewhere.
 */
function scRenames(want: Showcases, wp: string[], hp: string[]): Map<string, string> {
	const map = new Map<string, string>();
	const bad = new Set<string>();
	const n = Math.min(wp.length, hp.length);
	for (let i = 0; i < n; i++) {
		const from = wp[i] ?? '';
		const to = hp[i] ?? '';
		if (noPid(from) || noPid(to) || from === to) continue;
		if (map.has(from) && map.get(from) !== to) bad.add(from);
		map.set(from, to);
	}
	for (const b of bad) map.delete(b);
	// every purchase id the preset itself uses (slots and field names)
	const own = new Set<string>(wp.filter((p) => !noPid(p)));
	for (const [k] of want) {
		const m = isSlot(k) ? null : k.match(SC_FIELD);
		if (m && !noPid(m[2])) own.add(m[2]);
	}
	// taking one rename out can make another one unsafe (two ids swapped), so look again until nothing changes
	for (let again = true; again; ) {
		again = false;
		const targets = [...map.values()];
		for (const [from, to] of [...map]) {
			const twice = targets.filter((t) => t === to).length > 1;
			if (twice || (own.has(to) && !map.has(to))) {
				map.delete(from);
				again = true;
			}
		}
	}
	return map;
}
/**
 * Presets saved up to 1.6.0 lost the purchase ids. Steam allows the free showcase of a type only once, so a second free
 * one of the same type was a bought one: it gets the id of one Steam offers and the preset doesn't use yet.
 */
function scHeal(want: Showcases, offered?: Map<string, string>): Showcases {
	if (!offered) return want;
	const wt = scVals(want, 'profile_showcase[]');
	const wp = scVals(want, 'profile_showcase_purchaseid[]');
	const used = new Set(wt.map((t, i) => scKey(t, wp[i] ?? '')));
	const free = new Set<string>();
	let i = 0;
	return want.map(([k, v]): [string, string] => {
		if (k !== 'profile_showcase_purchaseid[]') return [k, v];
		const t = wt[i++] ?? '';
		if (!noPid(v) || !t || t === '0') return [k, v];
		if (!free.has(t)) {
			free.add(t);
			return [k, v];
		}
		const key = [...offered.keys()].find((x) => x.startsWith(`${t}_`) && x !== `${t}_` && !used.has(x));
		if (!key) return [k, v];
		used.add(key);
		return [k, key.slice(t.length + 1)];
	});
}
/**
 * The showcase form to send: the slots the profile has right now (never fewer, each with its own purchase id), with
 * the preset's showcase type in the slots the preset holds. A live slot the preset doesn't hold stays as it is, with
 * its own fields; a slot only the preset holds (it was saved on another account, or with more slots) is left out.
 * `offered`: the showcases Steam's editor lists (by scKey). There the purchase id belongs to the showcase chosen, not to
 * the slot, so one that Steam still offers goes with the id it was saved with (a bought one stays the bought one).
 */
function scForm(want: Showcases, have: Showcases, offered?: Map<string, string>): Showcases {
	want = scHeal(want, offered);
	const wt = scVals(want, 'profile_showcase[]');
	const ht = scVals(have, 'profile_showcase[]');
	const wp = scVals(want, 'profile_showcase_purchaseid[]').slice(0, wt.length);
	const hp = scVals(have, 'profile_showcase_purchaseid[]').map((pid, i) => {
		if (i >= wt.length) return pid;
		const mine = wp[i] ?? '';
		// an empty slot has no id of its own, whatever was in the slot before
		if (!wt[i] || wt[i] === '0') return noPid(mine) ? mine : '';
		return offered?.has(scKey(wt[i], mine)) ? mine : pid;
	});
	const renames = scRenames(want, wp, hp);
	const renamed = (k: string) => (renames.size ? k.replace(SC_FIELD, (all, head: string, pid: string) => (renames.has(pid) ? head + renames.get(pid) : all)) : k);
	const out: Showcases = [];
	const used = new Set<string>();
	const kept = new Set<string>();
	ht.forEach((t, i) => {
		const mine = i < wt.length;
		const type = mine ? wt[i] : t;
		const pid = hp[i] ?? '';
		out.push(['profile_showcase[]', type], ['profile_showcase_purchaseid[]', pid]);
		(mine ? used : kept).add(scGroup(type, pid));
	});
	// fields of a showcase in a kept slot come from the live page, not from the preset
	const liveOnly = (k: string) => {
		const m = k.match(/^(?:rgShowcaseConfig\[|profile_showcase_style_)(\d+)_(\d*)/);
		if (!m) return false;
		const g = scGroup(m[1], m[2]);
		return kept.has(g) && !used.has(g);
	};
	for (const f of want) {
		if (isSlot(f[0])) continue;
		const k = renamed(f[0]);
		if (!liveOnly(k)) out.push([k, f[1]]);
	}
	for (const f of have) if (!isSlot(f[0]) && liveOnly(f[0])) out.push(f);
	return out;
}
/**
 * Showcases compared the way Steam sees them: what would be sent (see scForm) has the same slots in order, and every
 * field of a showcase that is shown has the same value live. The form also holds settings of showcases that aren't shown:
 * Steam ignores those, so they don't count.
 */
function scSame(want: Showcases, have: Showcases, offered?: Map<string, string>): boolean {
	if (!have.some(([k]) => k === 'profile_showcase[]')) return false;
	const sent = scForm(want, have, offered);
	// '' and '0' both mean a free slot
	const slots = (sc: Showcases) => JSON.stringify(sc.filter(([k]) => isSlot(k)).map(([k, v]) => (k === 'profile_showcase_purchaseid[]' && noPid(v) ? [k, ''] : [k, v])));
	if (slots(sent) !== slots(have)) return false;
	const group = (sc: Showcases) => {
		const m = new Map<string, string[]>();
		for (const [k, v] of sc) if (!isSlot(k)) m.set(k, [...(m.get(k) ?? []), v]);
		return m;
	};
	const live = group(have);
	const pids = scVals(sent, 'profile_showcase_purchaseid[]');
	const shown = new Set(scVals(sent, 'profile_showcase[]').map((t, i) => scGroup(t, pids[i] ?? '')));
	for (const [k, vals] of group(sent)) {
		const m = k.match(/^(?:rgShowcaseConfig\[|profile_showcase_style_)(\d+)_(\d*)/);
		if (m && !shown.has(scGroup(m[1], m[2]))) continue;
		if (JSON.stringify(vals) !== JSON.stringify(live.get(k) ?? [])) return false;
	}
	return true;
}

/** The artwork a preset shows first: its Featured Artwork showcase (type 22), else the first one of an Artwork showcase (13). '' = none. */
export function artOf(sc: Showcases): string {
	const types = scVals(sc, 'profile_showcase[]');
	const pids = scVals(sc, 'profile_showcase_purchaseid[]');
	for (const want of ['22', '13'])
		for (const [i, t] of types.entries()) {
			if (t !== want) continue;
			// only showcases that are in a slot: the form also holds settings of ones that aren't shown
			for (const [k, v] of sc) {
				const m = k.match(/^rgShowcaseConfig\[(\d+)_(\d*)\]\[\d+\]\[publishedfileid\]$/);
				if (m && scKey(m[1], m[2]) === scKey(t, pids[i] ?? '') && /^[1-9]\d{0,19}$/.test(v)) return v;
			}
		}
	return '';
}

/** A small still picture of an artwork (the originals, often GIFs, are several MB). '' when Steam shows none. */
export async function artStill(id: string, width = 240): Promise<string> {
	const doc = await fetchDoc(`https://steamcommunity.com/sharedfiles/filedetails/?id=${id}`);
	const src = doc.getElementById('ActualMedia')?.getAttribute('src') || doc.querySelector('meta[property="og:image"]')?.getAttribute('content') || '';
	if (!/^https:\/\/([\w-]+\.)+(steamusercontent|steamstatic|akamaihd)\.(com|net)\//.test(src)) return '';
	const img = new Image();
	img.crossOrigin = 'anonymous';
	await new Promise<void>((res, rej) => {
		const t = setTimeout(() => {
			img.src = '';
			rej(new SteamError('The picture took too long'));
		}, 20000);
		img.onload = () => (clearTimeout(t), res());
		img.onerror = () => (clearTimeout(t), rej(new SteamError('The picture could not be loaded')));
		img.src = src;
	});
	if (!img.naturalWidth) return '';
	const cv = document.createElement('canvas');
	cv.width = Math.min(width, img.naturalWidth);
	cv.height = Math.max(1, Math.min(600, Math.round((img.naturalHeight * cv.width) / img.naturalWidth)));
	cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, (img.naturalHeight * cv.width) / img.naturalWidth);
	return cv.toDataURL('image/webp', 0.82);
}

export interface ScSlot {
	/** showcase type now and after applying ('0' or '' = empty slot) */
	now: string;
	then: string;
	/** their purchase ids ('' or '0' = a free one) */
	nowPid: string;
	pid: string;
	changed: boolean;
}
/** What applying the preset's showcases does to each slot of the profile, compared the way scSame does. */
export function scDiff(want: Showcases, have: Showcases, offered?: Map<string, string>): ScSlot[] {
	const sent = scForm(want, have, offered);
	const then = scVals(sent, 'profile_showcase[]');
	const hp = scVals(have, 'profile_showcase_purchaseid[]');
	const pids = scVals(sent, 'profile_showcase_purchaseid[]');
	const fields = (sc: Showcases, g: string) => {
		const m = new Map<string, string>();
		for (const [k, v] of sc) {
			const f = k.match(/^(?:rgShowcaseConfig\[|profile_showcase_style_)(\d+)_(\d*)/);
			if (f && scGroup(f[1], f[2]) === g) m.set(k, `${m.get(k) ?? ''}\n${v}`);
		}
		return m;
	};
	return scVals(have, 'profile_showcase[]').map((now, i) => {
		const t = then[i] ?? now;
		const g = scGroup(t, pids[i] ?? '');
		const live = fields(have, g);
		return { now, then: t, nowPid: hp[i] ?? '', pid: pids[i] ?? '', changed: scKey(now, hp[i] ?? '') !== g || [...fields(sent, g)].some(([k, v]) => live.get(k) !== v) };
	});
}

/** A badge's name and picture, wherever Steam's badge data of the editor page holds it. */
export function badgeInfo(badges: any, b: { badgeid?: string; communityitemid?: string } | undefined): { name: string; img: string } {
	const out = { name: '', img: '' };
	const cid = normBadge(b?.communityitemid);
	const bid = normBadge(b?.badgeid);
	if (!cid && !bid) return out;
	const walk = (v: any, depth: number): boolean => {
		if (!v || typeof v !== 'object' || depth > 5) return false;
		if (cid ? normBadge(v.communityitemid) === cid : normBadge(v.badgeid) === bid && !normBadge(v.communityitemid)) {
			const name = [v.name, v.title, v.badge_name].find((x) => typeof x === 'string' && x);
			const img = [v.icon, v.image, v.icon_url, v.image_url].find((x) => typeof x === 'string' && /^https:\/\/[\w.-]+\.(steamstatic|akamaihd)\.(com|net)\//.test(x));
			out.name ||= name ?? '';
			out.img ||= img ?? '';
			if (out.name) return true;
		}
		return Object.values(v).some((x) => walk(x, depth + 1));
	};
	walk(badges, 0);
	return out;
}

/** True when this part of the preset already matches the live profile (showcases: give the preset's fields). */
export function same(p: Preset, part: PartId, l: Live, sc?: Showcases): boolean {
	switch (part) {
		case 'gameProfile':
			return idOf(p.gameProfile) === idOf(l.eq.gameProfile);
		case 'theme':
			return (p.theme ?? '') === liveTheme(l);
		case 'background':
			return idOf(p.background) === idOf(l.eq.background);
		case 'miniProfile':
			return idOf(p.miniProfile) === idOf(l.eq.miniProfile);
		case 'frame':
			return idOf(p.frame) === idOf(l.eq.frame);
		case 'avatar':
			return p.animAvatar ? idOf(p.animAvatar) === idOf(l.eq.animAvatar) : !l.eq.animAvatar && !!p.avatarHash && p.avatarHash === liveHash(l);
		case 'badge':
			return `${p.badge?.badgeid ?? ''}/${p.badge?.communityitemid ?? ''}` === liveBadge(l);
		case 'showcases':
			return !!sc && sc.length > 0 && scSame(sc, l.showcases, l.scNames);
		case 'name':
			return !!p.text && p.text.persona === String(l.edit?.strPersonaName ?? '') && p.text.real === String(l.edit?.strRealName ?? '');
		case 'summary':
			return !!p.text && p.text.summary === String(l.edit?.strSummary ?? '');
		default:
			return false;
	}
}

export type StepState = 'run' | 'ok' | 'same' | 'fail';

export interface ApplyInput {
	sid: string;
	preset: Preset;
	parts: PartId[];
	/** uploaded avatar picture (base64) when the avatar part is applied */
	avatar: string;
	showcases: Showcases;
	live: Live;
}

/** Apply the chosen parts, one at a time, reporting each step. Returns the new avatar hash if a picture was uploaded. */
export async function apply(a: ApplyInput, report: (part: PartId, state: StepState, note?: string) => void): Promise<{ avatarHash?: string }> {
	const { sid, preset: p, parts, avatar, showcases } = a;
	let l = a.live;
	// decided once, from the read the backup was made from: a later re-read must not post showcases the backup lacks
	const scRead = a.live.showcases.some(([k]) => k === 'profile_showcase[]');
	const out: { avatarHash?: string } = {};
	let gpDone = false;
	const run = async (part: PartId, fn: () => Promise<void | string>) => {
		if (!parts.includes(part)) return;
		if (same(p, part, l, showcases)) return report(part, 'same');
		report(part, 'run');
		try {
			const note = await fn();
			report(part, 'ok', note || undefined);
		} catch (e: any) {
			report(part, 'fail', String(e?.message ?? e));
		}
		await sleep(250);
	};
	await run('gameProfile', async () => {
		const cur = l.eq.gameProfile;
		if (p.gameProfile) await api('IQuestService', 'ActivateProfileModifierItem', [[1, p.gameProfile.appid ?? 0], [2, BigInt(p.gameProfile.id)], [3, true]]);
		else if (cur) await api('IQuestService', 'ActivateProfileModifierItem', [[1, cur.appid ?? 0], [2, BigInt(cur.id)], [3, false]]);
		// a game profile can bring its own background and theme: look again before the next parts
		await sleep(400);
		const [eq, ed] = await Promise.all([equipped(sid).catch(() => undefined), editData(sid).catch(() => undefined)]);
		l = { ...l, eq: eq ?? { ...l.eq, gameProfile: p.gameProfile ?? null }, ...(ed ? { edit: ed.edit, badges: ed.badges, showcases: ed.showcases } : {}) };
		gpDone = true;
		return p.gameProfile ? undefined : 'Game profile turned off';
	});
	// a colour theme only shows without a game profile
	if (!p.gameProfile && !l.eq.gameProfile) await run('theme', () => api('IPlayerService', 'SetProfileTheme', [[1, p.theme ?? '']]));
	else if (parts.includes('theme') && !p.gameProfile)
		report(
			'theme',
			'fail',
			parts.includes('gameProfile') && !gpDone
				? 'The game profile could not be turned off, so the theme cannot show.'
				: p.has.gameProfile
					? 'A game profile is still on. Tick Game profile too, to turn it off.'
					: "A game profile is on. Turn it off in Steam's profile editor first.",
		);
	await run('background', () => api('IPlayerService', 'SetProfileBackground', [[1, BigInt(idOf(p.background))]]));
	await run('miniProfile', () => api('IPlayerService', 'SetMiniProfileBackground', [[1, BigInt(idOf(p.miniProfile))]]));
	await run('frame', () => api('IPlayerService', 'SetAvatarFrame', [[1, BigInt(idOf(p.frame))]]));
	await run('avatar', async () => {
		const sameHash = !!p.avatarHash && p.avatarHash === liveHash(l);
		// check before changing anything: a picture preset needs its saved picture
		if (!p.animAvatar && !sameHash && !avatar) throw new SteamError('This preset has no saved picture');
		if (p.animAvatar) {
			// the animated avatar first; the picture beneath it is a bonus and never fails the step
			await api('IPlayerService', 'SetAnimatedAvatar', [[1, BigInt(p.animAvatar.id)]]);
			if (sameHash || !avatar) return undefined;
			try {
				const h = await uploadAvatar(avatar, sid);
				if (h) out.avatarHash = h;
				return undefined;
			} catch {
				return 'Animated avatar set; the picture beneath it could not be updated';
			}
		}
		if (!sameHash) {
			const h = await uploadAvatar(avatar, sid);
			if (h) out.avatarHash = h;
		}
		// an animated avatar would stay on top of the picture: take it off
		if (l.eq.animAvatar) {
			await api('IPlayerService', 'SetAnimatedAvatar', [[1, 0n]]);
			if (sameHash) return 'Animated avatar taken off';
		}
		return undefined;
	});
	await run('badge', async () => {
		const b = p.badge;
		if (b?.communityitemid) return api('IPlayerService', 'SetFavoriteBadge', [[1, BigInt(b.communityitemid)]]);
		if (b?.badgeid) return api('IPlayerService', 'SetFavoriteBadge', [[2, Number(b.badgeid)]]);
		return api('IPlayerService', 'SetFavoriteBadge', []);
	});
	await run('showcases', async () => {
		if (!showcases.some(([k]) => k === 'profile_showcase[]')) throw new SteamError('This preset has no showcases saved');
		// without the live slots nothing is sent: the form must hold every slot the profile has
		if (!scRead || !l.showcases.some(([k]) => k === 'profile_showcase[]')) throw new SteamError('Could not read your current showcases, so nothing was sent');
		const body = new URLSearchParams();
		body.append('sessionID', sessionId());
		body.append('type', 'showcases');
		body.append('json', '1');
		const hide = l.edit?.ProfilePreferences?.hide_profile_awards;
		if (hide !== undefined && hide !== null) body.append('hide_profile_awards', String(Number(hide) ? 1 : 0));
		for (const [k, v] of scForm(showcases, l.showcases, l.scNames)) body.append(k, v);
		await postEdit(sid, body);
	});
	// name and summary are one form at Steam, so both go in one request: with two, the second could read the editor
	// before Steam shows the first change, and send the old text back over it
	const sendText = async (name: boolean, summary: boolean) => {
		if (!p.text) throw new SteamError('This preset has no name or summary saved');
		// read the editor again just before: everything not chosen is sent back exactly as it is now
		const e = (await editData(sid)).edit ?? {};
		const loc = e.LocationData;
		if (!('strCustomURL' in e) || !loc || typeof loc !== 'object') throw new SteamError('Could not read your custom URL and location, so nothing was sent (they would be lost)');
		if ((!name && !('strPersonaName' in e && 'strRealName' in e)) || (!summary && !('strSummary' in e))) throw new SteamError('Could not read your current name and summary, so nothing was sent (they would be lost)');
		const body = new URLSearchParams();
		body.append('sessionID', sessionId());
		body.append('type', 'profileSave');
		body.append('json', '1');
		body.append('personaName', (name && p.text.persona) || String(e.strPersonaName ?? ''));
		body.append('real_name', name ? p.text.real : String(e.strRealName ?? ''));
		body.append('summary', summary ? p.text.summary : String(e.strSummary ?? ''));
		body.append('customURL', String(e.strCustomURL ?? ''));
		body.append('country', String(loc.locCountryCode ?? ''));
		body.append('state', String(loc.locStateCode ?? ''));
		body.append('city', String(loc.locCityCode ?? ''));
		const hide = e.ProfilePreferences?.hide_profile_awards;
		if (hide !== undefined && hide !== null) body.append('hide_profile_awards', String(Number(hide) ? 1 : 0));
		await postEdit(sid, body);
	};
	const textParts = (['name', 'summary'] as const).filter((x) => parts.includes(x));
	const todo = textParts.filter((x) => !same(p, x, l));
	for (const x of textParts) report(x, todo.includes(x) ? 'run' : 'same');
	if (todo.length) {
		try {
			await sendText(todo.includes('name'), todo.includes('summary'));
			for (const x of todo) report(x, 'ok');
		} catch (e: any) {
			for (const x of todo) report(x, 'fail', String(e?.message ?? e));
		}
		await sleep(250);
	}
	return out;
}

/** After applying: the parts Steam does NOT show as the preset says (only parts that were applied or already the same). */
export async function check(p: Preset, parts: PartId[], sid: string, sc: Showcases, newHash?: string): Promise<Set<PartId>> {
	const l = await live(sid);
	const off = new Set<PartId>();
	for (const part of parts) {
		if (part === 'avatar' && !p.animAvatar) {
			if (l.eq.animAvatar || (newHash && newHash !== liveHash(l))) off.add('avatar');
		} else if (!same(p, part, l, sc)) off.add(part);
	}
	return off;
}
