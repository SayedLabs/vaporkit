// "Your playtime" card on a game's page in the Steam Library.
// Read-only on Steam's UI: it adds one element and never hooks Steam's windows.
// Cheap: one check per second that only compares the page address, and a redraw when data changes.
import { effectiveLook, onSuiteLook } from '../../../frontend/suite/look';
import { playSectionClasses } from 'millennium';
import { pagePlayBar } from '../../../frontend/suite/gamestat';
import { CARD_ITEMS, getSettings, onSettings, Settings, shownItems } from '../shared/settings';
import { avgSession, gameIn } from '../shared/stats';
import { addDays, dur, esc, firstDay, longDate, money, startOfDay } from '../shared/util';
import { applyTheme } from '../shared/theme';
import { getHistory, loadHistory, onHistory, runningNow, totalPlayed } from './tracker';
import { costOf, costPerHour, loadPriceData, onPrices } from './prices';
import { handFor, handItems, onHand } from './manual';
import { openInsights } from './dashboard';
import { whenFree } from '../../../frontend/suite/held';
import { onPulse } from '../../../frontend/suite/pulse';
import { keepSidePlace, keyClicks, sideBefore, sideCardCss, sideColumn } from '../../../frontend/suite/sidecol';

const W = window as any;
const ID = 'pti-card';
const CSS = `
#${ID}{font-family:"Motiva Sans",Arial,sans-serif;color:var(--sph-text);box-sizing:border-box}
#${ID} *{box-sizing:border-box}
#${ID} .pc-i{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;min-width:0}
#${ID} .pc-v{font-weight:600;color:var(--sph-strong);line-height:1.15;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
#${ID} .pc-k{text-transform:uppercase;white-space:nowrap}
/* right column panel, like "Friends who play" */
#${ID}.pc-side{display:block;margin:0 0 18px}
#${ID}.pc-side .pc-body{container-type:inline-size}
#${ID}.pc-side .pc-grid{display:grid;grid-template-columns:repeat(var(--n,3),minmax(0,1fr));gap:8px}
@container (max-width:340px){#${ID}.pc-side .pc-grid.four{--n:2!important}}
#${ID}.pc-side .pc-foot{margin-top:10px;padding-top:9px;border-top:1px solid var(--sph-line);display:flex;justify-content:space-between;gap:8px;font-size:11.5px;color:var(--sph-faint)}
#${ID}.pc-side .pc-foot span:last-child{text-align:end}
#${ID}.pc-side .pc-live{color:var(--sph-good)}
#${ID}.pc-side .pc-hand{margin-top:6px;display:flex;justify-content:space-between;gap:8px;font-size:11.5px;color:var(--sph-faint)}
#${ID}.pc-side .pc-hand a{color:var(--sph-accent);cursor:pointer}
#${ID}.pc-side .pc-hand a:hover{text-decoration:underline}
/* in Steam's play bar: same look as "Last played" / "Play time" */
#${ID}.pc-bar{display:flex !important;flex-direction:row;align-items:center;gap:22px;margin:0;margin-inline-start:22px;flex:none;width:auto;height:auto;position:relative}
#${ID}.pc-bar .pc-i{flex-direction:column-reverse;align-items:flex-start;text-align:start;flex:none}
#${ID}.pc-bar .pc-k{font-size:11px;letter-spacing:.5px;color:var(--sph-muted);font-weight:500;margin-bottom:3px}
#${ID}.pc-bar .pc-v{font-size:13px;font-weight:500;color:var(--sph-text)}
#${ID}.pc-bar a.pc-i{cursor:pointer}
#${ID}.pc-bar a.pc-i:hover .pc-v{color:var(--sph-strong);text-decoration:underline}
${sideCardCss(`#${ID}.pc-side`, { title: 'pc-title', link: 'a', body: 'pc-body', tile: 'pc-i', value: 'pc-v', label: 'pc-k' })}`;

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

const visible = (e: Element | null | undefined): e is HTMLElement => !!e && (e as HTMLElement).getBoundingClientRect().width > 0;

function playBar(doc: Document): HTMLElement | null {
	const cls = (playSectionClasses as any)?.PlayBar;
	if (!cls) return null;
	// (not the compact copy Steam shows when you scroll down: before that it lies hidden behind the page)
	const page = pagePlayBar(doc);
	if (page) return page;
	let best: HTMLElement | null = null;
	let area = 0;
	doc.querySelectorAll(`.${cls}`).forEach((e) => {
		const r = e.getBoundingClientRect();
		if (r.width * r.height > area) {
			area = r.width * r.height;
			best = e as HTMLElement;
		}
	});
	return best;
}

type Spot = { parent: HTMLElement; before: Node | null; kind: 'bar' | 'side'; inset?: number };

function barSpot(doc: Document): Spot | undefined {
	const bar = playBar(doc);
	if (!bar) return undefined;
	const c = playSectionClasses as any;
	for (const key of ['GameStatsSection', 'DetailsSection']) {
		const el = c?.[key] ? (bar.querySelector(`.${c[key]}`) as HTMLElement | null) : null;
		if (visible(el) && el.parentElement) return { parent: el.parentElement, before: el.nextSibling, kind: 'bar' };
	}
	return undefined;
}

/** The right-hand column of the library page (Friends who play, Achievements, ...). */
function sideSpot(doc: Document, bottom: boolean): Spot | undefined {
	if (!playBar(doc)) return undefined; // page not drawn yet: searching now would only cost time
	const spot = sideColumn(doc, ID, true);
	if (!spot) return undefined;
	const { column, inset } = spot;
	return { parent: column, before: sideBefore(column, ID, bottom), kind: 'side', inset };
}

/** Is the card fully inside the play bar and not covering Steam's own buttons? */
function fitsInBar(doc: Document, card: HTMLElement): boolean {
	const r = card.getBoundingClientRect();
	const bar = playBar(doc)?.getBoundingClientRect();
	if (!bar || r.width < 20 || r.height < 8) return false;
	if (r.left < bar.left - 2 || r.right > bar.right - 2 || r.top < bar.top - 2 || r.bottom > bar.bottom + 2) return false;
	const hit = doc.elementFromPoint(r.left + Math.min(r.width - 2, 20), r.top + r.height / 2);
	const hitEnd = doc.elementFromPoint(r.right - 3, r.top + r.height / 2);
	return !!hit && card.contains(hit) && !!hitEnd && card.contains(hitEnd);
}

function render(appid: number, s: Settings, kind: Spot['kind']) {
	const h = getHistory();
	// Steam's total doesn't move during a session: totalPlayed adds what was recorded live since
	const total = totalPlayed(appid, s.tracking);
	const tracked = (sec: number | undefined) => (sec === undefined ? '…' : dur(sec)); // recorded numbers stay visible when tracking is off
	const live = runningNow().find((r) => r.appid === appid);
	const today = startOfDay(new Date());
	const fd = firstDay(s.weekStart);
	const weekFrom = addDays(today, -((today.getDay() - fd + 7) % 7));
	const tomorrow = addDays(today, 1);
	const val = (id: string): [string, string] | undefined => {
		const meta = CARD_ITEMS.find((c) => c.id === id)!;
		if (id === 'week') return [tracked(h && gameIn(h, appid, weekFrom, tomorrow, handItems())), meta.short];
		if (id === 'month') return [tracked(h && gameIn(h, appid, new Date(today.getFullYear(), today.getMonth(), 1), tomorrow, handItems())), meta.short];
		if (id === 'year') return [tracked(h && gameIn(h, appid, new Date(today.getFullYear(), 0, 1), tomorrow, handItems())), meta.short];
		// in the play bar Steam already shows the total right next to us
		if (id === 'total') return kind === 'bar' ? undefined : [dur(total, false), meta.short];
		if (id === 'avg') {
			const a = h ? avgSession(h, appid) : undefined;
			return [a ? dur(a) : '—', meta.short];
		}
		if (id === 'cph') {
			if (s.basis === 'off') return undefined;
			const c = costPerHour(appid, total, s);
			const cost = costOf(appid, s);
			// number on top, currency in the label, so it never gets cut off in a narrow tile
			if (c) return [c.v.toFixed(c.v >= 100 ? 0 : 2), `${c.cur} / hour`];
			return [cost?.src === 'free' ? 'Free' : '—', meta.short];
		}
		return undefined;
	};
	// same items as the settings count, also when the play bar had no room and it sits in the side column
	const items = shownItems(s)
		.map((i) => val(i.id))
		.filter(Boolean) as [string, string][];
	if (kind === 'bar') {
		const tag = s.card.link ? 'a' : 'div';
		return items.map(([v, k]) => `<${tag} class="pc-i"${s.card.link ? ' data-open title="Open Playtime Insights"' : ''}><span class="pc-v">${esc(v)}</span><span class="pc-k">${esc(k)}</span></${tag}>`).join('');
	}
	// balanced rows: 1-4 in one row, 5-6 as 3 + 2/3
	const perRow = items.length <= 4 ? items.length : 3;
	const tiles = items.map(([v, k]) => `<div class="pc-i"><span class="pc-v">${esc(v)}</span><span class="pc-k">${esc(k)}</span></div>`).join('');
	const cost = costOf(appid, s);
	const costTxt = esc(
		!cost || s.basis === 'off' ? '' : cost.src === 'free' ? 'Free to play' : `${cost.src === 'manual' ? 'Your price' : cost.src === 'history' ? 'Paid' : 'Store price'} ${money(cost.v, cost.cur)}${cost.approx ? ' (approx.)' : ''}`,
	);
	const left = live ? `<span class="pc-live">● Playing now · ${dur(live.sec)}</span>` : `<span>${costTxt}</span>`;
	const right = live ? `<span>${costTxt}</span>` : `<span>${!s.tracking ? 'Tracking is off' : h ? `Tracked since ${longDate(new Date(h.since))}` : ''}</span>`;
	// time added by hand: its own line, so it's clear the total isn't only Steam's number
	const hand = handFor(appid);
	const handLine = s.card.link
		? `<div class="pc-hand"><span>${hand ? `${hand < 0 ? '−' : '+'}${dur(Math.abs(hand))} added by hand` : ''}</span><a data-add role="button" tabindex="0" title="Add time played on another PC or before tracking">${hand ? 'Add time' : 'Add time by hand'}</a></div>`
		: hand
			? `<div class="pc-hand"><span>${hand < 0 ? '−' : '+'}${dur(Math.abs(hand))} added by hand</span></div>`
			: '';
	return (
		`<div class="pc-title"><span>Your playtime</span>${s.card.link ? '<a data-open role="button" tabindex="0">Insights</a>' : ''}</div>` +
		`<div class="pc-body"><div class="pc-grid${items.length === 4 ? ' four' : ''}" style="--n:${perRow}">${tiles}</div><div class="pc-foot">${left}${right}</div>${handLine}</div>`
	);
}

let settings: Settings | undefined;
let lastKey = '';
let missSince = 0;
let missKey = '';
let gaveUp = '';
let lastApp = 0;
let timer: any;

function cleanup(doc?: Document) {
	doc?.getElementById(ID)?.remove();
	lastKey = '';
}

function css(doc: Document) {
	if (doc.getElementById(`${ID}-css`)) return;
	const st = doc.createElement('style');
	st.id = `${ID}-css`;
	st.textContent = CSS;
	doc.head.appendChild(st);
}

function update(force = false) {
	const s = settings;
	const doc = mainDocument();
	if (!s || !doc) return;
	const appid = currentAppId();
	if ((appid ?? 0) !== lastApp) {
		// a new page visit: search again
		lastApp = appid ?? 0;
		gaveUp = '';
		missKey = '';
	}
	if (!appid || s.card.placement === 'off' || !shownItems(s).length) return cleanup(doc);
	const card = doc.getElementById(ID);
	const key = `${appid}:${s.card.placement}`;
	if (card?.isConnected && lastKey === key && !force) {
		if (card.classList.contains('pc-side')) keepSidePlace(card, s.card.placement === 'sideBottom');
		return;
	}
	if (card?.isConnected && lastKey === key && force) {
		// (the numbers move once a minute while a game runs: a press on "Insights" must not lose its click to that)
		whenFree(card, () => settings && (card.innerHTML = render(appid, settings, card.classList.contains('pc-bar') ? 'bar' : 'side')));
		return;
	}
	if (gaveUp === key) return;
	if (missKey && missKey !== key) missKey = '';
	const spot = s.card.placement === 'playbar' ? barSpot(doc) : sideSpot(doc, s.card.placement === 'sideBottom');
	if (!spot) {
		// the page is still loading; try again on the next check (give up quietly after 8 s)
		if (missKey !== key) {
			missKey = key;
			missSince = Date.now();
		}
		if (Date.now() - missSince > 8000) gaveUp = key;
		card?.remove();
		return;
	}
	gaveUp = '';
	missKey = '';
	card?.remove();
	css(doc);
	const el = doc.createElement('div');
	el.id = ID;
	el.className = `pc-${spot.kind}`;
	applyTheme(doc, effectiveLook(s.theme), el, 'card');
	if (spot.kind === 'side' && spot.inset) el.style.margin = `0 ${spot.inset}px 18px`;
	el.innerHTML = render(appid, s, spot.kind);
	keyClicks(el);
	el.addEventListener('click', (e) => {
		if ((e.target as HTMLElement).closest('[data-add]')) openInsights(undefined, appid).catch(() => {});
		else if ((e.target as HTMLElement).closest('[data-open]')) openInsights().catch(() => {});
	});
	spot.parent.insertBefore(el, spot.before && spot.before.parentNode === spot.parent ? spot.before : null);
	if (spot.kind === 'bar' && !fitsInBar(doc, el)) {
		// not enough room in the play bar (narrow window): use the right column instead
		el.remove();
		const side = sideSpot(doc, false);
		if (side) {
			el.className = 'pc-side';
			if (side.inset) el.style.margin = `0 ${side.inset}px 18px`;
			el.innerHTML = render(appid, s, 'side');
			side.parent.insertBefore(el, side.before && side.before.parentNode === side.parent ? side.before : null);
		} else gaveUp = key; // no room anywhere on this page: don't try again every second
	}
	lastKey = key;
}

export async function startLibraryCard() {
	settings = await getSettings();
	await Promise.all([loadHistory(), loadPriceData()]);
	const doc0 = mainDocument();
	if (doc0) applyTheme(doc0, effectiveLook(settings.theme));
	onSettings((n) => {
		settings = n;
		const doc = mainDocument();
		if (doc) {
			applyTheme(doc, effectiveLook(n.theme));
			cleanup(doc);
		}
		update();
	});
	onSuiteLook(() => {
		const doc = mainDocument();
		if (doc && settings) applyTheme(doc, effectiveLook(settings.theme));
	});
	onHistory(() => update(true));
	onPrices(() => update(true));
	onHand(() => update(true));
	timer?.();
	timer = onPulse(() => {
		try {
			update();
		} catch {}
	});
}
