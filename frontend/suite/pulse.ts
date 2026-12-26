// One shared heartbeat for every feature that adds things to the main Steam window.
//
// Before 1.1.6 each feature had its own timer (1 s, 1.5 s, 2 s...). On a game page the cards then
// appeared one after another, each one pushing the page down a little (a visible "jump" per card),
// and the timers kept running while Steam was minimised.
// Now:
//  - all features run in the same animation frame, so the page settles in one step;
//  - when you open a page, they run a few times while the page draws (no 1-2 s wait);
//  - nothing runs while the Steam window is minimised or hidden (one last run when the window goes away,
//    so the features can let go of the old page);
//  - a feature whose last run has not finished yet is skipped, for up to 8 s (no pile-up when Steam
//    answers slowly, and a run that never ends cannot switch a feature off for good).

import { scan, watchDoc } from './i18n';
import { hookTips } from './tip';

const W = window as any;
type Fn = () => unknown;

const subs = new Set<Fn>();
const busy = new Map<Fn, number>(); // feature -> when its unfinished run started
const BUSY_MAX = 8000;
const BASE = 1200; // ms between ordinary checks while the window is visible
const SETTLE = [80, 200, 450, 900, 1700]; // checks after a page change, while Steam draws it

let timer: any;
let settleTimers: any[] = [];
let frame: { view: Window; id: number; at: number; guard: any } | undefined;
let started = false;
let history: any;
let lastPath = '';
let wasShown = false;
let lastDoc: Document | undefined;

export function mainWindowDoc(): Document | undefined {
	try {
		return W.g_PopupManager?.GetExistingPopup?.('SP Desktop_uid0')?.m_popup?.document;
	} catch {
		return undefined;
	}
}

/** True while the main window shows a store, community or other web page. Steam draws those in a separate browser
 *  view on top of the window's own page, so nothing added to the page (a notice, a window) can be seen over them. */
export function onWebPage(): boolean {
	try {
		return String(W.SteamUIStore?.WindowStore?.MainWindowInstance?.m_locationPathname ?? '').startsWith('/browser');
	} catch {
		return false;
	}
}

function hidden(): boolean {
	const d = mainWindowDoc();
	return !d || d.visibilityState === 'hidden';
}

const FADE_IDS = '#sph-lib-card,#sqn-panel,#pti-card,#sach-card,#slb-ctl,#gift-history-library-badge,#sld-stat,#slp-stat,#sfc-card';
const IN_CSS =
	// Cards the features add to Library pages fade in instead of popping in. Only the start is filled, so the
	// end state never overrides a card's own opacity (e.g. the dimmed Backlog control when saving failed).
	`@keyframes sls-in{from{opacity:0}}:is(${FADE_IDS}){animation:sls-in .2s ease-out backwards}` +
	`@media (prefers-reduced-motion:reduce){:is(${FADE_IDS}){animation:none}}` +
	// Steam's cover pop-up (hover a game in a grid) shows a slideshow of screenshots. With Steam's December 2026
	// client the incoming picture gets the "fade out" classes too, so every second the picture vanished and faded
	// back in. The slides now change in one step (a 1 ms step from .99 to 1, so Steam still gets its transition-end events).
	'.crossfade>:is(.crossfade-anim-exit,.crossfade-anim-enter){opacity:.99!important}' +
	'.crossfade>:is(.crossfade-anim-exit-active,.crossfade-anim-enter-active){opacity:1!important;transition:opacity 1ms!important}' +
	// Right-clicking a cover: Steam fades its cover pop-up out over the menu, so both texts showed at once.
	// While our right-click mark is on, that pop-up is hidden at once.
	'html.sls-ctx [data-sls-hover]{opacity:0!important;transition:none!important}';

const hookedDocs = new WeakSet<Document>();
function ensureDoc() {
	const d = mainWindowDoc();
	if (!d?.head) return;
	if (!d.getElementById('sls-pulse-css')) {
		const st = d.createElement('style');
		st.id = 'sls-pulse-css';
		st.textContent = IN_CSS;
		d.head.appendChild(st);
	}
	if (!hookedDocs.has(d)) {
		hookedDocs.add(d);
		// back from minimised: look now and while Steam redraws, instead of waiting for the next check
		d.addEventListener('visibilitychange', () => d.visibilityState === 'visible' && settle());
		hookContextMenu(d);
	}
	hookTips(d);
	watchDoc(d);
}

/** Hide the cover pop-up the moment a right-click menu opens (see IN_CSS). */
function hookContextMenu(d: Document) {
	const html = d.documentElement;
	const off = () => {
		if (!html.classList.contains('sls-ctx')) return;
		html.classList.remove('sls-ctx');
		d.querySelectorAll('[data-sls-hover]').forEach((n) => n.removeAttribute('data-sls-hover'));
	};
	d.addEventListener(
		'contextmenu',
		(e) => {
			for (const c of Array.from(d.querySelectorAll('.crossfade'))) {
				// the pop-up is the fixed box around the slideshow
				let el: HTMLElement | null = c as HTMLElement;
				while (el && el !== d.body && d.defaultView?.getComputedStyle(el).position !== 'fixed') el = el.parentElement;
				// never the box that holds what was right-clicked (only a pop-up lying over it)
				if (el && el !== d.body && !el.contains(e.target as Node)) el.dataset.slsHover = '1';
			}
			html.classList.add('sls-ctx');
		},
		true,
	);
	// the menu is gone (item picked, click outside, Escape): the pop-up works again
	d.addEventListener('mouseover', () => html.classList.contains('sls-ctx') && !d.querySelector('#popup_target .contextMenuItem') && off(), true);
	d.addEventListener('keydown', (e) => (e.key === 'Escape' || e.key === 'Enter') && setTimeout(() => !d.querySelector('#popup_target .contextMenuItem') && off(), 0), true);
}

function runAll() {
	if (frame) {
		clearTimeout(frame.guard);
		try {
			frame.view.cancelAnimationFrame(frame.id);
		} catch {}
		frame = undefined;
	}
	ensureDoc();
	const now = Date.now();
	for (const fn of subs) {
		const since = busy.get(fn);
		if (since !== undefined && now - since < BUSY_MAX) continue;
		try {
			const r: any = fn();
			if (r && typeof r.then === 'function') {
				busy.set(fn, now);
				Promise.resolve(r)
					.catch(() => {})
					.finally(() => busy.get(fn) === now && busy.delete(fn));
			} else busy.delete(fn);
		} catch (e) {
			busy.delete(fn);
			console.warn('[Vaporkit] pulse', e);
		}
	}
	// another language: boxes that were just added (does nothing in English)
	scan(mainWindowDoc());
}

/** Run every feature in the next frame of the main window (several requests in one frame run once). */
export function pulseNow() {
	if (!subs.size || hidden()) return;
	const view = mainWindowDoc()?.defaultView;
	if (!view) return;
	if (frame) {
		// a request is waiting: keep it unless its window is gone or it never fired
		if (frame.view === view && !view.closed && Date.now() - frame.at < 500) return;
		try {
			frame.view.cancelAnimationFrame(frame.id);
		} catch {}
		clearTimeout(frame.guard);
		frame = undefined;
	}
	const f = { view, at: Date.now(), id: 0, guard: 0 as any };
	f.id = view.requestAnimationFrame(runAll);
	// a frame that does not come (window closing) must not block the heartbeat
	f.guard = setTimeout(() => frame === f && runAll(), 600);
	frame = f;
}

function settle() {
	settleTimers.forEach(clearTimeout);
	settleTimers = SETTLE.map((ms) => setTimeout(pulseNow, ms));
}

function pathNow(): string {
	return W.MainWindowBrowserManager?.m_lastLocation?.pathname ?? '';
}

/** A page change (only a real one: Steam also rewrites history without changing the page). */
function checkPath(p = pathNow()) {
	if (p === lastPath) return false;
	lastPath = p;
	settle();
	return true;
}

function listen() {
	try {
		const h = W.MainWindowBrowserManager?.m_history;
		if (!h || h === history || typeof h.listen !== 'function') return;
		history = h;
		h.listen((loc: any) => h === history && checkPath(typeof loc?.pathname === 'string' ? loc.pathname : pathNow()));
	} catch {}
}

function loop() {
	clearTimeout(timer);
	listen();
	const shown = !hidden();
	if (!checkPath() && shown) pulseNow();
	// the window was minimised, or closed (also when closed while minimised): one last run so features can drop
	// what belonged to the old page
	const doc = mainWindowDoc();
	if (((wasShown && !shown) || (lastDoc && !doc)) && subs.size) setTimeout(runAll, 0);
	wasShown = shown;
	lastDoc = doc;
	timer = setTimeout(loop, BASE);
}

/** Call fn on the shared heartbeat. Returns a function that stops it. */
export function onPulse(fn: Fn): () => void {
	subs.add(fn);
	if (!started) {
		started = true;
		lastPath = pathNow();
		loop();
	}
	pulseNow();
	return () => {
		subs.delete(fn);
		busy.delete(fn);
	};
}
