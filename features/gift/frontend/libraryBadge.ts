// Shows "Gifted by X · date" under the play bar on a game's library page.
// Read-only: it never registers hooks on Steam's windows.
import { mine } from '../../../frontend/suite/account';
import { playSectionClasses } from 'millennium';
import { followNeighbour } from '../../../frontend/suite/fit';
import { pagePlayBar, steamName } from '../../../frontend/suite/gamestat';
import { diag, timed } from './diag';
import { onPulse } from '../../../frontend/suite/pulse';
import { asObject, buildGameIndex, giftDate, GiftRow, mergeGifts } from '../shared/gifts';
import { onScanState } from './scanner';
import { currentPrice } from '../../price/frontend/store';
import { applyTheme, DEFAULT_THEME } from '../../price/shared/theme';

const BADGE_ID = 'gift-history-library-badge';
let index = buildGameIndex([]);
let lastUpdated = -1;
let loading = false;
let again = false;
/** failed loads retried a few times (there is no polling any more) */
let failTries = 0;

/** Reload gifts from the backend, only when the stored data changed. */
export async function refreshGifts(force = false) {
	if (loading) {
		// a forced reload asked for during a load must not be lost
		if (force) again = true;
		return;
	}
	loading = true;
	try {
		const raw = asObject<Record<string, any>>(await timed('badge getGiftSources', mine(() => backend.getGiftSources()))) ?? {};
		const { updated_at, ...sources } = raw;
		const updated = Number(updated_at) || 0;
		if (!force && updated === lastUpdated) return;
		lastUpdated = updated;
		for (const k of Object.keys(sources)) {
			try {
				sources[k] = asObject(sources[k]);
			} catch {
				sources[k] = null;
			}
		}
		index = buildGameIndex(mergeGifts(sources).received);
		diag(`badge index built: ${index.map.size} games`);
		failTries = 0;
	} catch (e) {
		diag('badge could not load gifts: ' + String(e));
		if (failTries++ < 3) setTimeout(() => refreshGifts(true), 30000);
	} finally {
		loading = false;
		if (again) {
			again = false;
			refreshGifts(true);
		}
	}
}

function findGift(name: string): GiftRow | undefined {
	return index.map.get(index.norm(name));
}

function mainDocument(): Document | undefined {
	try {
		return (window as any).g_PopupManager?.GetExistingPopup?.('SP Desktop_uid0')?.m_popup?.document;
	} catch {
		return undefined;
	}
}

function currentAppId(): number | undefined {
	const path: string | undefined = (window as any).MainWindowBrowserManager?.m_lastLocation?.pathname;
	const m = path?.match(/\/library\/app\/(\d+)/);
	return m ? Number(m[1]) : undefined;
}

function formatDate(g: GiftRow) {
	return giftDate(g);
}

let lastDiag = '';
function note(msg: string) {
	if (msg !== lastDiag) {
		lastDiag = msg;
		diag('badge: ' + msg);
	}
}

const PLAY_WORDS = /^(play|install|update|stream|launch|resume|cancel|pause|uninstall|downloading.*|queued.*|purchase|buy|preload)$/i;

/** The full-width play bar on a library game page. */
function findPlayBar(doc: Document): { el: Element | null; how: string } {
	const cls = (playSectionClasses as any)?.PlayBar;
	if (cls) {
		// (not the compact copy Steam shows when you scroll down: before that it lies hidden behind the page)
		const page = pagePlayBar(doc);
		if (page) return { el: page, how: 'class, in the page' };
		const all = Array.from(doc.querySelectorAll(`.${cls}`));
		let best: Element | null = null;
		let bestArea = 0;
		for (const e of all) {
			const r = e.getBoundingClientRect();
			const area = Math.max(0, r.width) * Math.max(0, r.height);
			if (area > bestArea) {
				bestArea = area;
				best = e;
			}
		}
		if (best) return { el: best, how: `class (${all.length} matches)` };
	}
	// Fallback: start from the big Play / Install button and climb to the full-width bar.
	const width = doc.body?.clientWidth || 0;
	const buttons = doc.querySelectorAll('button, [role="button"], div[class*="Button"], div[class*="button"]');
	for (const b of Array.from(buttons)) {
		const label = (b.textContent || '').trim();
		if (!label || label.length > 30 || !PLAY_WORDS.test(label)) continue;
		let el: Element | null = b;
		while (el && el.parentElement && (el as HTMLElement).clientWidth < width * 0.6) el = el.parentElement;
		if (el && el !== doc.body && el.parentElement) return { el, how: 'button "' + label + '"' };
	}
	return { el: null, how: cls ? 'class not in page' : 'no PlayBar class' };
}

function update() {
	const doc = mainDocument();
	if (!doc) return note('no main window');
	const existing = doc.getElementById(BADGE_ID);
	const appId = currentAppId();
	if (appId === undefined) {
		existing?.remove();
		return note('not on a game page');
	}
	const name: string | undefined = steamName((window as any).appStore?.GetAppOverviewByAppID?.(appId));
	const gift = name ? findGift(name) : undefined;
	if (!gift) {
		existing?.remove();
		return note(`app ${appId} "${name}" is not a received gift`);
	}
	const text = `🎁 ${gift.person ? `Gifted by ${gift.person}` : 'Received as a gift'}${gift.date ? ` · ${formatDate(gift)}` : ''}`;
	// Already in place: no need to search for the play bar again.
	if (existing?.isConnected && existing.dataset.app === String(appId) && (existing as any)._text === text) {
		// (a theme's styles can come after it)
		if (existing.previousElementSibling) followNeighbour(existing, existing.previousElementSibling);
		return;
	}
	const { el: playBar, how } = findPlayBar(doc);
	if (!playBar) {
		existing?.remove();
		return note(`app ${appId} gift found but no play bar (${how})`);
	}
	note(`app ${appId} badge shown via ${how}`);
	let badge = existing as HTMLDivElement | null;
	if (!badge) {
		badge = doc.createElement('div');
		badge.id = BADGE_ID;
		badge.className = 'sph-ui';
		badge.dataset.sphWin = 'library';
		badge.style.cssText =
			'margin:10px 16px 0;padding:8px 12px;background:var(--sph-panel,rgba(255,255,255,0.08));border-inline-start:3px solid var(--sph-accent,#1a9fff);' +
			'border-radius:3px;color:var(--sph-text,#dcdedf);font-size:14px;width:fit-content;';
	}
	if ((badge as any)._text !== text) badge.textContent = (badge as any)._text = text;
	if (badge.dataset.app !== String(appId) || !badge.isConnected) {
		badge.dataset.app = String(appId);
		// the suite's colours (Steam's own by default) reach the badge through the theme variables
		try {
			applyTheme(doc, currentPrice()?.theme ?? DEFAULT_THEME);
		} catch {}
		placeVisibly(doc, badge, playBar);
	}
}

/** True when the badge is on screen and not covered or clipped. */
function isVisible(doc: Document, el: HTMLElement) {
	const r = el.getBoundingClientRect();
	if (r.width < 4 || r.height < 4) return false;
	const x = r.left + Math.min(20, r.width / 2);
	const y = r.top + r.height / 2;
	const win = doc.defaultView;
	if (!win || x < 0 || y < 0 || x > win.innerWidth || y > win.innerHeight) return false;
	const hit = doc.elementFromPoint(x, y);
	return !!hit && (hit === el || el.contains(hit));
}

/** Put the badge right after the play bar; if it ends up hidden there, try the bar's ancestors. */
function placeVisibly(doc: Document, badge: HTMLElement, playBar: Element) {
	let anchor: Element | null = playBar;
	for (let level = 0; anchor && anchor.parentElement && level < 5; level++, anchor = anchor.parentElement) {
		anchor.insertAdjacentElement('afterend', badge);
		followNeighbour(badge, anchor);
		if (isVisible(doc, badge)) {
			note(`badge visible after level ${level} (${String((anchor as HTMLElement).className).slice(0, 40)})`);
			return;
		}
	}
	// Last resort: put it before the play bar.
	playBar.insertAdjacentElement('beforebegin', badge);
	followNeighbour(badge, playBar);
	note(`badge not visible after play bar; placed before it (visible=${isVisible(doc, badge)})`);
}

export function startLibraryBadge() {
	refreshGifts(true);
	// Reload when the scan saves a source or ends (the settings page reloads after Clear and after saving a sender).
	let savedCount = 0;
	let wasRunning = false;
	onScanState((st) => {
		const n = Object.keys(st.counts ?? {}).length;
		if (n !== savedCount || (wasRunning && !st.running)) refreshGifts(true);
		savedCount = n;
		wasRunning = st.running;
	});
	onPulse(() => {
		try {
			update();
		} catch (e) {
			console.warn('[Gift History] badge update failed', e);
		}
	});
}
