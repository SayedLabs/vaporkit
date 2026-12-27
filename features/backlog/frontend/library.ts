// Everything Backlog Tracker shows in the Steam Library:
//  - the status control under the game's play bar (or on a corner of its header image),
//  - small marks on game covers (tags on the pictures + one small stylesheet),
//  - optional Steam collections, one per status,
//  - optional "mark as Playing when the game starts".
// Read-only on Steam's own UI: it adds its own elements and one stylesheet, and never hooks Steam windows.
import { accountInUse } from '../../../frontend/suite/account';
import { heroContainer, heroEdge, putOnHero, underNames } from '../../../frontend/suite/hero';
import { activeLook, getBacklog, isLoadFailed, getSaveError, getSettings, getVersion, load, setSharedLookFromTheme, setStatus, Status, STATUSES, statusLabel, subscribe, svg, fmtDate, updateSettings } from '../shared/backlog';
import { lookCss, statusColors } from '../shared/theme';
import { diag } from '../shared/diag';
import { currentPrice, priceFileExisted, priceLoaded } from '../../price/frontend/store';
import { followNeighbour } from '../../../frontend/suite/fit';
import { guardHold } from '../../../frontend/suite/guard';
import { notice } from '../../../frontend/suite/notice';
import { onPulse } from '../../../frontend/suite/pulse';
import { getCollection, steamCollectionsReady, userCollections, whenSteamReady } from '../../../frontend/suite/ready';
import { playSectionClasses } from 'millennium';

const W = window as any;
const CTL = 'slb-ctl';
const MENU = 'slb-menu';

const CSS = `
#${CTL}{position:absolute;z-index:101;font-family:"Motiva Sans",Arial,sans-serif;font-size:12px;color:var(--sph-text);background:var(--sph-float);backdrop-filter:blur(8px);border:var(--slb-edge);border-radius:max(var(--sph-radius),2px);box-shadow:0 6px 18px #0008;padding:4px;box-sizing:border-box;user-select:none}
#${CTL} *,#${MENU} *{box-sizing:border-box}
#${CTL} .seg{display:grid;grid-template-columns:repeat(5,1fr);gap:4px}
#${CTL} button,#${MENU} button{all:unset;display:flex;align-items:center;justify-content:center;gap:6px;height:30px;padding:0 12px;border-radius:var(--sph-radius-sm);color:var(--sph-muted);cursor:pointer;white-space:nowrap;transition:background .12s,color .12s}
#${CTL} button svg,#${MENU} button svg{color:var(--c);flex:none}
#${CTL} button:hover,#${MENU} button:hover{background:var(--sph-hover);color:var(--sph-strong)}
#${CTL} button.on,#${MENU} button.on{background:var(--c);color:var(--i,var(--slb-ink));font-weight:600}
#${CTL} button.on svg,#${MENU} button.on svg{color:var(--i,var(--slb-ink))}
#${CTL} button:disabled{cursor:default;background:none;color:var(--sph-muted)}
#${CTL} button:focus-visible,#${MENU} button:focus-visible{outline:2px solid var(--sph-accent);outline-offset:-2px}
#${CTL}.icons .seg button{width:34px;padding:0}
#${CTL}.pill{padding:0}
#${CTL}.pill button{height:32px;padding:0 12px;color:var(--sph-strong);gap:8px}
#${CTL} .dot{width:8px;height:8px;border-radius:50%;background:var(--c);flex:none}
#${CTL}.pill .chev{color:var(--sph-muted)}
#${MENU}{position:fixed;z-index:10000;display:grid;grid-template-columns:1fr 1fr;gap:4px;padding:4px;font-family:"Motiva Sans",Arial,sans-serif;font-size:12px;background:var(--sph-float);backdrop-filter:blur(8px);border:var(--slb-edge);border-radius:max(var(--sph-radius),2px);box-shadow:0 6px 18px #000a}
#${MENU} button{justify-content:flex-start}
#${MENU} button.clr{justify-content:center;--c:var(--sph-muted)}
#${MENU} button.wide{grid-column:1 / -1;justify-content:center}
#${CTL}.under{backdrop-filter:none;position:relative;z-index:1;margin:10px 20px 0;box-shadow:0 2px 8px #0005}
#${CTL}.under .seg button{min-width:0;overflow:hidden}
#${CTL}.under .seg button span{overflow:hidden;text-overflow:ellipsis}
#${CTL}.under:not(.pill):not(.icons){container-type:inline-size}
@container (max-width:620px){#${CTL} .seg button span{display:none}#${CTL} .seg button{padding:0}}
#${CTL}.under.pill,#${CTL}.under.icons{width:fit-content;margin:10px auto 0}
`;

const enc = (s: string) => `url("data:image/svg+xml,${encodeURIComponent(s)}")`;
const coverIcon = (k: Status) => enc(svg(k, 12).replace('currentColor', statusColors(activeLook(), getSettings().colors).inks[k]));

function mainDocument(): Document | undefined {
	try {
		return W.g_PopupManager?.GetExistingPopup?.('SP Desktop_uid0')?.m_popup?.document;
	} catch {
		return undefined;
	}
}

function currentAppId(): number | undefined {
	const path: string | undefined = W.MainWindowBrowserManager?.m_lastLocation?.pathname;
	const m = path?.match(/\/library\/app\/(\d+)/);
	return m ? Number(m[1]) : undefined;
}

export const gameName = (appid: number): string | undefined => {
	try {
		return W.appStore?.GetAppOverviewByAppID?.(appid)?.display_name || undefined;
	} catch {
		return undefined;
	}
};

export const openGame = (appid: number) => {
	try {
		W.SteamClient?.URL?.ExecuteSteamURL?.(`steam://nav/games/details/${appid}`);
	} catch {}
};

/** Under the play bar: the element to put the control after (Steam's play bar box), or null while the page
 *  is not drawn. Steam keeps a second, compact copy of the play bar for when the page is scrolled down; that
 *  one sits in an absolutely positioned layer and is skipped. */
const OURS = /^(sl|sph|sqn|pti|sach|sfc|sga|gift-history)/;
function underPlaySpot(doc: Document): Element | null {
	const cls = (playSectionClasses as any)?.PlayBar;
	if (!cls) return null;
	const view = doc.defaultView!;
	const floating = (e: Element | null) => !!e && /^(absolute|fixed)$/.test(view.getComputedStyle(e).position);
	for (const bar of Array.from(doc.querySelectorAll(`.${cls}`))) {
		if (bar.getBoundingClientRect().width <= 0) continue;
		// the bar's own box (the bar and a thin shade under it) is what sits in the page; what the suite adds
		// inside it (the Gift History badge) does not count
		const p = bar.parentElement;
		const own = p ? Array.from(p.children).filter((k) => !k.id || !OURS.test(k.id)).length : 99;
		const box = p && own <= 3 ? p : bar;
		if (floating(box) || floating(bar) || !box.parentElement) continue;
		return box;
	}
	return null;
}

// ---------------------------------------------------------------- styles

function styleEl(doc: Document, id: string): HTMLStyleElement {
	let st = doc.getElementById(id) as HTMLStyleElement | null;
	if (!st) {
		st = doc.createElement('style');
		st.id = id;
		// first in <head>, so a Steam theme that comes later wins on equal specificity
		doc.head.insertBefore(st, doc.head.firstChild);
	}
	return st;
}

let lookKey = '';
let coverKey: unknown[] = [];
let lastTagKey: unknown[] = [];
/** Two stylesheets: the look (small) and the cover marks (only rebuilt when the backlog or cover options change). */
let fast: unknown[] = [];
function ensureStyles(doc: Document) {
	// cheap path: nothing changed and both styles are still in the page
	const now = [doc, activeLook(), getSettings(), getBacklog()];
	if (now.every((k, i) => k === fast[i]) && doc.getElementById('slb-style')?.isConnected && doc.getElementById('slb-covers')?.isConnected) return;
	fast = now;
	const look = styleEl(doc, 'slb-style');
	const css = lookCss(activeLook(), getSettings().colors) + CSS;
	if (lookKey !== css || !look.textContent) {
		lookKey = css;
		look.textContent = css;
	}
	const covers = styleEl(doc, 'slb-covers');
	const s = getSettings();
	const key = [s.covers, JSON.stringify(s.coverStatuses), JSON.stringify(statusColors(activeLook(), s.colors).inks)];
	if (key.some((k, i) => k !== coverKey[i]) || covers.dataset.built !== '1') {
		coverKey = key;
		covers.dataset.built = '1';
		covers.textContent = coverCss();
	}
	watchCovers(doc);
	// a status changed (or the shown statuses did): re-tag the covers on screen
	const tagKey = [getBacklog(), s.covers, JSON.stringify(s.coverStatuses)];
	if (tagKey.some((k, i) => k !== lastTagKey[i])) {
		lastTagKey = tagKey;
		tagAll(doc);
	}
}

/** The cover marks. v1.1.6: the covers are tagged (data-slb on the picture, data-slbp on its box) by a small
 *  watcher that only looks at pictures Steam adds or changes, and the CSS matches those tags. Before, one big
 *  :has() rule per status listed every game's picture: Chromium re-checked it on every hover, about a fifth of
 *  the work Steam did while the mouse moved over covers. Only portrait cover art is matched (Steam CDN, local
 *  cache and your own custom covers), never the small game icons, which use other file names. */
function coverCss(): string {
	const s = getSettings();
	if (s.covers === 'off') return '';
	const badge = s.covers === 'badge' || s.covers === 'both';
	const frame = s.covers === 'frame' || s.covers === 'both';
	let css = badge ? ':where([data-slbp]){position:relative}' : '';
	for (const st of STATUSES) {
		if (!s.coverStatuses[st.id]) continue;
		if (frame) css += `img[data-slb="${st.id}"]{outline:3px solid var(--slb-${st.id});outline-offset:-3px}`;
		if (badge)
			css +=
				`[data-slbp="${st.id}"]::after{content:"";position:absolute;top:6px;left:6px;width:22px;height:22px;border-radius:50%;z-index:5;pointer-events:none;` +
				`background:var(--slb-${st.id}) ${coverIcon(st.id)} center/12px no-repeat;box-shadow:0 1px 4px #000a}`;
	}
	return css;
}

// the app id is the number right before the file (or one folder of letters/numbers before it)
const COVER_RE = /\/(\d+)\/(?:[^/?#]+\/)?[^/?#]*(?:library_600x900|library_capsule)|\/(\d+)_library_600x900|\/customimages\/(\d+)p\./;
let coverObs: MutationObserver | undefined;
let coverDoc: Document | undefined;

/** The status to show on one picture, or '' for none. */
function coverStatus(img: HTMLImageElement): string {
	const m = COVER_RE.exec(img.getAttribute('src') ?? '');
	// (a theme can use the cover as the page's big header picture too: no mark there)
	if (!m || /(^|[\s_-])hero/i.test(img.className)) return '';
	const id = m[1] ?? m[2] ?? m[3];
	const st = getBacklog()[id]?.s;
	return st && getSettings().coverStatuses[st as Status] ? st : '';
}

function tagCover(img: HTMLImageElement) {
	const st = coverStatus(img);
	const box = img.parentElement;
	if (st && box && restless(box, img.getAttribute('src')!.match(COVER_RE)!.slice(1).join(''))) return;
	if ((img.dataset.slb ?? '') !== st) {
		if (st) img.dataset.slb = st;
		else delete img.dataset.slb;
	}
	if (box && box.tagName === 'DIV') tagBox(box);
}

/** A box that gets the same game's cover again and again (another script keeps changing it) stays without a mark for a
 *  minute. The same for a game whose cover comes back in new boxes, or in turn with another game's. */
let marks = new WeakMap<Element, { game: string; n: number; at: number }>();
let gameMarks = new Map<string, { n: number; at: number }>();
function restless(box: HTMLElement, game: string): boolean {
	const now = Date.now();
	const m = marks.get(box);
	// (the grid uses a box again for another game while you scroll: that starts from zero)
	if (!m || m.game !== game || now - m.at > 60000) marks.set(box, { game, n: 1, at: now });
	else if (++m.n > 20) return true;
	const g = gameMarks.get(game);
	if (!g || now - g.at > (g.n > 60 ? 60000 : 10000)) gameMarks.set(game, { n: 1, at: now });
	else if (++g.n > 60) return true;
	return false;
}

/** The box shows a mark when one of its own pictures is a marked cover (a blur layer or icon beside it does not count). */
function tagBox(box: HTMLElement) {
	let st = '';
	for (const c of Array.from(box.children)) if (c.tagName === 'IMG' && (c as HTMLElement).dataset.slb) st = (c as HTMLElement).dataset.slb!;
	if ((box.dataset.slbp ?? '') === st) return;
	if (st) box.dataset.slbp = st;
	else delete box.dataset.slbp;
}

function tagAll(doc: Document) {
	marks = new WeakMap();
	gameMarks = new Map();
	retag(doc);
}

function retag(doc: Document) {
	doc.querySelectorAll('[data-slb],[data-slbp]').forEach((n) => {
		delete (n as HTMLElement).dataset.slb;
		delete (n as HTMLElement).dataset.slbp;
	});
	if (getSettings().covers === 'off' || !hasEntries()) return;
	doc.querySelectorAll('img').forEach((i) => tagCover(i as HTMLImageElement));
}

/** true once at least one game has a status */
function hasEntries(): boolean {
	for (const _ in getBacklog()) return true;
	return false;
}

/** Watch only for pictures Steam adds or re-points (the grid re-uses boxes while you scroll).
 *  Nothing is watched while the backlog is empty: ensureStyles() calls this again when the first game gets a status. */
function watchCovers(doc: Document) {
	const on = getSettings().covers !== 'off' && hasEntries();
	if (!on) {
		coverObs?.disconnect();
		coverObs = undefined;
		return;
	}
	if (coverObs && coverDoc === doc) return;
	coverObs?.disconnect();
	coverDoc = doc;
	// Marked at once, so a new cover never shows without its mark. But another script (a theme, a plugin) that answers a
	// mark with a new picture would go round with us without Steam ever getting a turn, and Steam would hang: so only a
	// few runs, and little time, before the next frame. What comes after that waits for it.
	let waiting: MutationRecord[] = [];
	let runs = 0;
	let since = 0;
	let lost = false;
	const observer = new MutationObserver((list) => {
		if (!runs) {
			since = Date.now();
			doc.defaultView?.requestAnimationFrame(() => {
				runs = 0;
				if (coverObs !== observer) return;
				const late = waiting.splice(0);
				if (lost) retag(doc);
				else mark(late);
				lost = false;
			});
		}
		if (++runs <= 10 && Date.now() - since < 50) mark(list);
		else if (!lost && waiting.length + list.length < 2000) waiting.push(...list);
		else {
			// a hidden window gets no frames: keep nothing, look at the whole page once when it is shown again
			waiting = [];
			lost = true;
		}
	});
	coverObs = observer;
	const mark = (recs: MutationRecord[]) => {
		for (const r of recs) {
			if (r.type === 'attributes') {
				if ((r.target as Element).tagName === 'IMG') tagCover(r.target as HTMLImageElement);
				continue;
			}
			// a cover taken away without a new one: the box must lose its mark
			if (r.removedNodes.length && (r.target as HTMLElement).dataset?.slbp) tagBox(r.target as HTMLElement);
			r.addedNodes.forEach((n) => {
				if (n.nodeType !== 1) return;
				const el = n as Element;
				if (el.tagName === 'IMG') tagCover(el as HTMLImageElement);
				else if (el.firstElementChild) el.querySelectorAll('img').forEach((i) => tagCover(i as HTMLImageElement));
			});
		}
	};
	coverObs.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
	tagAll(doc);
}

// ---------------------------------------------------------------- the control on the header image

let menuFor = 0;
let outside: ((e: Event) => void) | undefined;
let away: ((e: Event) => void) | undefined;

function closeMenu(doc: Document) {
	doc.getElementById(MENU)?.remove();
	if (outside) doc.removeEventListener('mousedown', outside, true);
	if (away) {
		doc.removeEventListener('wheel', away, true);
		doc.removeEventListener('keydown', away, true);
		doc.defaultView?.removeEventListener('resize', away);
	}
	outside = away = undefined;
	menuFor = 0;
}

function renderCtl(el: HTMLElement, appid: number) {
	const s = getSettings();
	const e = getBacklog()[String(appid)];
	const cur = e?.s;
	if (s.style === 'pill') {
		el.className = `sph-ui pill${el.dataset.place === 'underPlay' ? ' under' : ''}`;
		const c = cur ? `var(--slb-${cur})` : 'var(--sph-muted)';
		el.innerHTML = `<button data-act="menu" style="--c:${c}${cur ? `;--i:var(--slb-${cur}-ink)` : ''}" title="${cur ? `${statusLabel(cur)} since ${fmtDate(e.t)}` : 'Add this game to your backlog'}"><span class="dot"></span><span>${cur ? statusLabel(cur) : 'Add to backlog'}</span><span class="chev">${svg('chev', 12)}</span></button>`;
	} else {
		el.className = `sph-ui${s.labels ? '' : ' icons'}${el.dataset.place === 'underPlay' ? ' under' : ''}`;
		el.innerHTML =
			`<div class="seg">` +
			STATUSES.map((x) => {
				const on = cur === x.id;
				const tip = on ? `${x.past} ${fmtDate(e.t)} · click again to remove from backlog` : `Mark as ${x.label}`;
				return `<button data-s="${x.id}" class="${on ? 'on' : ''}" style="--c:var(--slb-${x.id});--i:var(--slb-${x.id}-ink)" title="${tip}" aria-pressed="${on}">${svg(x.id)}${s.labels ? `<span>${x.label}</span>` : ''}</button>`;
			}).join('') +
			`</div>`;
	}
	if (isLoadFailed()) {
		el.title = getSaveError();
		el.style.opacity = '0.5';
		el.querySelectorAll('button').forEach((b) => {
			b.setAttribute('disabled', '');
			b.title = getSaveError(); // the buttons cover the whole control, so they carry the message
		});
	} else {
		el.style.opacity = '';
		el.removeAttribute('title');
		delete el.dataset.slsTip; // the suite's tooltip may have taken the old error text
	}
	el.dataset.sphWin = 'backlog';
	el.dataset.v = String(getVersion());
}

function openMenu(doc: Document, anchor: HTMLElement, appid: number) {
	closeMenu(doc);
	const cur = getBacklog()[String(appid)]?.s;
	const m = doc.createElement('div');
	m.id = MENU;
	m.className = 'sph-ui';
	m.dataset.sphWin = 'backlog';
	m.innerHTML =
		// two columns: with a status set, Remove fills the last cell; without, the last status takes the whole row
		STATUSES.map(
			(x, i) =>
				`<button data-s="${x.id}" class="${cur === x.id ? 'on' : ''}${!cur && STATUSES.length % 2 && i === STATUSES.length - 1 ? ' wide' : ''}" style="--c:var(--slb-${x.id});--i:var(--slb-${x.id}-ink)">${svg(x.id)}<span>${x.label}</span></button>`,
		).join('') +
		(cur ? `<button class="clr" data-s="">${svg('clear')}<span>Remove from backlog</span></button>` : '');
	doc.body.appendChild(m);
	const r = anchor.getBoundingClientRect();
	const mr = m.getBoundingClientRect();
	const vw = doc.documentElement.clientWidth;
	const vh = doc.documentElement.clientHeight;
	const below = r.bottom + 6 + mr.height < vh;
	m.style.top = `${below ? r.bottom + 6 : Math.max(8, r.top - 6 - mr.height)}px`;
	m.style.left = `${Math.max(8, Math.min(r.left, vw - mr.width - 8))}px`;
	menuFor = appid;
	outside = (e: Event) => {
		const t = e.target as Node;
		// the pill can be redrawn while the menu is open, so look it up instead of trusting the old button
		if (!m.contains(t) && !doc.getElementById(CTL)?.contains(t)) closeMenu(doc);
	};
	doc.addEventListener('mousedown', outside, true);
	// a fixed menu would drift away from its button: close it when the page scrolls, resizes or on Escape
	away = (e: Event) => {
		if (e.type === 'keydown') {
			if ((e as KeyboardEvent).key !== 'Escape') return;
			e.stopPropagation(); // Escape closes our menu only, not Steam's page too
			e.preventDefault();
		}
		if (e.type === 'wheel' && m.contains(e.target as Node)) return;
		closeMenu(doc);
	};
	doc.addEventListener('wheel', away, true);
	doc.addEventListener('keydown', away, true);
	doc.defaultView?.addEventListener('resize', away);
	m.addEventListener('click', (ev) => {
		const b = (ev.target as HTMLElement).closest('button') as HTMLElement | null;
		if (!b) return;
		closeMenu(doc); // first, so the pill redraws with the new status straight away
		setStatus(appid, (b.dataset.s || undefined) as Status | undefined, gameName(appid));
	});
}

function newCtl(doc: Document, appid: number): HTMLElement {
	const s = getSettings();
	const el = doc.createElement('div');
	el.id = CTL;
	el.dataset.app = String(appid);
	el.dataset.place = s.place;
	el.dataset.style = s.style;
	el.addEventListener('click', (ev) => {
		ev.stopPropagation();
		const b = (ev.target as HTMLElement).closest('button') as HTMLElement | null;
		if (!b) return;
		// the control is re-used from game to game under the play bar: always the game it shows now
		const id = Number(el.dataset.app);
		if (b.dataset.act === 'menu') {
			if (menuFor === id && doc.getElementById(MENU)) return closeMenu(doc);
			return openMenu(doc, b, id);
		}
		const st = b.dataset.s as Status;
		const cur = getBacklog()[String(id)]?.s;
		setStatus(id, cur === st ? undefined : st, gameName(id));
	});
	return el;
}

/** Is the control right after a box holding Steam's play bar? */
function underBar(el: HTMLElement): boolean {
	const cls = (playSectionClasses as any)?.PlayBar;
	const prev = el.previousElementSibling;
	return !!cls && !!prev && (prev.classList.contains(cls) || !!prev.querySelector(`:scope > .${cls}`));
}

/** Under the play bar: in the page itself, between the play bar and the Store Page / Community Hub row. */
function mountUnder(doc: Document, appid: number, el: HTMLElement | null): boolean {
	const spot = underPlaySpot(doc);
	if (!spot) return false;
	el ??= newCtl(doc, appid);
	el.dataset.app = String(appid);
	renderCtl(el, appid);
	if (spot.nextElementSibling !== el) spot.insertAdjacentElement('afterend', el);
	followNeighbour(el, spot, '0 0 16px');
	return true;
}

function mountCtl(doc: Document, appid: number): boolean {
	const s = getSettings();
	if (s.place === 'underPlay') {
		if (!mountUnder(doc, appid, null)) return false;
		diag(`app ${appid}: control under the play bar (${s.style})`);
		return true;
	}
	const hero = heroContainer(doc, appid);
	if (!hero) return false;
	const el = newCtl(doc, appid);
	renderCtl(el, appid);
	putOnHero(doc, hero, el, () => avoidOthers(el, hero));
	const r = el.getBoundingClientRect();
	diag(`app ${appid}: control on header (${s.place}, ${s.style}) in ${hero.tagName}.${String(hero.className).slice(0, 40)} rect ${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}`);
	return true;
}

/** Its corner of the picture. If the ratings card or another button of ours sits there, stack below (or above) it
 *  instead of covering it. Idempotent: only writes a style when the right offset changes. */
function avoidOthers(el: HTMLElement, hero: HTMLElement) {
	const host = el.parentElement;
	if (!host) return;
	const doc = el.ownerDocument;
	const set = (k: 'top' | 'bottom' | 'left' | 'right', v: string) => {
		if (el.style[k] !== v) el.style[k] = v;
	};
	const right = el.dataset.place?.endsWith('Right');
	set('left', right ? 'auto' : `${16 + heroEdge(doc, hero, host, 'left')}px`);
	set('right', right ? `${16 + heroEdge(doc, hero, host, 'right')}px` : 'auto');
	const top = el.dataset.place?.startsWith('top');
	let off = 16 + heroEdge(doc, hero, host, top ? 'top' : 'bottom');
	const hr = host.getBoundingClientRect();
	if (top && right) {
		const y = underNames(doc, hero);
		if (y) off = Math.max(off, Math.round(y - hr.top + 10));
	}
	for (const card of Array.from(doc.querySelectorAll<HTMLElement>('#sph-lib-card.lc-hero,#sqn-pill,#sga-hero-btn,#hltb-for-millennium'))) {
		const a = card.getBoundingClientRect();
		const b = el.getBoundingClientRect();
		const h = hero.getBoundingClientRect();
		const overlapX = a.width > 0 && a.left < b.right && b.left < a.right;
		const sameHalf = top ? a.top - h.top < h.height / 2 : h.bottom - a.bottom < h.height / 2;
		if (overlapX && sameHalf && a.bottom > h.top && a.top < h.bottom) off = Math.max(off, top ? Math.round(a.bottom - hr.top + 8) : Math.round(hr.bottom - a.top + 8));
	}
	set('top', top ? `${off}px` : 'auto');
	set('bottom', top ? 'auto' : `${off}px`);
}

// ---------------------------------------------------------------- tick (cheap: a path compare when nothing changed)

let lastApp = 0;
let missSince = 0;
let gaveUp = false;
let gaveUpAt = 0;
let missLogged = 0;
let avoidTick = 0;
let lastTheme: unknown;

function tick() {
	// "Match the suite colours": the theme is already in memory here, so a change shows on the next tick
	// (no timer and no file read). Until the suite's settings were really read, the look read at start stays.
	if (priceLoaded() && priceFileExisted()) {
		const th = currentPrice()?.theme;
		if (th && th !== lastTheme) {
			lastTheme = th;
			setSharedLookFromTheme(th);
		}
	}
	const doc = mainDocument();
	if (!doc) {
		// the window was closed: let go of the old page
		coverObs?.disconnect();
		coverObs = undefined;
		coverDoc = undefined;
		fast = [];
		menuFor = 0;
		outside = away = undefined;
		return;
	}
	ensureStyles(doc);
	const s = getSettings();
	const appid = s.place === 'off' ? undefined : currentAppId();
	const el = doc.getElementById(CTL) as HTMLElement | null;
	if (!appid) {
		el?.remove();
		if (menuFor) closeMenu(doc);
		lastApp = 0;
		return;
	}
	// under the play bar: Steam can redraw the play bar (Play becomes Stop, an update starts...) and put its new
	// box after ours; then the control is put back right under it (a cheap check, no layout reads)
	if (menuFor && menuFor !== appid) closeMenu(doc); // a status menu always belongs to the game on screen
	if (el && el.isConnected && s.place === 'underPlay' && el.dataset.place === s.place && el.dataset.style === s.style && !underBar(el)) {
		mountUnder(doc, appid, el);
	}
	if (el && el.isConnected && Number(el.dataset.app) === appid && el.dataset.place === s.place && el.dataset.style === s.style) {
		if (el.dataset.v !== String(getVersion()) && !(menuFor === appid && doc.getElementById(MENU))) renderCtl(el, appid);
		// the ratings card may arrive after us, or go away
		if (s.place === 'underPlay' && el.previousElementSibling) followNeighbour(el, el.previousElementSibling, '0 0 16px'); // (a theme's styles can come late)
		if (s.place !== 'underPlay' && ++avoidTick % 3 === 0) {
			const hero = heroContainer(doc, appid);
			if (hero) avoidOthers(el, hero);
		}
		return;
	}
	// under the play bar, going to another game: the same control shows the new game (no flicker, no jump)
	if (el && el.isConnected && s.place === 'underPlay' && el.dataset.place === s.place && el.dataset.style === s.style) {
		if (menuFor && menuFor !== appid) closeMenu(doc);
		if (mountUnder(doc, appid, el)) {
			lastApp = appid;
			return;
		}
	}
	el?.remove();
	if (menuFor && menuFor !== appid) closeMenu(doc);
	if (lastApp !== appid) {
		lastApp = appid;
		missSince = Date.now();
		gaveUp = false;
	}
	if (gaveUp) {
		// quiet for a while, then look again: a slow PC draws the page late (the play bar is found by its class name,
		// which costs next to nothing; the header image is not)
		if (Date.now() - gaveUpAt < (s.place === 'underPlay' ? 2000 : 30000)) return;
		gaveUp = false;
		missSince = Date.now();
	}
	if (mountCtl(doc, appid)) return;
	if (Date.now() - missSince > 8000) {
		if (missLogged !== appid) diag(`app ${appid}: ${s.place === 'underPlay' ? 'play bar' : 'header image'} not found yet, trying again`);
		missLogged = appid;
		gaveUp = true;
		gaveUpAt = Date.now();
	}
}

// ---------------------------------------------------------------- Steam collections (optional)

export const COLLECTION_PREFIX = 'Backlog · ';
let syncTimer: any;

const collectionIds = (c: any): number[] => {
	try {
		if (Array.isArray(c?.allApps)) return c.allApps.map((o: any) => o.appid);
		if (c?.apps?.keys) return Array.from(c.apps.keys()) as number[];
	} catch {}
	return [];
};

// Never read Steam's collection lists before steamCollectionsReady(): an early read breaks the Library until restart.

let syncing: Promise<string> | undefined;
let dirty = false;
/** Only one sync at a time, so two runs can never both create the same collection.
 *  A change made during a run is picked up by one more run right after it. */
export function syncCollections(): Promise<string> {
	if (syncing) {
		dirty = true;
		return syncing;
	}
	const run = async (): Promise<string> => {
		let msg = '';
		do {
			dirty = false;
			if (!getSettings().collections) break;
			msg = await guardHold('backlog', doSync);
		} while (dirty);
		return msg || 'Collections are off.';
	};
	return (syncing = run().finally(() => (syncing = undefined)));
}

/** This account's record of its collections. The record of an older version had no account: it goes to the one whose
 *  backlog has (at least half of) the games in it, never to another account that signs in first. */
function myCollections(b: Record<string, unknown>): { ids: Record<string, string>; apps: Record<string, number[]>; old: boolean } {
	const s = getSettings();
	const own = s.collectionsBy[accountInUse()];
	if (own) return { ids: { ...own.ids } as Record<string, string>, apps: { ...own.apps }, old: false };
	const apps = Object.values(s.collectionApps).flat();
	const known = Object.keys(b).length > 0 && apps.filter((id) => b[String(id)]).length * 2 >= apps.length;
	return known ? { ids: { ...s.collectionIds } as Record<string, string>, apps: { ...s.collectionApps }, old: true } : { ids: {}, apps: {}, old: false };
}
/** The backlog had games since Steam started: only then an empty one means "all cleared" and not "nothing here yet". */
let hadGames = false;

/** Steam's own work on a collection may never answer (no connection): then this run ends, and the next change tries again. */
const inTime = (p: unknown) => Promise.race([Promise.resolve(p), new Promise((_, no) => setTimeout(() => no(new Error('Steam did not answer')), 15000))]);

async function doSync(): Promise<string> {
	const cs = W.collectionStore;
	const as = W.appStore;
	if (isLoadFailed()) return 'Collections are paused because your saved backlog could not be read.';
	if (!cs || !as || !steamCollectionsReady()) return 'Steam collections are not ready yet. Try again in a moment.';
	const b = getBacklog();
	if (Object.keys(b).length) hadGames = true;
	else if (!hadGames) return 'Your backlog is empty, so your collections were left as they are.';
	const { ids, apps: put, old } = myCollections(b);
	let changed = 0;
	let made = old;
	for (const st of STATUSES) {
		const name = COLLECTION_PREFIX + st.label;
		const want = new Map<number, any>();
		for (const k of Object.keys(b)) {
			if (b[k].s !== st.id) continue;
			const o = as.GetAppOverviewByAppID?.(Number(k));
			if (o) want.set(Number(k), o);
		}
		// by saved id first (survives a rename), then by name
		let c = (ids[st.id] && getCollection(ids[st.id])) || userCollections().find((x: any) => x?.displayName === name);
		if (!c) {
			if (!want.size) continue;
			c = cs.NewUnsavedCollection(name, undefined, Array.from(want.values()));
			await inTime(c.Save());
			if (c.id) {
				ids[st.id] = String(c.id);
				put[c.id] = Array.from(want.keys());
				made = true;
			}
			changed += want.size;
			continue;
		}
		const known = !!c.id && ids[st.id] === String(c.id);
		if (c.id && !known) {
			ids[st.id] = String(c.id);
			made = true;
		}
		const have = new Set(collectionIds(c));
		const add = Array.from(want.keys()).filter((id) => !have.has(id)).map((id) => want.get(id));
		// Steam shares collections between PCs, and another PC (or account) can have its own backlog in this one: only
		// games this PC wrote down as put there are taken out. (Before 1.5.4 that wasn't written down: then nothing is.)
		const ours = new Set(put[c.id] ?? []);
		const remove = Array.from(have).filter((id) => ours.has(id) && !want.has(id)).map((id) => as.GetAppOverviewByAppID?.(id)).filter(Boolean);
		// (a game that should go but that Steam doesn't know right now stays ours, so the next run tries again)
		const gone = new Set(remove.map((o: any) => o.appid));
		const next = [...want.keys(), ...Array.from(have).filter((id) => ours.has(id) && !want.has(id) && !gone.has(id))];
		const same = put[c.id]?.length === next.length && next.every((id) => ours.has(id));
		if (!add.length && !remove.length) {
			if (c.id && !same) {
				put[c.id] = next;
				made = true;
			}
			continue;
		}
		const dd = c.AsDragDropCollection?.();
		if (!dd) throw new Error('this Steam version does not allow editing collections');
		if (add.length) dd.AddApps(add);
		if (remove.length) dd.RemoveApps(remove);
		if (c.id) {
			put[c.id] = next;
			made = true;
		}
		changed += add.length + remove.length;
	}
	if (made && accountInUse()) {
		const s = getSettings();
		updateSettings({ ...s, collectionsBy: { ...s.collectionsBy, [accountInUse()]: { ids, apps: put } }, ...(old ? { collectionIds: {}, collectionApps: {} } : {}) });
	}
	diag(`collections synced, ${changed} change(s)`);
	return changed ? `Collections updated (${changed} change${changed === 1 ? '' : 's'}).` : 'Collections are already up to date.';
}

export async function removeCollections(): Promise<string> {
	const cs = W.collectionStore;
	if (!cs || !steamCollectionsReady()) return 'Steam collections are not ready yet. Try again in a moment.';
	const ids = new Set(Object.values(myCollections(getBacklog()).ids));
	// turn the sync off first, or a change made meanwhile would make them again
	updateSettings({ ...getSettings(), collections: false });
	await syncing?.catch(() => {});
	const names = new Set(STATUSES.map((x) => COLLECTION_PREFIX + x.label));
	let n = 0;
	for (const c of [...userCollections()]) {
		if (!ids.has(String(c?.id)) && !names.has(String(c?.displayName ?? ''))) continue;
		if (typeof c.Delete === 'function') await inTime(c.Delete());
		else if (typeof cs.DeleteCollection === 'function') await inTime(cs.DeleteCollection(c.id));
		else continue;
		n++;
	}
	const left = { ...getSettings().collectionsBy };
	delete left[accountInUse()];
	updateSettings({ ...getSettings(), collections: false, collectionIds: {}, collectionApps: {}, collectionsBy: left });
	return n ? `Removed ${n} backlog collection${n === 1 ? '' : 's'}. Your games and statuses are untouched.` : 'No backlog collections found.';
}

function syncSoon() {
	if (!getSettings().collections || isLoadFailed()) return;
	clearTimeout(syncTimer);
	syncTimer = setTimeout(() => {
		// once Steam's collections are loaded, never before (see frontend/suite/ready.ts)
		whenSteamReady()
			.then((ok) => {
				if (ok) return syncCollections();
				diag('collections skipped: Steam collections never loaded');
				return undefined;
			})
			.catch((e) => diag(`collections failed: ${e}`));
	}, 2000);
}

// ---------------------------------------------------------------- start

function autoPlay() {
	try {
		W.SteamClient?.GameSessions?.RegisterForAppLifetimeNotifications?.((n: any) => {
			try {
				if (!n?.bRunning) return;
				const appid = Number(n.unAppID);
				if (!appid) return;
				const mode = getSettings().autoPlay;
				const cur = getBacklog()[String(appid)]?.s;
				if (mode === 'off' || cur === 'playing') return;
				// only real games: never tools like Proton, runtimes, SteamVR or servers
				const type = W.appStore?.GetAppOverviewByAppID?.(appid)?.app_type;
				if (mode === 'any' && !cur && type !== undefined && type !== 1) return;
				if ((mode === 'want' && cur === 'want') || (mode === 'any' && (!cur || cur === 'want'))) {
					setStatus(appid, 'playing', gameName(appid));
					diag(`app ${appid}: started, marked Playing`);
				}
			} catch {}
		});
	} catch (e) {
		diag(`game start hook unavailable: ${e}`);
	}
}

export async function startLibrary() {
	await load();
	diag('start');
	let lastCollections = getSettings().collections;
	let lastError = '';
	let lastBacklog = getBacklog();
	hadGames = Object.keys(lastBacklog).length > 0;
	subscribe(() => {
		const s = getSettings();
		if (!hadGames) hadGames = Object.keys(getBacklog()).length > 0;
		if (getBacklog() !== lastBacklog || (s.collections && !lastCollections)) syncSoon();
		lastBacklog = getBacklog();
		lastCollections = s.collections;
		// a status that was not saved must not look saved
		const err = isLoadFailed() ? '' : getSaveError();
		const doc = mainDocument();
		if (err && err !== lastError && doc?.body) notice(doc, err, { id: 'slb-toast', bad: true, ms: 12000 });
		lastError = err;
		// redraw right away instead of waiting for the next tick
		try {
			tick();
		} catch {}
	});
	autoPlay();
	setTimeout(syncSoon, 15000);
	// v1.1.6: the suite's shared heartbeat (same frame as the other cards, right after a page change,
	// nothing while Steam is minimised) instead of a timer of our own
	onPulse(() => {
		try {
			tick();
		} catch (e) {
			diag(`tick error: ${e}`);
		}
	});
}
