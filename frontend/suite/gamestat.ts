// One more stat in Steam's own stats row on a Library game page (Play time, Achievements...). Shared by Player
// Count and Size on Disk. Plain DOM: nothing here depends on Steam's internals but its CSS class names (from
// Millennium's playSectionClasses, or copied from a stat already in the row when a name is missing).
import { playSectionClasses } from 'millennium';

const W = window as any;

/** App ids from here up are non-Steam games (shortcuts). */
export const SHORTCUT_MIN = 2147483648;

/** The name a game has on Steam. The Game Renamer plugin writes your own name over display_name and keeps Steam's here:
 *  purchases, gifts and SteamGridDB only know Steam's. */
export const steamName = (overview: any): string | undefined => overview?.__gr_originalName || overview?.display_name || undefined;

/** The app of the Library page that is open, if any. */
export function currentAppId(): number | undefined {
	const path: string | undefined = W.MainWindowBrowserManager?.m_lastLocation?.pathname;
	const m = path?.match(/^\/library\/app\/(\d+)/);
	return m ? Number(m[1]) : undefined;
}

const cls = () => playSectionClasses as Record<string, string> | undefined;

/** The stats row of the page's play bar. Steam keeps a second, compact copy of the play bar for when the page is
 *  scrolled down; that one sits in an absolutely positioned layer and is skipped. (Non-Steam games have an empty
 *  stats row.) */
export function statsRow(doc: Document): HTMLElement | null {
	const c = cls();
	if (!c?.GameStatsSection) return null;
	return firstBar(doc, (bar) => bar.querySelector(`.${c.GameStatsSection}`) as HTMLElement | null);
}

/** The play bar that sits in the page itself (never the compact copy, see above). */
export const pagePlayBar = (doc: Document): HTMLElement | null => firstBar(doc, (bar) => bar);

function firstBar(doc: Document, want: (bar: HTMLElement) => HTMLElement | null): HTMLElement | null {
	const c = cls();
	if (!c?.PlayBar) return null;
	const view = doc.defaultView!;
	const floating = (e: Element | null) => !!e && /^(absolute|fixed)$/.test(view.getComputedStyle(e).position);
	for (const bar of Array.from(doc.querySelectorAll(`.${c.PlayBar}`)) as HTMLElement[]) {
		if (bar.getBoundingClientRect().width <= 0 || floating(bar) || floating(bar.parentElement)) continue;
		const found = want(bar);
		if (found) return found;
	}
	return null;
}

export interface StatClasses {
	stat: string;
	icon: string;
	right: string;
	label: string;
	value: string;
}

/** An icon as a CSS picture (as a mask only its shape counts, so the colour is plain black). */
const iconUrl = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ').replace(/currentColor/g, '#000'))}")`;

/** In a narrow window the row wraps, and what no longer fits hangs out of the play bar over what is below it. Ours then
 *  gives up its icon first, and goes away only when that is not enough. Looked at a few times (Steam's own stats come
 *  one by one) and again when the bar gets another width. */
function fitBar(el: HTMLElement) {
	const bar = el.closest<HTMLElement>(`.${cls()?.PlayBar}`);
	if (!bar) return;
	const icon = el.firstElementChild as HTMLElement;
	const w = String(bar.clientWidth);
	const same = el.dataset.w === w;
	const looks = same ? Number(el.dataset.looks) || 0 : 0;
	if (looks > 6) return;
	el.dataset.w = w;
	el.dataset.looks = String(looks + 1);
	const show = (n: number) => {
		el.dataset.small = String(n);
		if (n > 0) icon.style.setProperty('display', 'none', 'important');
		else icon.style.removeProperty('display');
		if (n > 1) el.style.setProperty('display', 'none', 'important');
		else el.style.removeProperty('display');
	};
	const barEnd = () => bar.getBoundingClientRect().bottom;
	/** a theme can let the bar grow with what is in it (Steam's keeps its height): ours must not add a row to it, nor
	 *  push one of Steam's stats to a new one */
	const addsRow = () => {
		const others = Array.from(el.parentElement!.children).some((k) => k !== el && !OURS.has(k.id) && k.getBoundingClientRect().height > 0);
		if (!others || el.style.display === 'none') return false;
		const end = barEnd();
		el.style.setProperty('display', 'none', 'important');
		const without = barEnd();
		el.style.removeProperty('display');
		return end > without + 8;
	};
	let n = same ? Number(el.dataset.small) || 0 : 0;
	if (!same) show(0);
	while (n < 2 && (el.getBoundingClientRect().bottom > barEnd() + 2 || addsRow())) show(++n);
}

/** Our stats (never copied from: their class may be a copy too). */
const OURS = new Set(['sld-stat', 'slp-stat']);

/** Class names for a stat: Steam's own (the same a plain stat uses), or copied from a stat in the row. */
export function statClasses(row: HTMLElement): StatClasses | undefined {
	const c = cls() ?? {};
	if (c.GameStat && c.GameStatIcon && c.GameStatRight && c.PlayBarLabel && c.PlayBarDetailLabel)
		return {
			stat: `${c.GameStat} ${c.Playtime ?? ''}`.trim(),
			icon: `${c.GameStatIcon} ${c.PlaytimeIcon ?? ''}`.trim(),
			right: c.GameStatRight,
			label: c.PlayBarLabel,
			value: c.PlayBarDetailLabel,
		};
	// a stat whose right side is just a label and a value
	for (const k of Array.from(row.children).reverse()) {
		if (OURS.has(k.id) || k.childElementCount !== 2) continue;
		const [icon, right] = Array.from(k.children);
		if (!icon.querySelector('svg') || right.childElementCount !== 2) continue;
		const [l, v] = Array.from(right.children);
		if (l.childElementCount || v.childElementCount) continue;
		return { stat: k.className, icon: icon.className, right: right.className, label: l.className, value: v.className };
	}
	return undefined;
}

export interface Shown {
	value: string;
	tip: string;
	aria: string;
	click: (() => void) | undefined;
}

/**
 * A stat drawn into the row on every heartbeat: `get` says what to show for the open game (or nothing).
 * `skip` is a selector of an element that means "the plugin this replaces is drawing its own": then ours stays away.
 */
export function makeStat(o: { id: string; label: string; icon: string; order: number; skip: string; name: string }) {
	let clickFn: (() => void) | undefined;
	// the stats row was not found on this page: look less often after a while
	let missSince = 0;
	let missLast = 0;
	let lastApp = 0;
	const miss = (old: HTMLElement | null | undefined) => {
		old?.remove();
		const now = Date.now();
		if (!missSince) missSince = now;
		missLast = now;
	};

	function build(doc: Document, k: StatClasses): HTMLElement {
		const el = doc.createElement('div');
		el.id = o.id;
		el.className = k.stat;
		el.style.order = String(o.order);
		// the Steam Enhanced theme draws every stat's icon itself, by kind of stat: it gets ours instead of the clock
		el.style.setProperty('--se-stat-icon', iconUrl(o.icon));
		el.innerHTML = `<div class="${k.icon}">${o.icon}</div><div class="${k.right}"><span class="${k.label}"></span><span class="${k.value}"></span></div>`;
		el.lastElementChild!.firstElementChild!.textContent = o.label;
		const run = () => {
			try {
				clickFn?.();
			} catch (e) {
				console.warn(`[Vaporkit] ${o.name}: click`, e);
			}
		};
		el.addEventListener('click', run);
		el.addEventListener('keydown', (e) => {
			if (!clickFn || (e.key !== 'Enter' && e.key !== ' ')) return;
			e.preventDefault();
			run();
		});
		return el;
	}

	/** One heartbeat. `doc` is the main window's document (or undefined), `extraKey` anything else that changes the look. */
	return function draw(doc: Document | undefined, appid: number | undefined, shown: Shown | undefined, extraKey = '') {
		const old = doc?.getElementById(o.id);
		if (!doc || !appid || !shown) {
			old?.remove();
			if (!appid) lastApp = 0;
			return;
		}
		if (appid !== lastApp) {
			lastApp = appid;
			missSince = 0;
		}
		const key = `${appid}|${shown.value}|${shown.tip}|${!!shown.click}|${extraKey}`;
		// nothing changed and still on the page: done (the usual case)
		if (old && old.isConnected && old.dataset.key === key) return fitBar(old);
		// not found for 8 s on this page (a Steam update renamed its classes?): look only every 30 s from then on
		if (missSince && Date.now() - missSince > 8000 && Date.now() - missLast < 30000) return;
		const row = statsRow(doc);
		if (!row || row.querySelector(o.skip)) return miss(old);
		const k = statClasses(row);
		if (!k) return miss(old);
		missSince = 0;
		const el = old && old.className === k.stat ? old : build(doc, k);
		if (old && old !== el) old.remove();
		const v = el.lastElementChild?.lastElementChild;
		if (v && v.textContent !== shown.value) v.textContent = shown.value;
		el.dataset.slsTip = shown.tip;
		el.style.cursor = shown.click ? 'pointer' : 'default';
		el.setAttribute('aria-label', shown.aria);
		if (shown.click) {
			el.setAttribute('role', 'button');
			el.tabIndex = 0;
		} else {
			el.removeAttribute('role');
			el.removeAttribute('tabindex');
		}
		clickFn = shown.click;
		el.dataset.key = key;
		el.dataset.app = String(appid);
		if (el.parentElement !== row) {
			row.appendChild(el);
		}
		delete el.dataset.w; // something else to show: measured again
		fitBar(el);
	};
}
