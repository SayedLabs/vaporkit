// The only work this plugin does outside store pages, and only for the parts that are turned on:
//  - Account stats: saves a small snapshot of the library (names + playtime) once after Steam starts.
//  - Wishlist alerts: checks the wishlist every N hours (default 12) and shows a small notice.
import { asObject, loadSettings } from '../shared/sources';
import { be } from '../shared/net';
import { checkWishlist, Deal, loadWishState } from '../shared/wishlist';
import { startLibraryCard } from './libraryCard';
import { diag } from '../shared/diag';
import { applyTheme, DEFAULT_THEME, Theme } from '../shared/theme';
import { getCollection } from '../../../frontend/suite/ready';
import { onPulse, onWebPage } from '../../../frontend/suite/pulse';
import { cornerBottom } from '../../../frontend/suite/notice';
import { onBackOnline } from '../../../frontend/suite/online';

const W = window as any;

export interface LibGame {
	a: number; // appid
	n: string; // name
	m: number; // minutes played
	l: number; // last played (unix seconds, 0 = never)
	p: number; // purchased (unix seconds, 0 = unknown)
}

function libraryApps(): any[] {
	try {
		const c = getCollection('type-games');
		const apps = c?.allApps ?? c?.visibleApps;
		if (Array.isArray(apps) && apps.length) return apps;
	} catch {}
	try {
		const all = W.appStore?.allApps;
		if (Array.isArray(all)) return all.filter((a: any) => a?.app_type === 1);
	} catch {}
	return [];
}

/** Saves the library snapshot that the Account stats page reads. Cheap: one pass over the library. */
export async function saveLibrarySnapshot(): Promise<number> {
	const games: LibGame[] = [];
	const seen = new Set<number>();
	for (const a of libraryApps()) {
		const id = Number(a?.appid);
		if (!id || seen.has(id) || id > 0x7fffffff) continue; // skip non-Steam shortcuts
		seen.add(id);
		games.push({
			a: id,
			n: String(a.display_name ?? a.sort_as ?? id),
			m: Number(a.minutes_playtime_forever) || 0,
			l: Number(a.rt_last_time_played ?? a.rt_last_time_played_or_installed) || 0,
			p: Number(a.rt_purchased_time) || 0,
		});
	}
	if (games.length) await be.dataSet('library', JSON.stringify({ at: Date.now(), games }));
	return games.length;
}

const STORE = 'https://store.steampowered.com';
export function openInSteam(url: string) {
	try {
		W.SteamClient?.URL?.ExecuteSteamURL?.(`steam://openurl/${url}`);
	} catch {}
	// the Vaporkit window (if open) would cover the page that was just opened
	import('../../../frontend/suite/window').then((m) => m.closeSuite()).catch(() => {});
}
export const statsUrl = `${STORE}/account/history/#sph-stats`;

function mainDocument(): Document | undefined {
	try {
		return W.g_PopupManager?.GetExistingPopup?.('SP Desktop_uid0')?.m_popup?.document;
	} catch {
		return undefined;
	}
}

function money(v: number, c: string) {
	try {
		return new Intl.NumberFormat('en-US', { style: 'currency', currency: c || 'USD' }).format(v);
	} catch {
		return `${v.toFixed(2)} ${c}`;
	}
}

/** Small notice in the bottom-right corner of the Steam window. */
export function showToast(deals: Deal[], theme: Theme = DEFAULT_THEME) {
	const doc = mainDocument();
	if (!doc?.body || !deals.length) return;
	doc.getElementById('sph-toast')?.remove();
	const el = doc.createElement('div');
	el.id = 'sph-toast';
	applyTheme(doc, theme, el, 'toast');
	el.style.cssText =
		`position:fixed;right:18px;bottom:${cornerBottom(doc, 'sph-toast')}px;z-index:99999;width:330px;box-sizing:border-box;` +
		'background:var(--sph-float);color:var(--sph-text);border:1px solid var(--sph-line);border-radius:max(var(--sph-radius),2px);box-shadow:0 8px 24px #000a;font:13px "Motiva Sans",Arial,sans-serif;padding:12px 14px;cursor:pointer';
	const top = deals.slice(0, 3);
	const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
	el.innerHTML =
		`<div style="display:flex;align-items:center;gap:8px;margin-bottom:8px"><b style="color:var(--sph-strong);font-size:14px">${deals.length} wishlist ${deals.length === 1 ? 'game' : 'games'} ${deals.every((d) => d.cut > 0) ? (deals.length === 1 ? 'is on sale' : 'are on sale') : 'hit your alert'}</b><button type="button" data-x title="Close" aria-label="Close" style="margin-inline-start:auto;opacity:.7;padding:0 4px;background:none;border:0;color:inherit;font:inherit;cursor:pointer">✕</button></div>` +
		top
			.map(
				(d) =>
					`<div style="display:flex;gap:8px;align-items:center;padding:3px 0"><span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(d.name)}</span>` +
					(d.cut > 0 ? `<span style="background:var(--sph-deal-bg);color:var(--sph-deal);padding:1px 6px;border-radius:2px;font-size:12px">-${d.cut}%</span>` : '') +
					`<span style="color:var(--sph-strong)">${esc(money(d.price, d.currency))}</span></div>` +
					(d.targetHit && d.target !== undefined
						? `<div style="color:var(--sph-good);font-size:11px;margin:-2px 0 2px">At or below your target ${esc(money(d.target, d.targetCurrency || d.currency))}</div>`
						: d.targetUnchecked
							? `<div style="color:var(--sph-muted);font-size:11px;margin:-2px 0 2px">Target not checked (no exchange rates)</div>`
							: d.atLow
							? `<div style="color:var(--sph-good);font-size:11px;margin:-2px 0 2px">Historical low</div>`
							: ''),
			)
			.join('') +
		(deals.length > 3 ? `<div style="opacity:.7;font-size:12px;margin-top:4px">+${deals.length - 3} more</div>` : '') +
		`<div style="color:var(--sph-accent);font-size:12px;margin-top:8px">Click to see all deals</div>`;
	el.addEventListener('click', (e) => {
		el.remove();
		if (!(e.target as HTMLElement)?.hasAttribute('data-x')) openInSteam(`${STORE}/account/history/#sph-wishlist`);
	});
	doc.body.appendChild(el);
	setTimeout(() => el.remove(), 20000);
}

let timer: any;
let running = false;

// Deals found while the Steam window was hidden or closed to the tray wait here until it is back
// (they are already saved as "told", so dropping them would lose the alert for good).
// The queue is also kept on disk ("wishlist_pending"), so it survives Steam closing before the window was opened.
/** a waiting deal, with when it was found (not shown anywhere) */
type Waiting = Deal & { at?: number };
let pending: Waiting[] = [];
let pendingTheme: Theme = DEFAULT_THEME;
let stopPending: (() => void) | undefined;
/** when the oldest waiting deal was found */
let pendingAt = 0;
/** the file holds deals (so it has to be emptied once they are shown) */
let pendingOnDisk = false;
let pendingSave: Promise<unknown> = Promise.resolve();
const PENDING_MAX_AGE = 3 * 86400 * 1000;

function savePending() {
	if (!pending.length && !pendingOnDisk) return;
	if (!pending.length) pendingAt = 0;
	else if (!pendingAt) pendingAt = Date.now();
	pendingOnDisk = pending.length > 0;
	const json = JSON.stringify({ at: pendingAt, deals: pending });
	// one after the other, so an older save can never land after a newer one
	pendingSave = pendingSave.then(() => be.dataWrite('wishlist_pending', json)).catch(() => false);
}

/** Deals that were still waiting when Steam closed last time. */
async function restorePending(s: { wishlistToast: boolean; modules: { wishlist: boolean }; theme: Theme }) {
	try {
		const saved = asObject<{ at?: number; deals?: unknown }>(await be.dataRead('wishlist_pending').catch(() => ''));
		if (!saved || typeof saved !== 'object' || !Array.isArray(saved.deals) || !saved.deals.length) return;
		pendingOnDisk = true;
		const at = Number(saved.at) || 0;
		const now = Date.now();
		const deals = (saved.deals as any[]).filter(
			(d): d is Waiting =>
				!!d && typeof d === 'object' && Number.isFinite(d.appid) && Number.isFinite(d.price) && typeof d.name === 'string' && typeof d.currency === 'string',
		);
		for (const d of deals) d.cut = Number(d.cut) || 0;
		// each deal ages by itself (files from before per-deal stamps use the file's stamp)
		const fresh = deals.filter((d) => {
			const t = Number.isFinite(d.at) ? (d.at as number) : at;
			return now - t < PENDING_MAX_AGE && t <= now;
		});
		const keep = s.wishlistToast && s.modules.wishlist && fresh.length;
		if (!keep) return savePending(); // alerts switched off since, too old or unreadable: empty the file
		// deals found in this run (already in `pending`) are newer than the saved ones
		const have = new Set(pending.map((d) => d.appid));
		if (!pendingAt || at < pendingAt) pendingAt = at;
		queueToast([...fresh.filter((d) => !have.has(d.appid)), ...pending], s.theme);
	} catch {}
}

function deliverPending() {
	if (pending.length) {
		const doc = mainDocument();
		// a store or community page is drawn over the notice: keep it until the main window leaves that page
		if (!doc?.body || doc.visibilityState !== 'visible' || onWebPage()) return;
		const deals = pending;
		pending = [];
		showToast(deals, pendingTheme);
		savePending();
	}
	stopPending?.();
	stopPending = undefined;
}

function queueToast(deals: Waiting[], theme: Theme) {
	const ids = new Set(deals.map((d) => d.appid));
	const now = Date.now();
	pending = [...pending.filter((d) => !ids.has(d.appid)), ...deals.map((d) => (Number.isFinite(d.at) ? d : { ...d, at: now }))];
	pendingTheme = theme;
	deliverPending();
	// still waiting: the shared heartbeat only runs while the window is visible
	if (pending.length) {
		savePending();
		if (!stopPending) stopPending = onPulse(deliverPending);
	}
}

const RETRY = 30 * 60 * 1000;
/** the store country isn't known yet (the store was never opened): look again this often (a local read, no request) */
const NO_COUNTRY = 5 * 60 * 1000;
/** failed checks in a row (a few are tried again after RETRY, then back to the normal interval) */
let failed = 0;
/** the connection came back after a failed check */
let retryNow = false;

export async function runWishlistCheck() {
	if (running) return undefined;
	running = true;
	try {
		const { state, fresh } = await checkWishlist();
		const s = await loadSettings();
		if (s.wishlistToast && fresh.length) queueToast(fresh, s.theme);
		return state;
	} finally {
		running = false;
	}
}

async function tick() {
	try {
		const s = await loadSettings();
		if (!s.modules.wishlist || !s.wishlistEvery) return schedule(60 * 60 * 1000);
		const every = s.wishlistEvery * 3600 * 1000;
		// a failed check (network not up yet, a source down) is tried again sooner, not a whole interval later
		const wait = (err: unknown) => (err && failed < 3 ? Math.min(every, RETRY) : every);
		const prev = await loadWishState();
		const due = (prev?.at ?? 0) + (prev?.noCountry ? NO_COUNTRY : wait(prev?.error));
		if (retryNow || Date.now() >= due) {
			retryNow = false;
			const st = await runWishlistCheck();
			// waiting for the store country is not a failed check
			if (st?.noCountry) return schedule(NO_COUNTRY);
			if (st) failed = st.error ? failed + 1 : 0;
			return schedule(wait(st?.error));
		}
		schedule(Math.max(60000, due - Date.now()));
	} catch {
		schedule(60 * 60 * 1000);
	}
}

function schedule(ms: number) {
	clearTimeout(timer);
	// setTimeout can't wait longer than ~24 days; we never need more than a day.
	timer = setTimeout(tick, Math.min(ms, 24 * 3600 * 1000));
}

export function startBackground(opts: { ratings?: boolean } = {}) {
	// a changed wishlist setting (alerts on, another interval) counts at once, not when the old timer ends
	window.addEventListener('sph-settings', () => timer !== undefined && schedule(2000));
	// Wait well past Steam's and Millennium's own startup.
	// the last check failed: once the connection is back it doesn't wait for its turn
	onBackOnline(() => {
		void loadWishState().then((st) => {
			if (!st?.error || st.noCountry || timer === undefined) return;
			failed = 0;
			retryNow = true;
			schedule(2000);
		}).catch(() => {});
	});
	setTimeout(async () => {
		try {
			const s = await loadSettings();
			if (s.modules.stats) await saveLibrarySnapshot().catch(() => 0);
			await restorePending(s);
		} catch {}
		tick();
	}, 60000);
	// The library card starts a bit after Steam's own startup.
	setTimeout(async () => {
		try {
			const s = await loadSettings();
			diag('library', `modules ${JSON.stringify(s.modules)}`);
			if (opts.ratings !== false) startLibraryCard().catch((e) => diag('library', `start error: ${e}`));
		} catch (e) {
			diag('library', `bg error: ${e}`);
		}
	}, 8000);
}
