// Library Load More: the core.
//
// A game's page in the Steam Library has two parts that keep loading by themselves while you scroll:
//
// 1. The Activity feed. At its end Steam puts an invisible "sentinel" watched by an
//    IntersectionObserver with rootMargin "0px 0px 400px 0px" (that exact margin is used nowhere
//    else in Steam's UI). Each time it nears the screen, Steam shows one more day of activity.
//    We hold back those events and put a Load more / Show all bar inside the sentinel; a click sends
//    Steam the very event it would have got, so Steam's own code shows the next day(s).
//    The bar ends level with the page's right column (lineUp.ts).
//
// 2. The Community content grid (screenshots, artwork, videos, guides) at the very bottom is left
//    to Steam: its pictures keep loading as you scroll, so you can scroll straight down to them
//    without the Activity feed growing on the way.
//
// Only Steam's main (desktop) window is touched, nothing is changed in Steam's files, and with the
// plugin switched off every event goes straight through.
import { findClassModule, findModuleExport } from 'millennium';
import { mainWindowDoc, onPulse } from '../../../frontend/suite/pulse';
import { forget, lineUp, openCut, watched } from './lineUp';
import { load, lookVars, Settings } from '../shared/settings';
import { currentPrice, onPrice } from '../../price/frontend/store';
import { applyTheme, Theme, vars as suiteVars } from '../../price/shared/theme';

const W = window as any;
const MARGIN = '0px 0px 400px 0px';
const FLAG = '__sayedlabsLoadMore';
const STYLE_ID = 'sl-lm-style';

let S: Settings = load();
/** the feature is switched off in the suite (or was never started): nothing of Steam's is held back or restyled */
let off = true;
const live = (s: Settings = S) => s.enabled && !off;

/** The suite's look when the bar follows it (and it is known), else undefined = this feature's own colours. */
const suiteTheme = (s: Settings): Theme | undefined => (s.matchSuite ? currentPrice()?.theme : undefined);

/** Small status shown at the bottom of Settings (helps when Steam changes something). */
export const status = { windows: 0, feedMissing: false };

// ---------- Steam lookups (lazy; a missed class is looked up again after 10 s, the store after 30 s) ----------

type Classes = { feed?: string; fetch?: string };
let cls: Classes = {};
let clsDone = false;
let clsTry = 0;
/** Steam loads some of these modules only when a page first needs them, so keep partial results
 *  and look again (at most every 10 s) until the feed class is found. */
function classes(): Classes {
	if (clsDone || Date.now() - clsTry < 10000) return cls;
	clsTry = Date.now();
	try {
		if (!cls.feed) {
			// the feed class is all the gating needs; Steam's fetch button class is only for styling
			const a: any = findClassModule((x: any) => x?.ActivityFeedContainer);
			if (a) cls = { ...cls, feed: a.ActivityFeedContainer, fetch: a.FetchMoreContainer };
		}
	} catch {}
	clsDone = !!cls.feed;
	return cls;
}

let store: any;
let storeTry = 0;
function activityStore() {
	if (store || Date.now() - storeTry < 30000) return store;
	storeTry = Date.now();
	try {
		// a global since December 2026; before that only inside Steam's modules
		const g = W.appActivityStore;
		if (typeof g?.GetAppActivity === 'function') return (store = g);
		store = findModuleExport((e: any) => e && typeof e.GetAppActivity === 'function' && typeof e.FetchActivityHistory === 'function');
	} catch {}
	return store;
}

function fiberOf(el: Element): any {
	const key = Object.keys(el).find((k) => k.startsWith('__reactFiber$'));
	return key ? (el as any)[key] : undefined;
}

/** Days shown now + app id, read from Steam's own React props of the feed (read only). */
function feedProps(el: Element): { shown?: number; appid?: number } {
	try {
		let f = fiberOf(el);
		for (let i = 0; f && i < 40; i++, f = f.return) {
			const p = f.memoizedProps;
			if (p && typeof p.nDaysToDisplay === 'number' && p.appid !== undefined) return { shown: p.nDaysToDisplay, appid: Number(p.appid) };
		}
	} catch {}
	return {};
}

/** Days Steam has already downloaded for this game (what "Show all" can show without any network). */
function totalDays(appid?: number): number | undefined {
	if (appid === undefined) return undefined;
	try {
		const n = activityStore()?.GetAppActivity(appid)?.appActivityByDay?.length;
		return typeof n === 'number' ? n : undefined;
	} catch {
		return undefined;
	}
}

/** Look right away (not more than every 2 s) when a class we need isn't known yet. */
function classesNow(): Classes {
	if (Date.now() - clsTry > 2000) clsTry = 0;
	return classes();
}

const inFeed = (t: Element) => {
	const c = cls.feed ?? classesNow().feed;
	// shown in Settings: the feed's observer is there but Steam renamed its class (an update)
	status.feedMissing = !c;
	// The margin is unique to this feed today; the class check makes sure it's really the feed.
	return !!c && !!t.closest?.(`.${c}`);
};

// ---------- styles ----------

const ICON_MORE =
	'<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 6l4.5 4.5L12.5 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"></path></svg>';
const ICON_ALL =
	'<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 3.5L8 8l4.5-4.5M3.5 8.5L8 13l4.5-4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"></path></svg>';

const BTN =
	'display:inline-flex;align-items:center;justify-content:center;gap:7px;height:34px;padding:0 14px;margin:0;' +
	'border:1px solid var(--sph-line);border-radius:var(--sph-radius);background:var(--sph-float);color:var(--sph-strong);' +
	'font-family:"Motiva Sans",Arial,sans-serif;font-size:13px;font-weight:500;letter-spacing:.3px;line-height:normal;text-transform:none;' +
	'white-space:nowrap;cursor:pointer;box-shadow:none;transition:background-color .15s ease,border-color .15s ease,color .15s ease';
const BTN_HOVER = 'background:var(--sph-accent);border-color:var(--sph-accent);color:var(--sph-accent-ink);outline:none';

export function css(s: Settings): string {
	const { fetch } = classes();
	// Following the suite: the bar (a .sph-ui element) sets no colours of its own and takes the suite's live
	// variables from #sph-theme, so it changes together with every other part. Own colours: set them here.
	const suite = suiteTheme(s);
	// Steam's own button is not a .sph-ui element, so it always needs the values written out
	const vars = suite ? suiteVars(suite.all) : lookVars(s.look);
	let out =
		(suite ? '' : `:where(.sph-ui.sl-lm){${vars}}`) +
		`.sl-lm{box-sizing:border-box;width:100%;flex:1 0 100%;align-self:stretch;padding:16px 0;color:var(--sph-text);-webkit-user-select:none;user-select:none}` +
		`.sl-lm *{box-sizing:border-box}` +
		`.sl-lm-row{display:flex;align-items:center;justify-content:center;gap:12px}` +
		`.sl-lm-rule{flex:1 1 0;min-width:12px;height:1px;background:var(--sph-line)}` +
		`.sl-lm-btn{flex:0 0 auto;min-width:136px;${BTN}}` +
		`.sl-lm-btn svg{width:14px;height:14px;flex:none;color:var(--sph-accent);transition:color .15s ease}` +
		`.sl-lm-btn:not(:disabled):hover,.sl-lm-btn:not(:disabled):focus-visible{${BTN_HOVER}}` +
		`.sl-lm-btn:not(:disabled):hover svg,.sl-lm-btn:not(:disabled):focus-visible svg{color:var(--sph-accent-ink)}` +
		`.sl-lm-btn:not(:disabled):active{filter:brightness(.92)}` +
		`.sl-lm-btn:disabled{opacity:.45;cursor:default}` +
		`.sl-lm-count{margin-top:9px;text-align:center;font-family:"Motiva Sans",Arial,sans-serif;font-size:11px;letter-spacing:.6px;text-transform:uppercase;color:var(--sph-muted)}`;
	// Steam's own "load more" buttons get the same look, so every button on the page matches.
	if (live(s) && s.restyle) {
		const own = [fetch].filter(Boolean).map((c) => `.${c}.${c}`);
		if (own.length) {
			const sel = own.join(',');
			const hov = own.map((c) => `${c}:not([disabled]):not(.Disabled):hover,${c}.gpfocus`).join(',');
			const dis = own.map((c) => `${c}[disabled],${c}.Disabled`).join(',');
			out += `:where(${sel}){${vars}}${sel}{${BTN};display:flex;width:max-content;min-width:136px;margin:16px auto}${hov}{${BTN_HOVER}}${dis}{opacity:.45;cursor:default}`;
		}
	}
	// after the restyle rule and more specific, so it wins
	// (what follows the marker is Steam's own footer: that button, or "End of feed", which is not true yet)
	if (live(s) && s.tidy && fetch) out += `.sl-lm-spot~.${fetch}.${fetch}.${fetch},.sl-lm-spot~*{display:none!important}`;
	return out;
}

export function ensureStyle(doc: Document | null | undefined) {
	if (!doc?.head) return;
	let st = doc.getElementById(STYLE_ID) as HTMLStyleElement | null;
	if (!st) {
		st = doc.createElement('style');
		st.id = STYLE_ID;
		// Last in <head>, so our colours beat the other features' zero-specificity defaults.
		// A Steam theme still wins: its .sph-ui rules have real specificity.
		doc.head.appendChild(st);
	}
	const text = css(S);
	if (st.textContent !== text) st.textContent = text;
	// the suite's variables must be in this document for the bar to take them
	const suite = suiteTheme(S);
	if (suite) applyTheme(doc, suite);
}

/** Refresh our style in every window that has it. */
function restyle() {
	try {
		W.g_PopupManager?.m_mapPopups?.forEach?.((p: any) => {
			const d = p?.m_popup?.document;
			if (d?.getElementById(STYLE_ID)) ensureStyle(d);
		});
	} catch {}
}

const btn = (act: string, icon: string, label: string, title: string, disabled = false) =>
	`<button type="button" class="sl-lm-btn" data-sl-lm="${act}" title="${title}"${disabled ? ' disabled' : ''}>${icon}<span>${label}</span></button>`;
const row = (inner: string) => `<div class="sl-lm-row"><span class="sl-lm-rule"></span>${inner}<span class="sl-lm-rule"></span></div>`;

/** The Activity bar's HTML. Also used by the preview in Settings. */
export function barHtml(s: Settings, shown?: number, total?: number): string {
	const left = shown !== undefined && total !== undefined ? total - shown : undefined;
	const more = btn('more', ICON_MORE, 'Load more', `Show ${s.step} more day${s.step > 1 ? 's' : ''} of activity`);
	const all = s.showAll ? btn('all', ICON_ALL, 'Show all', 'Show all the activity Steam has already loaded', left !== undefined && left <= s.step) : '';
	let count = '';
	if (s.count && shown !== undefined)
		count = `<div class="sl-lm-count">${total !== undefined ? `Showing ${shown} of ${total} day${total === 1 ? '' : 's'}` : `${shown} day${shown === 1 ? '' : 's'} shown`}</div>`;
	return row(more + all) + count;
}

const lastHtml = new WeakMap<HTMLElement, string>();
function setHtml(host: HTMLElement, html: string) {
	if (lastHtml.get(host) === html) return;
	lastHtml.set(host, html);
	host.innerHTML = html;
}

function makeHost(doc: Document, kind: string): HTMLElement {
	const host = doc.createElement('div');
	host.className = 'sl-lm sph-ui';
	host.dataset.sphWin = 'loadmore';
	host.dataset.slLmKind = kind;
	host.addEventListener('click', onClick);
	// redraw on hover, so the count and "Show all" are fresh if Steam added days meanwhile (cheap)
	host.addEventListener('pointerenter', () => {
		if (host.dataset.slLmKind === 'feed') renderFeed(host);
	});
	return host;
}

// ---------- 1. Activity feed ----------

type Fire = () => void;
const fires = new WeakMap<HTMLElement, Fire>();
const fired = new WeakSet<Element>();
let pending = 0;
let pendingUntil = 0;
let pendingApp: number | undefined;
/** days shown at the last step of a multi-day click: a step that doesn't add a day ends the chain */
let pendingShown = -1;

function renderFeed(host: HTMLElement) {
	const spot = host.parentElement;
	const { shown, appid } = spot ? feedProps(spot) : {};
	setHtml(host, barHtml(S, shown, totalDays(appid)));
}

const feedOf = (t: Element | null | undefined) => (cls.feed ? (t?.closest?.(`.${cls.feed}`) as HTMLElement | null) : null);

/** Keep the end of the feed level with the right column. */
function level(t: HTMLElement) {
	const feed = feedOf(t);
	if (!feed) return;
	if (!S.lineUp) return forget(feed);
	lineUp(feed, feedProps(t).appid, () => {
		const spot = feed.querySelector<HTMLElement>('.sl-lm-spot') ?? undefined;
		const bar = spot?.querySelector<HTMLElement>(':scope > .sl-lm') ?? undefined;
		const { shown, appid } = spot ? feedProps(spot) : {};
		return {
			spot,
			bar,
			steam: (!bar && cls.fetch && feed.querySelector<HTMLElement>(`.${cls.fetch}`)) || undefined,
			left: Math.max(0, (totalDays(appid) ?? 0) - (shown ?? 0)),
			add: () => {
				pending = 0;
				if (bar) fires.get(bar)?.();
			},
		};
	});
}

function fireFeed(host: HTMLElement, all: boolean, b: HTMLElement) {
	const fire = fires.get(host);
	if (!fire) return;
	// a day added by lineUp that Steam never answered must not swallow this press
	if (host.parentElement) fired.delete(host.parentElement);
	const opened = openCut(feedOf(host));
	// the rest of a day that was cut is one of the days asked for
	if (opened && !all && S.step === 1) return;
	let want = S.step - (opened && !all ? 1 : 0);
	if (all) {
		const spot = host.parentElement;
		const { shown, appid } = spot ? feedProps(spot) : {};
		const total = totalDays(appid);
		want = total !== undefined && shown !== undefined ? Math.max(1, total - shown) : 1000;
	} else {
		// never ask for more days than are left, so nothing is left over for later
		const spot = host.parentElement;
		const { shown, appid } = spot ? feedProps(spot) : {};
		const total = totalDays(appid);
		if (total !== undefined && shown !== undefined) want = Math.max(1, Math.min(want, total - shown));
	}
	pending = want - 1;
	pendingUntil = Date.now() + 3000;
	pendingApp = host.parentElement ? feedProps(host.parentElement).appid : undefined;
	pendingShown = host.parentElement ? (feedProps(host.parentElement).shown ?? -1) : -1;
	b.setAttribute('disabled', '');
	// If Steam didn't react (rare), give the button back.
	setTimeout(() => {
		if (b.isConnected) {
			b.removeAttribute('disabled');
			lastHtml.delete(host);
			// forget the unanswered marker too, or the next click would be ignored
			if (host.parentElement) fired.delete(host.parentElement);
		}
	}, 1500);
	fire();
}

function mountFeed(t: HTMLElement, fire: Fire) {
	const doc = t.ownerDocument;
	ensureStyle(doc);
	t.classList.add('sl-lm-spot');
	let host = t.querySelector(':scope > .sl-lm') as HTMLElement | null;
	if (!host) {
		host = makeHost(doc, 'feed');
		t.appendChild(host);
	}
	fires.set(host, fire);
	renderFeed(host);
	level(t);
}

function fakeEntry(e: IntersectionObserverEntry): IntersectionObserverEntry {
	return {
		isIntersecting: true,
		intersectionRatio: 1,
		target: e.target,
		time: performance.now(),
		boundingClientRect: e.boundingClientRect,
		intersectionRect: e.boundingClientRect,
		rootBounds: e.rootBounds,
	} as IntersectionObserverEntry;
}

function gateFeed(entries: IntersectionObserverEntry[], obs: IntersectionObserver, cb: IntersectionObserverCallback) {
	if (!live()) return cb(entries, obs);
	const pass: IntersectionObserverEntry[] = [];
	for (const e of entries) {
		const t = e.target as HTMLElement;
		if (!inFeed(t)) {
			pass.push(e);
			continue;
		}
		const fire = () => {
			if (fired.has(t)) return;
			fired.add(t);
			try {
				cb([fakeEntry(e)], obs);
			} catch {}
		};
		if (fired.has(t)) continue; // an old marker Steam already answered
		const fp = feedProps(t);
		// a new marker means a day was added (Steam keys it by the day count), even if the count can't be read
		const nowShown = fp.shown ?? pendingShown + 1;
		if (pending > 0 && Date.now() < pendingUntil && t.isConnected && fp.appid === pendingApp && nowShown > pendingShown) {
			// one click asked for more than one day: keep going with Steam's next sentinel
			pending--;
			pendingShown = nowShown;
			pendingUntil = Date.now() + 3000;
			queueMicrotask(fire);
			continue;
		}
		pending = 0;
		try {
			mountFeed(t, fire);
		} catch {}
	}
	if (pass.length) cb(pass, obs);
}

// ---------- clicks ----------

function onClick(e: MouseEvent) {
	const b = (e.target as Element)?.closest?.('[data-sl-lm]') as HTMLElement | null;
	if (!b || b.hasAttribute('disabled')) return;
	e.preventDefault();
	e.stopPropagation();
	const host = b.closest('.sl-lm') as HTMLElement | null;
	if (!host) return;
	fireFeed(host, b.dataset.slLm === 'all', b);
}

// ---------- wrapping IntersectionObserver in Steam's main window ----------

function patchWindow(win: any) {
	try {
		if (!win || win[FLAG] || typeof win.IntersectionObserver !== 'function') return;
		const Orig = win.IntersectionObserver;
		const Wrapped: any = function (this: any, cb: IntersectionObserverCallback, opts?: IntersectionObserverInit) {
			// keep subclasses (class X extends IntersectionObserver) working
			const make = (c: IntersectionObserverCallback) => Reflect.construct(Orig, [c, opts], (new.target as any) || Orig);
			if (typeof cb !== 'function' || !opts) return make(cb);
			if (opts.rootMargin === MARGIN) return make((en: IntersectionObserverEntry[], obs: IntersectionObserver) => gateFeed(en, obs, cb));
			return make(cb);
		};
		Wrapped.prototype = Orig.prototype;
		Object.setPrototypeOf(Wrapped, Orig);
		win.IntersectionObserver = Wrapped;
		win[FLAG] = true;
		status.windows++;
	} catch {}
}

/** Only Steam's desktop main window (not Big Picture, which is driven by a controller). */
function patchPopup(p: any) {
	try {
		const name = String(p?.m_strName ?? p?.GetName?.() ?? '');
		if (!/^SP Desktop/i.test(name)) return;
		patchWindow(p?.m_popup);
	} catch {}
}

function scanPopups() {
	const pm = W.g_PopupManager;
	if (!pm) return false;
	try {
		pm.m_mapPopups?.forEach?.((p: any, name: string) => {
			if (typeof name === 'string' && !/^SP Desktop/i.test(name)) return;
			patchWindow(p?.m_popup);
		});
	} catch {}
	return true;
}

let started = false;
export function start() {
	if (off) {
		off = false;
		// switched on again: Steam's own button gets its look back; the bar comes with Steam's next marker
		if (started) applySettings(S);
	}
	if (started) return;
	started = true;
	// a game with everything already shown has no end marker, so its feed is found here
	onPulse(() => {
		if (!live() || !S.lineUp) return;
		const c = classes().feed;
		const feed = c ? mainWindowDoc()?.querySelector<HTMLElement>(`.${c}`) : undefined;
		if (feed && !watched(feed)) level(feed);
	});
	// the suite look changed (or was read for the first time): Steam's restyled button holds a copy of it
	onPrice(() => {
		if (S.matchSuite) restyle();
	});
	const boot = (): void => {
		if (!scanPopups()) {
			setTimeout(boot, 2000);
			return;
		}
		try {
			W.g_PopupManager.AddPopupCreatedCallback?.(patchPopup);
		} catch {}
		// a few late checks in case the window appears without the callback, then nothing runs in the background
		for (const ms of [5000, 30000, 120000]) setTimeout(scanPopups, ms);
	};
	boot();
}

/** Called by Settings after a change: restyle and redraw any bar on screen. */
export function applySettings(s: Settings) {
	S = s;
	if (!live() || !S.lineUp) forget();
	restyle();
	const docs: Document[] = [];
	try {
		W.g_PopupManager?.m_mapPopups?.forEach?.((p: any) => p?.m_popup?.document && docs.push(p.m_popup.document));
	} catch {}
	for (const d of docs) {
		d.querySelectorAll<HTMLElement>('.sl-lm[data-sl-lm-kind]').forEach((h) => {
			if (!live()) {
				// hand control back to Steam: show the next day, after that Steam loads by itself again
				const fire = fires.get(h);
				forget();
				h.parentElement?.classList.remove('sl-lm-spot');
				h.remove();
				fire?.();
				return;
			}
			lastHtml.delete(h);
			renderFeed(h);
			if (h.parentElement) level(h.parentElement);
		});
	}
}

/** Switched off in the suite: every bar goes, Steam's button looks stock again and the feed loads by itself, at once. */
export function stop() {
	if (off) return;
	off = true;
	pending = 0;
	applySettings(S);
	try {
		W.g_PopupManager?.m_mapPopups?.forEach?.((p: any) => {
			const d = p?.m_popup?.document as Document | undefined;
			// the Settings preview (if open) still needs the bar's own rules, without the rules for Steam's button
			if (d && !d.querySelector('.sl-lm')) d.getElementById(STYLE_ID)?.remove();
		});
	} catch {}
}

export const current = () => S;
