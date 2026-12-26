// The Library's own page: hidden parts, the first page, the width of the game list and the details panel.
// Steam's class names come from its own modules by name, so a renamed class is followed. A name that can't be
// found means that one tweak does nothing; the rest goes on.
import { findClassModule } from 'millennium';
import { currentAppId } from '../../../frontend/suite/gamestat';
import { mainWindowDoc } from '../../../frontend/suite/pulse';
import { current } from '../shared/settings';

const W = window as any;
const CSS_ID = 'slt-css';
const RETRY = 30000; // searching Steam's modules is not free: look again for a missing name only this often

const found = new Map<string, { sel: string; at: number }>();
/** ".class" of one of Steam's class names ('' when this Steam version has none). */
function steamClass(name: string): string {
	const f = found.get(name);
	if (f && (f.sel || Date.now() - f.at < RETRY)) return f.sel;
	let sel = '';
	try {
		const v = (findClassModule((m: any) => typeof m?.[name] === 'string') as any)?.[name];
		if (typeof v === 'string' && v) sel = `.${v.split(' ')[0]}`;
	} catch {}
	found.set(name, { sel, at: Date.now() });
	return sel;
}

let infoAt = 0;
let infoFound = false;
let infoSel = '';
/** The i button's icon. Several of Steam's modules can name an "InfoIcon": all are taken, the row of buttons narrows it down. */
function infoIcon(row: string): string {
	if (!infoFound && Date.now() - infoAt > RETRY) {
		infoAt = Date.now();
		const names = new Set(['SVGIcon_Information']); // older Steam versions
		try {
			findClassModule((m: any) => {
				if (typeof m?.InfoIcon === 'string' && m.InfoIcon) names.add(m.InfoIcon.split(' ')[0]);
				return false;
			});
		} catch {}
		infoFound = names.size > 1;
		infoSel = [...names].map((n) => `.${CSS.escape(n)}`).join();
	}
	return infoSel && `${row} :is(${infoSel})`;
}

// ---------------------------------------------------------------- hidden parts: one style tag

const HIDDEN = 'data-slt-empty';

let dirty = false;
const pathNow = () => String(W.MainWindowBrowserManager?.m_lastLocation?.pathname ?? '');

function hideParts(doc: Document) {
	const s = current();
	// only on the Library's home: other pages may use the same class
	// (a big update of a game gets its own box there instead of the usual shelf)
	const news = s.hideNews && pathNow() === '/library/home' ? [steamClass('UpdatesContainer'), steamClass('LibraryHomeMajorUpdates')].filter(Boolean).join() : '';
	const review = s.hideReview ? steamClass('ReviewContainer') : '';
	if (!news && !review && !dirty) return;
	dirty = !!(news || review);
	const css = [news, review].filter(Boolean).map((c) => `${c}{display:none!important}`).join('') + (review ? `[${HIDDEN}]{display:none!important}` : '');
	const el = doc.getElementById(CSS_ID);
	if (!css) el?.remove();
	else if (!el) {
		const st = doc.createElement('style');
		st.id = CSS_ID;
		st.textContent = css;
		doc.head.appendChild(st);
	} else if (el.textContent !== css) el.textContent = css;
	// the review question's box holds nothing else: the box goes too, so no empty gap is left
	doc.querySelectorAll(`[${HIDDEN}]`).forEach((p) => (!review || p.childElementCount !== 1 || !p.firstElementChild!.matches(review)) && p.removeAttribute(HIDDEN));
	if (review)
		doc.querySelectorAll(review).forEach((r) => {
			const p = r.parentElement;
			if (p && p.childElementCount === 1 && !p.hasAttribute(HIDDEN)) p.setAttribute(HIDDEN, '');
		});
}

// ---------------------------------------------------------------- the first page of the Library

/** Only right after Steam starts, and only for the first Library page: Home stays reachable afterwards. */
let armed = false;

function lastPlayed(): number {
	let best = 0;
	let at = 0;
	for (const a of W.appStore?.allApps ?? []) {
		const t = Number(a?.rt_last_time_played) || 0;
		if (t > at) (at = t), (best = Number(a.appid) || 0);
	}
	return best;
}

function firstPage() {
	if (!armed) return;
	const path = pathNow();
	if (!path.startsWith('/library')) return;
	// Steam is still reading the library: try again on the next check (settings copied from Steam Librarian wait for it too)
	if (path === '/library/home' && !W.appStore?.allApps?.length) return;
	armed = false;
	const s = current();
	if (path !== '/library/home' || s.start === 'off') return;
	const id = s.start === 'game' ? s.startApp : lastPlayed();
	if (id && W.appStore.GetAppOverviewByAppID?.(id)) W.SteamUIStore?.Navigate?.(`/library/app/${id}`);
}

// ---------------------------------------------------------------- the game list's width

let sized: { el: HTMLElement; width: string; min: string; px: number } | undefined;

function restoreWidth() {
	if (!sized) return;
	sized.el.style.width = sized.width;
	sized.el.style.minWidth = sized.min;
	sized = undefined;
}

/** Set once per list (not on every check), so the list can still be dragged wider or narrower. */
function listWidth(doc: Document) {
	const px = current().listWidth;
	if (sized && (!sized.el.isConnected || sized.px !== px)) sized.el.isConnected ? restoreWidth() : (sized = undefined);
	if (!px || sized) return;
	const el = doc.querySelector('.LibraryDisplaySizeSmall,.LibraryDisplaySizeMedium,.LibraryDisplaySizeLarge')?.firstElementChild as HTMLElement | null;
	if (!el) return;
	sized = { el, width: el.style.width, min: el.style.minWidth, px };
	el.style.width = `${px}px`;
	el.style.minWidth = '1px';
}

// ---------------------------------------------------------------- the details panel

/** Once per visit to a game page: closing the panel yourself keeps it closed. */
let visit = { app: 0, until: 0, clicks: 0, at: 0 };
let wasOn = false;
const VISIT = 5000;

function details(doc: Document): void {
	const app = currentAppId() ?? 0;
	const on = current().openDetails;
	// a new page, or the switch was just turned on
	if (app !== visit.app || (on && !wasOn)) visit = { app, until: app && on ? Date.now() + VISIT : 0, clicks: 0, at: 0 };
	wasOn = on;
	if (!visit.until) return;
	if (Date.now() > visit.until) return void (visit.until = 0);
	const collapsed = steamClass('AppDetailsCollapsed');
	const row = steamClass('AppButtonsContainer');
	if (!collapsed || !row) return;
	const icon = infoIcon(row);
	if (!icon) return;
	if (!doc.querySelector(collapsed)) {
		// our click opened it
		if (visit.clicks) return void (visit.until = 0);
		// already open once the page had time to draw: from here on it is yours to close
		if (Date.now() > visit.until - VISIT + 1500 && doc.querySelector(icon)) visit.until = 0;
		return;
	}
	// a click on a page that is still being drawn can get lost: tried once more when the panel is still closed after a while
	if (visit.clicks >= 2 || Date.now() - visit.at < 1000) return;
	for (const i of Array.from(doc.querySelectorAll(icon))) {
		const b = (i.closest('[role=button],button') ?? i.parentElement) as HTMLElement | null;
		if (!b?.closest(row) || b.matches(row) || b.getBoundingClientRect().width <= 0) continue;
		// Steam keeps an unseen second row of the same buttons for the bar that appears when you scroll: clicking it does nothing
		if (doc.defaultView?.getComputedStyle(b).pointerEvents === 'none') continue;
		visit.clicks++;
		visit.at = Date.now();
		b.click();
		return;
	}
}

export function startLibrary() {
	// switched on in the middle of a session, or off and on again: the page you are on stays
	armed = performance.now() < 120000 && !W.__sltOpened;
	W.__sltOpened = true;
	visit = { app: currentAppId() ?? 0, until: 0, clicks: 0, at: 0 };
	wasOn = current().openDetails;
}

export function tickLibrary() {
	const doc = mainWindowDoc();
	if (!doc?.head) return;
	hideParts(doc);
	firstPage();
	listWidth(doc);
	details(doc);
}

export function stopLibrary() {
	armed = false;
	dirty = false;
	restoreWidth();
	const doc = mainWindowDoc();
	doc?.getElementById(CSS_ID)?.remove();
	doc?.querySelectorAll(`[${HIDDEN}]`).forEach((p) => p.removeAttribute(HIDDEN));
}
