// Background scan: reads the Steam account pages through the Lua backend
// (using the user's existing Steam login cookies), without opening any page.
import { mine } from '../../../frontend/suite/account';
import { steamName } from '../../../frontend/suite/gamestat';
import { isOffline, OFFLINE } from '../../../frontend/suite/online';
import { ChromeDevToolsProtocol } from 'millennium';
import {
	asObject,
	GiftRow,
	parseGiftHistory,
	parseInventoryHistory,
	parseLicenses,
	parsePurchaseHistory,
} from '../shared/gifts';

const STORE = 'https://store.steampowered.com';
const COMMUNITY = 'https://steamcommunity.com';

export type ScanState = { running: boolean; step: string; error?: string; counts?: Record<string, number> };

let state: ScanState = { running: false, step: '' };
const listeners = new Set<(s: ScanState) => void>();
function set(s: Partial<ScanState>) {
	state = { ...state, ...s };
	listeners.forEach((l) => l(state));
}
export const getScanState = () => state;
export function onScanState(cb: (s: ScanState) => void) {
	listeners.add(cb);
	return () => listeners.delete(cb);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Cookie = { name: string; value: string; domain: string };

function cookieMatches(host: string, domain: string) {
	const d = domain.replace(/^\./, '');
	return host === d || host.endsWith('.' + d);
}

async function getCookies(): Promise<Cookie[]> {
	const res: any = await ChromeDevToolsProtocol.send('Storage.getCookies' as any, {} as any);
	return (res?.cookies ?? []) as Cookie[];
}

function cookieHeader(cookies: Cookie[], host: string) {
	const jar = new Map<string, string>();
	for (const c of cookies) if (cookieMatches(host, c.domain)) jar.set(c.name, c.value);
	jar.set('Steam_Language', 'english'); // only for these requests, the browser's setting is untouched
	return { header: Array.from(jar, ([k, v]) => `${k}=${v}`).join('; '), sessionid: jar.get('sessionid') ?? '', loggedIn: jar.has('steamLoginSecure') };
}

interface Ctx {
	store: ReturnType<typeof cookieHeader>;
	community: ReturnType<typeof cookieHeader>;
	steamId: string;
}

async function fetchPage(ctx: Ctx, url: string, method: 'GET' | 'POST' = 'GET', body = ''): Promise<string> {
	// Steam answers 429 when pages are loaded too quickly: wait and try again.
	for (let attempt = 0; ; attempt++) {
		try {
			return await fetchOnce(ctx, url, method, body);
		} catch (e: any) {
			if (!/returned 429/.test(String(e?.message)) || attempt >= 3) throw e;
			set({ step: `Steam asked us to slow down, waiting ${30 * (attempt + 1)}s...` });
			await new Promise((r) => setTimeout(r, 30000 * (attempt + 1)));
		}
	}
}

async function fetchOnce(ctx: Ctx, url: string, method: 'GET' | 'POST', body: string): Promise<string> {
	// each login cookie only goes to its own site (the web API call carries its own token and gets no cookie)
	const cookie = url.startsWith(STORE + '/') ? ctx.store.header : url.startsWith(COMMUNITY + '/') ? ctx.community.header : '';
	const where = url.split('?')[0]; // never put the query (it can hold a token) in a message
	const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`Timed out loading ${where}`)), 45000));
	const res = asObject<{ status: number; body: any; error?: string }>(
		await Promise.race([backend.fetchSteam(url, cookie, method, body, navigator.userAgent), timeout]),
	);
	if (!res || res.error) throw new Error(`Could not load ${where}: ${res?.error || 'no response'}`);
	if (res.status >= 400) throw new Error(`Steam returned ${res.status} for ${where}`);
	return typeof res.body === 'string' ? res.body : JSON.stringify(res.body);
}

const parseHtml = (html: string) => new DOMParser().parseFromString(html, 'text/html');
const parseRows = (rowsHtml: string) => parseHtml(`<table><tbody>${rowsHtml}</tbody></table>`);

function extractCursor(html: string): Record<string, any> | null {
	const m = html.match(/g_historyCursor\s*=\s*(\{[^;]*?\})\s*;/);
	if (!m) return null;
	try {
		return JSON.parse(m[1]);
	} catch {
		return null;
	}
}

function cursorParams(cursor: Record<string, any>) {
	return Object.entries(cursor)
		.map(([k, v]) => `cursor%5B${encodeURIComponent(k)}%5D=${encodeURIComponent(String(v))}`)
		.join('&');
}

/** A raw copy of a page that could not be used, only while "Save troubleshooting files" is on
 *  (the backend checks the setting and refuses otherwise). The purchase history page is never saved. */
async function debug(name: string, html: string) {
	try {
		await mine(() => backend.saveGiftDebug(name, html.slice(0, 3_000_000)));
	} catch {}
}

/** A sign-in page, Steam's error page or nothing at all, instead of the page that was asked for. */
const wrongPage = (html: string) =>
	!html.trim() ||
	/g_steamID\s*=\s*false|<title>\s*(Sign In|Login|Error)\b|An error occurred while processing your request|There was a problem (accessing|loading)/i.test(html);

/** The rows of a "load more" answer. A JSON answer without rows is the end of the list (as Steam ends it);
 *  an answer that is no JSON object, or one Steam marks as failed (success false, error), means the list is cut short, so the step stops and the earlier file is kept.
 *  (A sign-in or error page is no JSON, so reading it has already failed before this.) */
function moreHtml(json: any, what: string): string {
	if (json && typeof json === 'object' && json.success !== false && json.success !== 0 && !json.error) return typeof json.html === 'string' ? json.html : '';
	throw new Error(`Steam stopped answering part-way through the ${what}; the earlier data was kept.`);
}

async function save(source: string, rows: GiftRow[]) {
	if ((await mine(() => backend.saveGiftSource(source, JSON.stringify(rows)))) !== true) throw new Error('Could not save ' + source);
}

/** Licenses: every product on the account with how it was acquired (paged, ~100 per page). */
async function scanLicenses(ctx: Ctx) {
	set({ step: 'Reading licenses...' });
	let url: string | null = `${STORE}/account/licenses/?l=english`;
	let rows: GiftRow[] = [];
	const seen = new Set<string>();
	let total = '';
	for (let page = 1; url && page <= 80; page++) {
		if (seen.has(url)) break;
		seen.add(url);
		const html = await fetchPage(ctx, url);
		const doc = parseHtml(html);
		if (!doc.querySelector('table.account_table')) {
			// a raw copy is only kept when the page could not be used and "Save troubleshooting files" is on
			await debug('licenses', html);
			if (page === 1) throw new Error('Not signed in to the Steam store (licenses page had no table).');
			// a half list must not replace the whole one saved earlier
			throw new Error('Steam stopped answering part-way through the licenses; the earlier data was kept.');
		}
		rows = rows.concat(parseLicenses(doc));
		total ||= (doc.querySelector('.license_paginator_ctn span')?.textContent ?? '').match(/of\s+([\d,]+)/)?.[1] ?? '';
		const next = doc.querySelector('a.license_paginator_next')?.getAttribute('href');
		url = next ? new URL(next, `${STORE}/account/licenses/`).toString() : null;
		if (url && !/[?&]l=/.test(url)) url += (url.includes('?') ? '&' : '?') + 'l=english';
		set({ step: `Reading licenses (page ${page + 1}${total ? ` of ~${Math.ceil(Number(total.replace(/,/g, '')) / 100)}` : ''}, ${rows.length} gifts so far)...` });
		if (url) await sleep(250);
	}
	return rows;
}

/** Purchase history, following "load more" until the end. */
async function scanPurchaseHistory(ctx: Ctx) {
	set({ step: 'Reading purchase history...' });
	const html = await fetchPage(ctx, `${STORE}/account/history/?l=english`);
	// a sign-in or error page must not be read as "no gifts" (that would replace the stored list with an empty one)
	if (!/wallet_history_table|wallet_table_row|g_historyCursor/.test(html)) {
		throw new Error('Not signed in to the Steam store (the purchase history page was not shown).');
	}
	let rows = parsePurchaseHistory(parseHtml(html));
	let cursor = extractCursor(html);
	for (let page = 2; cursor && page <= 300; page++) {
		set({ step: `Reading purchase history (page ${page}, ${rows.length} gifts so far)...` });
		await sleep(250);
		const body = `${cursorParams(cursor)}&sessionid=${encodeURIComponent(ctx.store.sessionid)}`;
		const json = asObject<any>(await fetchPage(ctx, `${STORE}/account/AjaxLoadMoreHistory/?l=english`, 'POST', body));
		const more = moreHtml(json, 'purchase history');
		if (!/wallet_table_row/.test(more)) break;
		rows = rows.concat(parsePurchaseHistory(parseRows(more)));
		const next = json.cursor ?? null;
		if (next && JSON.stringify(next) === JSON.stringify(cursor)) break; // Steam returned the same page again
		cursor = next;
	}
	return rows;
}

/** Inventory history (community), following the cursor until the end. */
async function scanInventoryHistory(ctx: Ctx) {
	set({ step: 'Reading inventory history...' });
	const base = `${COMMUNITY}/profiles/${ctx.steamId}/inventoryhistory/`;
	const html = await fetchPage(ctx, `${base}?l=english`);
	if (!/inventory_history|tradehistory|g_historyCursor/i.test(html)) {
		await debug('inventoryhistory', html);
		throw new Error('Not signed in to the Steam Community (the inventory history page was not shown).');
	}
	let rows = parseInventoryHistory(parseHtml(html));
	let cursor = extractCursor(html);
	for (let page = 2; cursor && page <= 500; page++) {
		set({ step: `Reading inventory history (page ${page}, ${rows.length} gifts so far)...` });
		await sleep(300);
		const url = `${base}?ajax=1&l=english&${cursorParams(cursor)}&sessionid=${encodeURIComponent(ctx.community.sessionid)}`;
		const json = asObject<any>(await fetchPage(ctx, url));
		const more = moreHtml(json, 'inventory history');
		if (!/tradehistoryrow/.test(more)) break;
		rows = rows.concat(parseInventoryHistory(parseHtml(more)));
		const next = json.cursor ?? null;
		if (next && JSON.stringify(next) === JSON.stringify(cursor)) break; // Steam returned the same page again
		cursor = next;
	}
	if (!rows.length) await debug('inventoryhistory', html);
	return rows;
}

/** Find the first 64-bit SteamID in any value. */
function findSteamId(v: unknown): string | undefined {
	const m = JSON.stringify(v ?? '').match(/7656119\d{10}/);
	return m?.[0];
}

const nameCache = new Map<string, string>();
async function profileName(ctx: Ctx, steamId: string): Promise<string | undefined> {
	if (nameCache.has(steamId)) return nameCache.get(steamId);
	try {
		const xml = await fetchPage(ctx, `${COMMUNITY}/profiles/${steamId}/?xml=1`);
		const m = xml.match(/<steamID><!\[CDATA\[([\s\S]*?)\]\]><\/steamID>/) ?? xml.match(/<steamID>([^<]*)<\/steamID>/);
		const name = m?.[1]?.trim() || undefined;
		if (name) nameCache.set(steamId, name);
		return name;
	} catch {
		return undefined;
	}
}

/** Steam's notification feed: "X sent you a gift" items carry the sender. */
async function scanNotifications(ctx: Ctx): Promise<GiftRow[] | null> {
	set({ step: 'Reading gift notifications...' });
	// Steam stopped answering this address with JSON (it now sends a web page). The other four
	// sources still find every gift, so when no token comes back skip this one quietly and keep
	// what was saved before instead of showing a raw error.
	let token: string | undefined;
	try {
		const cfg = asObject<any>(await fetchPage(ctx, `${STORE}/pointssummary/ajaxgetasyncconfig`));
		token = cfg?.data?.webapi_token;
	} catch {}
	if (!token) {
		console.warn('[Gift History] notifications skipped: Steam gave no web token');
		return null;
	}
	const json = asObject<any>(
		await fetchPage(ctx, `https://api.steampowered.com/ISteamNotificationService/GetSteamNotifications/v1/?access_token=${encodeURIComponent(token)}&include_hidden=true&include_read=true&language=0`),
	);
	const list: any[] = json?.response?.notifications ?? [];
	const gifts = list.filter((n) => Number(n?.notification_type) === 2);
	const types: Record<string, number> = {};
	for (const n of list) types[String(n?.notification_type)] = (types[String(n?.notification_type)] ?? 0) + 1;
	if (!gifts.length) await debug(
		'notifications',
		JSON.stringify(
			{
				responseKeys: Object.keys(json?.response ?? json ?? {}),
				total: list.length,
				types,
				gifts: gifts.map((n) => ({ type: n.notification_type, timestamp: n.timestamp, body_data: n.body_data })),
			},
			null,
			1,
		),
	);
	const rows: GiftRow[] = [];
	for (const n of gifts) {
		let body: any = n.body_data;
		try {
			body = typeof body === 'string' ? JSON.parse(body) : body;
		} catch {}
		const sid = findSteamId(body);
		const person = sid ? await profileName(ctx, sid) : undefined;
		const appid = Number(body?.appid ?? body?.app_id ?? body?.appids?.[0]) || undefined;
		const appName = appid ? steamName((window as any).appStore?.GetAppOverviewByAppID?.(appid)) : undefined;
		const game: string = body?.title ?? body?.name ?? body?.game_name ?? body?.item_name ?? appName ?? '';
		const ts = Number(n.timestamp) ? Number(n.timestamp) * 1000 : undefined;
		rows.push({
			direction: 'received',
			game: String(game),
			person,
			date: ts ? new Date(ts).toDateString() : '',
			ts,
			source: 'notifications',
		});
	}
	return rows;
}

/** "View Gift History" list (loaded by Steam from /gifts/0/history/): sent and received gifts with the other person. */
async function scanGiftHistory(ctx: Ctx) {
	set({ step: 'Reading gift history...' });
	const html = await fetchPage(ctx, `${COMMUNITY}/gifts/0/history/?l=english`);
	const doc = parseHtml(html);
	const rows = parseGiftHistory(doc.body ?? doc);
	if (!rows.length) {
		await debug('gifthistory', html);
		if (wrongPage(html)) throw new Error('Not signed in to the Steam Community (the gift history page was not shown).');
	}
	return rows;
}

export async function runBackgroundScan() {
	if (state.running) return;
	set({ running: true, step: 'Starting...', error: undefined, counts: {} });
	const errors: string[] = [];
	try {
		if (isOffline()) throw new Error(OFFLINE);
		const cookies = await getCookies();
		const steamId: string = (window as any).App?.m_CurrentUser?.strSteamID ?? '';
		const ctx: Ctx = {
			store: cookieHeader(cookies, 'store.steampowered.com'),
			community: cookieHeader(cookies, 'steamcommunity.com'),
			steamId,
		};
		if (!ctx.store.loggedIn && !ctx.community.loggedIn) {
			throw new Error('Could not find your Steam web login. Open the Steam store once (so Steam signs you in there), then scan again.');
		}

		const steps: [string, () => Promise<GiftRow[] | null>, boolean][] = [
			['licenses', () => scanLicenses(ctx), ctx.store.loggedIn],
			['history', () => scanPurchaseHistory(ctx), ctx.store.loggedIn],
			['inventoryhistory', () => scanInventoryHistory(ctx), !!steamId && ctx.community.loggedIn],
			['gifthistory', () => scanGiftHistory(ctx), ctx.community.loggedIn],
			['notifications', () => scanNotifications(ctx), ctx.store.loggedIn],
		];
		const counts: Record<string, number> = {};
		for (const [key, fn, enabled] of steps) {
			if (!enabled) {
				// Not signed in on that side: keep the data saved earlier instead of overwriting it with an empty list.
				if (key === 'inventoryhistory' && !steamId) continue;
				errors.push(`Skipped ${key}: not signed in to ${key === 'inventoryhistory' || key === 'gifthistory' ? 'the Steam Community' : 'the Steam store'}.`);
				continue;
			}
			try {
				const rows = await fn();
				if (rows === null) continue; // source not available right now: keep the saved list
				await save(key, rows);
				counts[key] = rows.length;
				set({ counts: { ...counts } });
			} catch (e) {
				console.error('[Gift History]', key, e);
				errors.push(String((e as Error)?.message ?? e));
			}
		}
		set({ running: false, step: 'Done', error: errors.length ? errors.join(' | ') : undefined });
	} catch (e) {
		set({ running: false, step: '', error: String((e as Error)?.message ?? e) });
	}
}
