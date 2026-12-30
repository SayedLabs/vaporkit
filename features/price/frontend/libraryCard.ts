// Ratings + HowLongToBeat (+ your own score) on a game's page in the Steam Library.
// Three kinds of spots: inside Steam's own info bar, in the right column, or on the header image.
// Read-only on Steam's UI: it only adds one element and never hooks Steam's windows.
import { heroContainer, heroEdge, putOnHero, underNames } from '../../../frontend/suite/hero';
import { keepSidePlace, keyClicks, sideBefore, sideCardCss, sideColumn } from '../../../frontend/suite/sidecol';
import { playSectionClasses } from 'millennium';
import { pagePlayBar } from '../../../frontend/suite/gamestat';
import { asObject, loadRatings, loadSettings, RatingsData } from '../shared/ratings/sources';
import { LibPlacement, LibSettings } from '../shared/ratings/settings';
import { diag } from '../shared/diag';
import { whenFree } from '../../../frontend/suite/held';
import { onPulse, pulseNow } from '../../../frontend/suite/pulse';
import { onBackOnline } from '../../../frontend/suite/online';
import { be } from '../shared/net';
import { loadSettings as loadMainSettings } from '../shared/sources';
import { applyTheme, DEFAULT_THEME, Theme } from '../shared/theme';

const W = window as any;
const ID = 'sph-lib-card';
const CSS = `
#${ID}{font-family:"Motiva Sans",Arial,sans-serif;color:var(--sph-text);box-sizing:border-box}
#${ID} *{box-sizing:border-box}
#${ID} .lc-i{display:flex;flex-direction:column;align-items:center;justify-content:center;text-decoration:none;color:inherit;cursor:default}
#${ID} a.lc-i,#${ID} .lc-me{cursor:pointer}
#${ID} .lc-v{font-weight:bold;color:var(--sph-strong);line-height:1.1;white-space:nowrap}
#${ID} .lc-k{text-transform:uppercase;white-space:nowrap}
#${ID} .lc-dot{display:inline-block;width:7px;height:7px;border-radius:50%;margin-inline-end:5px;vertical-align:middle}

/* on the header image */
#${ID}.lc-hero{position:absolute;z-index:100;display:flex;align-items:stretch;background:var(--sph-float);backdrop-filter:blur(6px);border:1px solid var(--sph-line);border-radius:max(var(--sph-radius),2px);box-shadow:0 6px 18px #0008;overflow:hidden}
#${ID}.lc-hero .lc-i{padding:7px 12px;min-width:58px;border-inline-end:1px solid var(--sph-line)}
#${ID}.lc-hero .lc-i:last-child{border-inline-end:0}
#${ID}.lc-hero a.lc-i:hover,#${ID}.lc-hero .lc-me:hover{background:var(--sph-hover)}
#${ID}.lc-hero .lc-v{font-size:17px}
#${ID}.lc-hero .lc-k{font-size:10px;letter-spacing:.6px;color:var(--sph-muted);margin-top:3px}
#${ID}.lc-hero .lc-sep{width:1px;background:var(--sph-hover);margin:6px 0}

/* inside Steam's info bar: same look as "Last played" / "Play time" (label on top, value below) */
#${ID}.lc-bar{display:flex !important;flex-direction:row;align-items:center;gap:22px;margin:0;margin-inline-start:22px;flex:none;width:auto;height:auto;position:relative;visibility:visible;opacity:1}
#${ID}.lc-bar .lc-i{flex-direction:column-reverse;align-items:flex-start;flex:none}
#${ID}.lc-bar .lc-k{font-size:11px;letter-spacing:.5px;color:var(--sph-muted);font-weight:500;margin-bottom:3px}
#${ID}.lc-bar .lc-v{font-size:13px;font-weight:500;color:var(--sph-text)}
#${ID}.lc-bar a.lc-i:hover .lc-v,#${ID}.lc-bar .lc-me:hover .lc-v{color:var(--sph-strong);text-decoration:underline}
#${ID}.lc-bar .lc-sep{width:1px;align-self:stretch;background:var(--sph-line);margin:4px -6px}

/* panel in the right column, like "Friends who play" */
#${ID}.lc-side{display:block;margin:0 0 18px}
#${ID}.lc-none{display:none !important}
#${ID}.lc-side .lc-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(78px,1fr));gap:8px}
#${ID}.lc-side a.lc-i:hover,#${ID}.lc-side .lc-me:hover{background:var(--sph-hover)}
#${ID}.lc-side .lc-sep{display:none}
#${ID}.lc-side .lc-times{margin-top:12px;padding-top:10px;border-top:1px solid var(--sph-hover)}
#${ID}.lc-side .lc-th{display:flex;justify-content:space-between;font-size:10px;letter-spacing:1px;text-transform:uppercase;color:var(--sph-muted);margin-bottom:8px}
#${ID}.lc-side .lc-th a{color:var(--sph-accent);cursor:pointer;text-transform:none;letter-spacing:0;font-size:11px}
#${ID}.lc-side .lc-row{display:grid;grid-template-columns:100px 1fr auto;gap:8px;align-items:center;margin-bottom:7px;font-size:12px}
#${ID}.lc-side .lc-row i{display:block;height:8px;border-radius:4px}
#${ID}.lc-side .lc-row div{height:8px;border-radius:4px;background:var(--sph-fill);overflow:hidden}
#${ID}.lc-side .lc-row b{color:var(--sph-strong);min-width:40px;text-align:end}

${sideCardCss(`#${ID}.lc-side`, { title: 'lc-title', body: 'lc-body', tile: 'lc-i', value: 'lc-v', label: 'lc-k' })}
#${ID}-pick{position:fixed;z-index:10000;display:flex;gap:3px;background:var(--sph-float);border:1px solid var(--sph-line);border-radius:max(var(--sph-radius),2px);padding:6px;font-family:"Motiva Sans",Arial,sans-serif;box-shadow:0 6px 18px #000a}
#${ID}-pick button{width:26px;height:26px;border:0;border-radius:3px;background:var(--sph-line);color:var(--sph-strong);cursor:pointer;font-size:12px}
#${ID}-pick button:hover,#${ID}-pick button.on{background:var(--sph-accent);color:var(--sph-accent-ink)}
#${ID}-pick button.clr{width:auto;padding:0 8px;background:transparent;color:var(--sph-muted)}
`;

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const tone = (n: number, s: LibSettings) => (!s.colors ? 'var(--sph-neutral)' : n >= 75 ? 'var(--sph-good)' : n >= 50 ? 'var(--sph-mid)' : 'var(--sph-bad)');
const time = (min: number | undefined, exact: boolean) => {
	if (!min) return '';
	if (!exact) return `${Math.max(1, Math.round(min / 60))}h`;
	const h = Math.floor(min / 60);
	const m = Math.round(min % 60);
	return h ? `${h}h${m ? ` ${m}m` : ''}` : `${m}m`;
};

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

/** Steam's play bar (Install/Play button, Last played, Play time...). */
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

type Spot = { parent: HTMLElement; before: Node | null; kind: 'bar' | 'side' | 'hero'; how: string; inset?: number };

/** Candidate spots in the play bar, best first. Each is checked for real visibility after inserting. */
function barSpots(doc: Document): Spot[] {
	const bar = playBar(doc);
	if (!bar) return [];
	const out: Spot[] = [];
	const c = playSectionClasses as any;
	for (const key of ['GameStatsSection', 'DetailsSection']) {
		const el = c?.[key] ? (bar.querySelector(`.${c[key]}`) as HTMLElement | null) : null;
		if (!visible(el)) continue;
		out.push({ parent: el, before: null, kind: 'bar', how: `in ${key}` });
		if (el.parentElement) out.push({ parent: el.parentElement, before: el.nextSibling, kind: 'bar', how: `after ${key}` });
	}
	// The stats are the bar's children between the big button (first) and the icons (last).
	let row: HTMLElement = bar;
	while (row.children.length === 1 && row.firstElementChild) row = row.firstElementChild as HTMLElement;
	const kids = Array.from(row.children).filter((k) => k.id !== ID && visible(k)) as HTMLElement[];
	if (kids.length >= 2) {
		const last = kids[kids.length - 1];
		const atRight = row.getBoundingClientRect().right - last.getBoundingClientRect().right < 40 && last.getBoundingClientRect().width < 260 && kids.length > 2;
		out.push({ parent: row, before: atRight ? last : null, kind: 'bar', how: `row children(${kids.length})${atRight ? ' before icons' : ''}` });
	}
	return out;
}

/** The bar is too short for the card: it is cut off, on a second line, or it pushes Steam's own buttons out. */
function noRoom(doc: Document, card: HTMLElement): string | undefined {
	const row = card.parentElement;
	if (!row) return undefined;
	const bar = playBar(doc);
	const over = () => {
		let n = 0;
		// anything on a second line (the card, or a stat it pushed down) is cut off
		const rs = (Array.from(row.children) as HTMLElement[]).filter(visible).map((k) => k.getBoundingClientRect());
		const line = Math.min(...rs.map((r) => r.bottom));
		n += rs.filter((r) => r.top >= line).length * 100;
		for (let e: HTMLElement | null = row; e; e = e === bar ? null : e.parentElement) n += Math.max(0, e.scrollWidth - e.clientWidth);
		// next to Steam's stats instead of in them: those must not get squeezed either
		for (const e of Array.from(row.children)) if (e !== card) n += Math.max(0, e.scrollWidth - e.clientWidth);
		return n;
	};
	// (compared with the bar without the card: Steam's own parts can stick out a little too)
	const withCard = over();
	if (withCard <= 2) return undefined;
	const old = card.style.getPropertyValue('display');
	card.style.setProperty('display', 'none', 'important');
	const without = over();
	if (old) card.style.setProperty('display', old);
	else card.style.removeProperty('display');
	return withCard > without + 2 ? `too long by ${withCard - without}` : undefined;
}

/** Is the card really on screen (not zero-size, clipped away or covered)? */
function shownInBar(doc: Document, card: HTMLElement): string | undefined {
	const r = card.getBoundingClientRect();
	if (r.width < 30 || r.height < 8) return `size ${Math.round(r.width)}x${Math.round(r.height)}`;
	const bar = playBar(doc)?.getBoundingClientRect();
	if (bar && (r.left < bar.left - 2 || r.right > bar.right + 2 || r.top < bar.top - 2 || r.bottom > bar.bottom + 2))
		return `outside bar: card ${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)} bar ${Math.round(bar.left)},${Math.round(bar.top)} ${Math.round(bar.width)}x${Math.round(bar.height)}`;
	const first = card.firstElementChild?.getBoundingClientRect() ?? r;
	const end = card.lastElementChild?.getBoundingClientRect() ?? r;
	for (const e of [first, end]) {
		const hit = doc.elementFromPoint(e.left + e.width / 2, e.top + e.height / 2);
		if (hit && !card.contains(hit)) return `covered by ${hit.tagName}.${String((hit as HTMLElement).className).slice(0, 40)}`;
	}
	return noRoom(doc, card);
}

/** The right-hand column of the library page (Friends who play, Achievements, ...). */
function sideSpot(doc: Document, bottom: boolean): Spot | undefined {
	if (!playBar(doc)) return undefined;
	const spot = sideColumn(doc, ID, true);
	if (!spot) return undefined;
	return { parent: spot.column, before: sideBefore(spot.column, ID, bottom), kind: 'side', how: `side, inset ${spot.inset}`, inset: spot.inset };
}

/** Where the card goes when its own place can't be used: the right column covers nothing, the header picture is the last resort. */
function elsewhere(doc: Document, appid: number, placement: LibPlacement): Spot | undefined {
	const side = sideSpot(doc, placement === 'sideBottom');
	if (side) return { ...side, how: 'fallback' };
	const hero = heroContainer(doc, appid);
	return hero ? { parent: hero, before: null, kind: 'hero', how: 'fallback' } : undefined;
}

/** Keep the card in its corner of what you see of the picture, clear of Steam's collection names and of the Artwork button. */
function seatOnHero(doc: Document, hero: HTMLElement, card: HTMLElement) {
	const place = card.dataset.place || 'topRight'; // (as a stand-in for another place: top right)
	const box = card.parentElement!.getBoundingClientRect();
	const pic = hero.getBoundingClientRect();
	const top = place.startsWith('top');
	const right = place.endsWith('Right');
	const host = card.parentElement!;
	let y = 16 + heroEdge(doc, hero, host, top ? 'top' : 'bottom');
	if (top && right) {
		const names = underNames(doc, hero);
		if (names) y = names - box.top + 10;
	}
	if (!top && right) {
		const btn = doc.getElementById('sga-hero-btn')?.getBoundingClientRect();
		if (btn?.height && btn.top > pic.top && btn.top < pic.bottom) y = box.bottom - btn.top + 8;
	}
	const x = 16 + heroEdge(doc, hero, host, right ? 'right' : 'left');
	card.style.top = top ? `${Math.round(y)}px` : 'auto';
	card.style.bottom = top ? 'auto' : `${Math.round(y)}px`;
	card.style.right = right ? `${Math.round(x)}px` : 'auto';
	card.style.left = right ? 'auto' : `${Math.round(x)}px`;
}

/** The play bar, the collection names and the Artwork button can come a moment later than the picture. */
function reseat(doc: Document, appid: number, card: HTMLElement) {
	if (!card.classList.contains('lc-hero') || Date.now() - Number(card.dataset.born) > 15000) return;
	const hero = heroContainer(doc, appid);
	if (hero) seatOnHero(doc, hero, card);
}

let looks = 0;
function findSpots(doc: Document, appid: number, placement: LibPlacement): Spot[] {
	if (placement === 'playbar') return barSpots(doc);
	if (placement === 'sideTop' || placement === 'sideBottom') {
		const s = sideSpot(doc, placement === 'sideBottom');
		return s ? [s] : [];
	}
	const hero = heroContainer(doc, appid);
	return hero ? [{ parent: hero, before: null, kind: 'hero', how: 'hero' }] : [];
}

async function loadMine(appid: number) {
	const all = asObject<Record<string, number>>(await be.dataRead('my_ratings').catch(() => '')) ?? {};
	return Number(all?.[appid]) || undefined;
}
/** Throws (and writes nothing) when the saved scores can't be read, or when the write didn't happen. */
async function saveMine(appid: number, v: number | undefined) {
	const r = await be.dataRead('my_ratings');
	const all = r === '' || r == null ? {} : r === 'ERR' ? undefined : asObject<Record<string, number>>(r);
	if (!all || typeof all !== 'object' || Array.isArray(all)) throw new Error('saved scores unreadable');
	if (v) all[appid] = v;
	else delete all[appid];
	const ok = await be.dataWrite('my_ratings', JSON.stringify(all)).catch(() => false);
	if (ok !== true) throw new Error("couldn't save the score");
}

function render(d: RatingsData | undefined, mine: number | undefined, s: LibSettings, kind: Spot['kind'], done = false, shortcut = false) {
	const on = new Set(s.items.filter((i) => i.on).map((i) => i.id));
	const scores: string[] = [];
	const item = (v: string, k: string, color?: string, url?: string, cls = '') => {
		const inner = `<span class="lc-v">${color ? `<span class="lc-dot" style="background:${color}"></span>` : ''}${esc(v)}</span><span class="lc-k">${esc(k)}</span>`;
		return url && s.links ? `<a class="lc-i ${cls}" role="button" tabindex="0" data-url="${esc(url)}">${inner}</a>` : `<div class="lc-i ${cls}"${cls === 'lc-me' ? ' role="button" tabindex="0"' : ''}>${inner}</div>`;
	};
	// `done` = the load has ended (found or not): only then is an empty answer final
	const loading = !done && !(d && (d.metacritic || d.metauser || d.opencritic || d.steam || d.hltb));
	for (const it of s.items) {
		if (!it.on) continue;
		if (it.id === 'mine') {
			scores.push(item(mine ? `${mine}/10` : '+', mine ? 'Your score' : 'Rate it', mine ? tone(mine * 10, s) : undefined, undefined, 'lc-me'));
			continue;
		}
		const sc = d ? (d as any)[it.id] : undefined;
		if (!sc || it.id.startsWith('hltb')) continue;
		if (it.id === 'metacritic') scores.push(item(String(sc.score), 'Metacritic', tone(sc.score, s), sc.url));
		if (it.id === 'metauser') scores.push(item((sc.score / 10).toFixed(1), 'MC users', tone(sc.score, s), sc.url));
		if (it.id === 'opencritic') scores.push(item(String(sc.score), 'OpenCritic', tone(sc.score, s), sc.url));
		if (it.id === 'steam') scores.push(item(`${sc.score}%`, 'Steam', tone(sc.score, s), sc.url));
	}
	/** scores from a site (your own is not one) */
	const found = scores.length > (s.items.some((i) => i.on && i.id === 'mine') ? 1 : 0);
	if (loading) scores.push(item('…', 'Loading'));
	const h = d?.hltb;
	const hl: [string, number | undefined, string, string][] = [
		['hltbStory', h?.story, 'Main story', 'var(--sph-time1)'],
		['hltbExtras', h?.extras, 'Main + extras', 'var(--sph-time2)'],
		['hltbComplete', h?.complete, 'Completionist', 'var(--sph-time3)'],
	];
	const times = s.items.map((it) => hl.find((x) => x[0] === it.id && it.on && x[1])).filter(Boolean) as typeof hl;
	const hurl = h?.url ?? 'https://howlongtobeat.com/';
	void on;
	if (kind === 'side') {
		const max = Math.max(1, ...times.map((t) => t[1]!));
		return (
			`<div class="lc-title">Ratings &amp; playtime</div><div class="lc-body">` +
			(scores.length ? `<div class="lc-grid">${scores.join('')}</div>` : '') +
			(times.length
				? `<div class="lc-times"${scores.length ? '' : ' style="margin-top:0;padding-top:0;border-top:0"'}><div class="lc-th"><span>How long to beat</span>${s.links ? `<a role="button" tabindex="0" data-url="${esc(hurl)}">HowLongToBeat ↗</a>` : ''}</div>` +
					times.map((t) => `<div class="lc-row"><span>${esc(t[2])}</span><div><i style="width:${Math.max(4, (t[1]! / max) * 100).toFixed(1)}%;background:${t[3]}"></i></div><b>${esc(time(t[1], s.exactTimes))}</b></div>`).join('') +
					`</div>`
				: '') +
			(!found && !times.length && !loading ? `<div style="color:var(--sph-muted);font-size:12px;text-align:center${scores.length ? ';margin-top:10px' : ''}">${shortcut ? 'There are no ratings for non-Steam games.' : d && (d.errors?.length ?? 0) < 3 ? 'No ratings found for this game.' : "Couldn't load the ratings right now."}</div>` : '') +
			`</div>`
		);
	}
	const parts = [...scores];
	if (times.length) {
		if (parts.length) parts.push('<div class="lc-sep"></div>');
		for (const t of times) parts.push(item(time(t[1], s.exactTimes), t[2], undefined, hurl));
	}
	return parts.join('');
}

let theme: Theme = DEFAULT_THEME;
/** height of the last finished card in the right column */
let sideHeight = 0;
let current = 0;
/** a source didn't answer for the card that is shown */
let cardFailed = false;
let busy = false;
/** which update() holds `busy` (so a finished older one can't release a newer one's hold) */
let busyBy = 0;
let lastMiss = '';
let missSince = 0;
/** the play bar had no room for this `appid:placement` since then (the page is still moving when it opens) */
let barKey = '';
let barSince = 0;
/** `appid:placement:width:settings` where the finished card turned out too long for the bar */
let barFull = '';
/** no usable spot was found for this `appid:placement`: don't search the page again before `giveUpUntil` */
let giveUpKey = '';
let giveUpUntil = 0;
/** closes the open score picker and takes its listeners off the document */
let closePick: (() => void) | undefined;

function resetMiss() {
	lastMiss = '';
	barKey = '';
	giveUpKey = '';
	giveUpUntil = 0;
}

function cleanup(doc: Document) {
	closePick?.();
	doc.getElementById(ID)?.remove();
	doc.getElementById(`${ID}-pick`)?.remove();
}

/** Too long for the bar with everything in it: take it out, the next pulse puts it in the right column. */
function leaveBarIfFull(doc: Document, card: HTMLElement, key: string) {
	const why = noRoom(doc, card);
	if (!why) return;
	diag('library', `app ${card.dataset.app}: no room in the play bar (${why})`);
	barFull = `${key}:${card.dataset.vw}:${card.dataset.cfg}`;
	cleanup(doc);
	pulseNow();
}

async function update(s: LibSettings, cacheHours = 24) {
	const doc = mainDocument();
	if (!doc) return;
	const appid = currentAppId();
	let existing = doc.getElementById(ID);
	if (!appid) {
		resetMiss();
		return cleanup(doc);
	}
	const key = `${appid}:${s.placement}`;
	// what the card's content depends on: a card drawn with other settings is rebuilt (ratings come from memory)
	const cfg = JSON.stringify([s.items, s.colors, s.exactTimes, s.links]);
	if (existing && Number(existing.dataset.app) !== appid) {
		// another game's card (its load may still be running)
		resetMiss();
		cleanup(doc);
		existing = null;
	} else if (existing && existing.dataset.cfg !== cfg) {
		cleanup(doc);
		existing = null;
	} else if (existing && s.placement === 'playbar' && existing.dataset.vw !== String(doc.documentElement.clientWidth)) {
		// the window got wider or narrower: what fits in the play bar is different now. The page is there already, so the
		// next best place is used at once when the bar has no room
		resetMiss();
		barKey = key;
		cleanup(doc);
		existing = null;
	}
	if (existing && existing.isConnected && Number(existing.dataset.app) === appid && existing.dataset.place === s.placement) {
		if (existing.classList.contains('lc-side')) keepSidePlace(existing, s.placement === 'sideBottom');
		reseat(doc, appid, existing);
		// other stats join the bar a moment later (players, size on disk): is there still room?
		if (s.placement === 'playbar' && Date.now() - Number(existing.dataset.born) < 15000) leaveBarIfFull(doc, existing, key);
		return;
	}
	if (existing && existing.isConnected && Number(existing.dataset.app) === appid && existing.dataset.fallback === s.placement) {
		if (!existing.classList.contains('lc-hero')) return void keepSidePlace(existing, s.placement === 'sideBottom');
		reseat(doc, appid, existing);
		// it covers part of the header picture there: the right column can still be drawn a little later (looking for it
		// reads the whole page, so not every time)
		if (Date.now() - Number(existing.dataset.born) > 30000 || ++looks % 5 || !sideSpot(doc, false)) return;
		cleanup(doc);
		existing = null;
	}
	if (busy) return;
	if (giveUpKey === key && Date.now() < giveUpUntil) return;
	const full = barFull === `${key}:${doc.documentElement.clientWidth}:${cfg}`;
	const spots = full ? [elsewhere(doc, appid, s.placement)].filter((x): x is Spot => !!x) : findSpots(doc, appid, s.placement);
	if (!spots.length) {
		if (lastMiss !== key) {
			lastMiss = key;
			missSince = Date.now();
		}
		// give the page a few seconds to render, then use the right column, or the header picture
		if (Date.now() - missSince < 5000) return;
		const other = elsewhere(doc, appid, s.placement);
		if (!other) {
			// nowhere to put it: look again later instead of searching the whole page on every pulse
			giveUpKey = key;
			giveUpUntil = Date.now() + 15000;
			return;
		}
		if (existing && Number(existing.dataset.app) === appid && existing.dataset.fallback === s.placement && existing.isConnected) return;
		diag('library', `app ${appid}: no spot for ${s.placement}, using ${other.kind}`);
		spots.push(other);
	} else {
		lastMiss = ''; // the spot is there: a later miss gets its full grace period again
		if (s.placement === 'playbar' && !full) {
			if (barKey !== key) {
				barKey = key;
				barSince = Date.now();
			}
			// the page still moves while it opens: only the bar is tried in the first seconds
			const other = Date.now() - barSince > 4000 ? elsewhere(doc, appid, s.placement) : undefined;
			if (other) spots.push(other);
		}
	}
	busy = true;
	const hold = ++busyBy;
	current = appid;
	try {
		cleanup(doc);
		if (!doc.getElementById(`${ID}-css`)) {
			const st = doc.createElement('style');
			st.id = `${ID}-css`;
			st.textContent = CSS;
			doc.head.appendChild(st);
		}
		const card = doc.createElement('div');
		card.id = ID;
		card.dataset.app = String(appid);
		card.dataset.cfg = cfg;
		card.dataset.born = String(Date.now());
		card.dataset.vw = String(doc.documentElement.clientWidth);
		applyTheme(doc, theme, card, 'library');
		let spot = spots[0];
		let gone = false;
		for (const sp of spots) {
			spot = sp;
			const fb = sp.how === 'fallback';
			card.dataset.place = fb ? '' : s.placement;
			if (fb) card.dataset.fallback = s.placement;
			else delete card.dataset.fallback;
			card.className = `sph-ui lc-${sp.kind}`;
			card.removeAttribute('style');
			if (sp.kind === 'hero') {
				card.innerHTML = render(undefined, undefined, s, sp.kind);
				putOnHero(doc, sp.parent, card, () => seatOnHero(doc, sp.parent, card));
			}
			if (sp.kind === 'side' && sp.inset) card.style.margin = `0 ${sp.inset}px 18px`;
			// as tall as the last one, so the cards below it don't move when the ratings arrive
			if (sp.kind === 'side' && sideHeight) card.style.minHeight = `${sideHeight}px`;
			if (sp.kind !== 'hero') card.innerHTML = render(undefined, undefined, s, sp.kind);
			if (sp.kind !== 'hero') sp.parent.insertBefore(card, sp.before && sp.before.parentNode === sp.parent ? sp.before : null);
			const why = sp.kind === 'bar' ? shownInBar(doc, card) : undefined;
			const r = card.getBoundingClientRect();
			diag('library', `app ${appid}: ${s.placement} -> ${sp.kind} via ${sp.how} in ${sp.parent.tagName}.${String(sp.parent.className).slice(0, 40)} rect ${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)} parent display=${getComputedStyle(sp.parent).display} ${why ? `NOT VISIBLE (${why})` : 'ok'}`);
			if (!why) {
				gone = !card.isConnected;
				break;
			}
			card.remove();
		}
		if (!card.isConnected) {
			// Steam drew the page again meanwhile: the new spot is there on the next pulse
			if (gone || spots.some((sp) => !sp.parent.isConnected)) return;
			// the bar gets a few more seconds
			if (!full && barKey === key && Date.now() - barSince <= 4000) return void setTimeout(pulseNow, 1000);
			// every spot failed: don't repeat the whole insert on each pulse
			giveUpKey = key;
			giveUpUntil = Date.now() + 15000;
			return;
		}
		// the card is in place: the next pulse may handle another game while this one's ratings load
		busy = false;
		const kind = spot.kind;
		let mine: number | undefined;
		/** you gave a score before the saved one was read */
		let scored = false;
		let data: RatingsData | undefined;
		let done = false;
		// a non-Steam shortcut has no store page: nothing to ask the sources for (your own score still works)
		const shortcut = appid > 0x7fffffff;
		const draw = () => whenFree(card, redraw);
		const redraw = () => {
			if (!card.isConnected) return;
			const html = render(data, mine, s, kind, done, shortcut);
			card.innerHTML = html;
			// nothing to show (no scores found and "Your score" off): no empty frame on the page
			card.classList.toggle('lc-none', !html);
			if (done && kind === 'side') {
				card.style.minHeight = '';
				if (html) sideHeight = Math.round(card.getBoundingClientRect().height);
			}
			if (kind === 'bar' && html) leaveBarIfFull(doc, card, key);
		};
		keyClicks(card);
		card.addEventListener('click', (e) => {
			const t = e.target as HTMLElement;
			const a = t.closest('[data-url]') as HTMLElement | null;
			if (a) {
				if (!/^https:\/\//i.test(a.dataset.url || '')) return; // web links only, never another protocol
				W.SteamClient?.URL?.ExecuteSteamURL?.(`steam://openurl_external/${a.dataset.url}`);
				return;
			}
			const me = t.closest('.lc-me') as HTMLElement | null;
			if (!me) return;
			const open = doc.getElementById(`${ID}-pick`);
			if (open) {
				closePick?.();
				return open.remove();
			}
			const pick = doc.createElement('div');
			pick.id = `${ID}-pick`;
			pick.classList.add('sph-ui');
			pick.dataset.sphWin = 'library';
			pick.innerHTML =
				Array.from({ length: 10 }, (_, i) => `<button data-v="${i + 1}" class="${mine === i + 1 ? 'on' : ''}">${i + 1}</button>`).join('') +
				(mine ? '<button class="clr" data-v="0">Clear</button>' : '');
			const r = me.getBoundingClientRect();
			const vw = doc.documentElement.clientWidth;
			pick.style.top = `${r.bottom + 6}px`;
			pick.style.left = `${Math.max(8, Math.min(r.left, vw - 360))}px`;
			doc.body.appendChild(pick);
			if (!(e as MouseEvent).detail) pick.querySelector('button')?.focus(); // opened with the keyboard
			// a click elsewhere, Esc or scrolling closes it (a click on "Your score" itself is handled above)
			const onDown = (ev: Event) => {
				const n = ev.target as Element | null;
				if (n && (pick.contains(n) || (card.contains(n) && n.closest?.('.lc-me')))) return;
				close();
			};
			const onKey = (ev: KeyboardEvent) => ev.key === 'Escape' && close();
			const close = () => {
				pick.remove();
				doc.removeEventListener('mousedown', onDown, true);
				doc.removeEventListener('keydown', onKey, true);
				doc.removeEventListener('scroll', close, true);
				if (closePick === close) closePick = undefined;
			};
			closePick?.();
			closePick = close;
			doc.addEventListener('mousedown', onDown, true);
			doc.addEventListener('keydown', onKey, true);
			doc.addEventListener('scroll', close, true);
			pick.addEventListener('click', async (ev) => {
				const v = (ev.target as HTMLElement).closest('button')?.dataset.v;
				if (v === undefined) return;
				const next = Number(v) || undefined;
				close();
				try {
					await saveMine(appid, next);
					mine = next;
					scored = true;
				} catch (err) {
					diag('library', `score not saved: ${err}`);
				}
				draw();
			});
		});
		void loadMine(appid).then((v) => {
			if (scored || v === undefined) return;
			mine = v;
			draw();
		});
		// load in the background so the pulse isn't held up while slow sources answer (late answers are checked)
		void (async () => {
			try {
				if (!shortcut)
					data = await loadRatings(appid, cacheHours, false, (part) => {
						data = part;
						if (current === appid) draw();
					});
			} catch (e) {
				diag('library', `ratings load failed: ${e}`);
			}
			done = true;
			if (current !== appid) return;
			cardFailed = !shortcut && !(data && !data.errors?.length);
			draw();
		})();
	} finally {
		if (busyBy === hold) busy = false;
	}
}

export async function startLibraryCard() {
	diag('library', 'start');
	// a failed first read (backend still busy right after Steam starts) must not switch the card off for the session
	let s = await loadSettings().catch(() => undefined);
	diag('library', s ? `placement=${s.lib.placement}` : 'settings not read yet, will retry');
	let main = await loadMainSettings().catch(() => undefined);
	theme = main?.theme ?? DEFAULT_THEME;
	// Settings are read again only when the settings page saves (plus once a minute as a fallback),
	// instead of reading two files every 5 seconds.
	let reload = !s;
	// a card that got no answer is made again once the connection is back
	onBackOnline(() => {
		if (!cardFailed) return;
		cardFailed = false;
		const doc = mainDocument();
		if (doc) cleanup(doc);
		pulseNow();
	});
	window.addEventListener('sph-settings', () => (reload = true));
	let n = 0;
	onPulse(async () => {
		try {
			if (reload || ++n % (s ? 50 : 5) === 0) {
				reload = false;
				s = await loadSettings().catch(() => s);
				main = (await loadMainSettings().catch(() => undefined)) ?? main;
				theme = main?.theme ?? theme;
			}
			const doc = mainDocument();
			if (doc?.getElementById('sph-theme')) applyTheme(doc, theme);
			if (!s) return;
			if (s.lib.placement === 'off' || !s.lib.items.some((i) => i.on) || (main && !main.modules.ratings)) {
				if (doc) cleanup(doc);
				return;
			}
			await update(s.lib, s.cacheHours);
		} catch (e) {
			diag('library', `update error: ${e}`);
		}
	});
}
